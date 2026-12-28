import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, isOfflineError, OperationType } from '../lib/firebase';
import { consumePendingRegistrationProfile } from './useAuth';
import { generateId, sanitizeId } from '../lib/attendanceMath';
import { CSDD_META, CSDD_SLOTS, CSDD_SUBJECTS } from '../data/csddTimetable';
import { GENERAL_HOLIDAYS_2027 } from '../data/holidays2027';
import {
  BLUEPRINT_LIMITS,
  type AppConfig,
  type AttendanceLog,
  type AttendanceStatus,
  type Holiday,
  type LatePolicy,
  type OdPolicy,
  type Subject,
  type SubjectColor,
  type SubjectType,
  type TimetableSlot,
  type UserProfile,
} from '../types/attendance';
import type {
  ExtractedTimetablePayload,
  TimetableImportMode,
} from '../types/timetableUpload';

const PALETTE_CYCLE: SubjectColor[] = [
  'teal',
  'indigo',
  'amber',
  'forest',
  'sky',
  'rose',
  'slate',
  'stone',
];

function normalizeMatchKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export interface SubjectInput {
  name: string;
  code: string;
  type: SubjectType;
  professor: string;
  room: string;
  color: SubjectColor;
  targetPercent: number;
  priorAttended: number;
  priorTotal: number;
  archived?: boolean;
}

export interface SlotInput {
  subjectId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string;
  label: string;
}

export interface ExtraClassInput {
  subjectId: string;
  date: string;
  startTime: string;
  endTime: string;
  status: AttendanceStatus;
  note: string;
}

const DEFAULT_PROFILE_SETTINGS = {
  semesterName: 'Spring 2027',
  targetPercent: 75,
  latePolicy: 'present' as LatePolicy,
  odPolicy: 'present' as OdPolicy,
  workingDays: [1, 2, 3, 4, 5],
};

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export function useAttendanceData(user: User | null, authReady: boolean) {
  const uid = user?.uid ?? null;
  const profileBootstrappedRef = useRef<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isVerified = Boolean(user?.emailVerified);

  // Ensure user profile doc exists once per verified signed-in session
  useEffect(() => {
    if (!authReady || !uid || !user || !isVerified) {
      setProfile(null);
      setAppConfig(null);
      setIsAdmin(false);
      setSubjects([]);
      setSlots([]);
      setLogs([]);
      setHolidays([]);
      setLoading(!authReady);
      profileBootstrappedRef.current = null;
      return;
    }

    if (profileBootstrappedRef.current === uid) return;
    profileBootstrappedRef.current = uid;

    const userDocRef = doc(db, 'users', uid);
    const ensureProfile = async () => {
      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          const pending = consumePendingRegistrationProfile(uid);
          const initialDisplayName =
            clampString(
              pending?.fullName || user.displayName || user.email?.split('@')[0] || 'Student',
              BLUEPRINT_LIMITS.displayNameMax
            ) || 'Student';
          const initialEmail = clampString(
            pending?.email || user.email || 'student@example.com',
            BLUEPRINT_LIMITS.emailMax
          );
          const baseDoc: Record<string, unknown> = {
            ownerId: uid,
            displayName: initialDisplayName,
            email: initialEmail,
            semesterName: DEFAULT_PROFILE_SETTINGS.semesterName,
            targetPercent: DEFAULT_PROFILE_SETTINGS.targetPercent,
            latePolicy: DEFAULT_PROFILE_SETTINGS.latePolicy,
            odPolicy: DEFAULT_PROFILE_SETTINGS.odPolicy,
            workingDays: DEFAULT_PROFILE_SETTINGS.workingDays,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (pending?.collegeName) {
            baseDoc.collegeName = clampString(pending.collegeName, BLUEPRINT_LIMITS.collegeNameMax);
          }
          if (pending?.branch) {
            baseDoc.branch = clampString(pending.branch, BLUEPRINT_LIMITS.branchMax);
          }
          if (pending?.yearOfStudy) {
            baseDoc.yearOfStudy = clampString(pending.yearOfStudy, BLUEPRINT_LIMITS.yearOfStudyMax);
          }
          if (pending?.section) {
            baseDoc.section = clampString(pending.section, BLUEPRINT_LIMITS.sectionMax);
          }
          if (pending?.rollNumber) {
            baseDoc.rollNumber = clampString(pending.rollNumber, BLUEPRINT_LIMITS.rollNumberMax);
          }
          await setDoc(userDocRef, baseDoc);
        }

        // Check admin marker (bootstrap email or read-only /admins/{uid})
        if (user.email === 'rohithgoudsudagani@gmail.com') {
          setIsAdmin(true);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', uid));
            setIsAdmin(adminSnap.exists());
          } catch {
            setIsAdmin(false);
          }
        }
      } catch (err) {
        if (isOfflineError(err)) {
          profileBootstrappedRef.current = null;
          setError('Waiting for connection to the database. Retrying when online...');
          return;
        }
        setError('Could not initialize your account profile.');
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    };

    void ensureProfile();
  }, [authReady, uid, user, isVerified]);

  // Live subscriptions for user-owned data (all strictly scoped & bounded)
  useEffect(() => {
    if (!authReady || !uid || !isVerified) return;

    setLoading(true);
    setError(null);
    let settled = { profile: false, subjects: false, slots: false, logs: false, holidays: false };
    const markSettled = (key: keyof typeof settled) => {
      settled = { ...settled, [key]: true };
      if (Object.values(settled).every(Boolean)) {
        setLoading(false);
      }
    };

    const unsubConfig = onSnapshot(
      doc(db, 'appConfig', 'global'),
      (snap) => {
        if (snap.exists()) {
          setAppConfig(snap.data() as AppConfig);
        }
      },
      () => {
        // Optional config doc; ignore if not initialized yet
      }
    );

    const userRef = doc(db, 'users', uid);
    const unsubProfile = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
        markSettled('profile');
      },
      (err) => {
        setLoading(false);
        if (isOfflineError(err)) {
          setError('Database is currently unreachable. Please check your connection and try again.');
          return;
        }
        setError('Unable to load profile settings.');
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    );

    const subjectsPath = `users/${uid}/subjects`;
    const subjectsQ = query(
      collection(db, subjectsPath),
      where('ownerId', '==', uid),
      limit(100)
    );
    const unsubSubjects = onSnapshot(
      subjectsQ,
      (snap) => {
        const list: Subject[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Subject, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setSubjects(list);
        markSettled('subjects');
      },
      (err) => {
        setLoading(false);
        if (isOfflineError(err)) {
          setError('Database is currently unreachable. Please check your connection and try again.');
          return;
        }
        setError('Unable to load subjects.');
        handleFirestoreError(err, OperationType.LIST, subjectsPath);
      }
    );

    const slotsPath = `users/${uid}/timetable`;
    const slotsQ = query(
      collection(db, slotsPath),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubSlots = onSnapshot(
      slotsQ,
      (snap) => {
        const list: TimetableSlot[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TimetableSlot, 'id'>),
        }));
        list.sort((a, b) =>
          a.dayOfWeek === b.dayOfWeek
            ? a.startTime.localeCompare(b.startTime)
            : a.dayOfWeek - b.dayOfWeek
        );
        setSlots(list);
        markSettled('slots');
      },
      (err) => {
        setLoading(false);
        if (isOfflineError(err)) {
          setError('Database is currently unreachable. Please check your connection and try again.');
          return;
        }
        setError('Unable to load weekly timetable.');
        handleFirestoreError(err, OperationType.LIST, slotsPath);
      }
    );

    const logsPath = `users/${uid}/attendanceLogs`;
    const logsQ = query(
      collection(db, logsPath),
      where('ownerId', '==', uid),
      limit(500)
    );
    const unsubLogs = onSnapshot(
      logsQ,
      (snap) => {
        const list: AttendanceLog[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceLog, 'id'>),
        }));
        list.sort((a, b) =>
          a.date === b.date ? b.startTime.localeCompare(a.startTime) : b.date.localeCompare(a.date)
        );
        setLogs(list);
        markSettled('logs');
      },
      (err) => {
        setLoading(false);
        if (isOfflineError(err)) {
          setError('Database is currently unreachable. Please check your connection and try again.');
          return;
        }
        setError('Unable to load attendance logs.');
        handleFirestoreError(err, OperationType.LIST, logsPath);
      }
    );

    const holidaysPath = `users/${uid}/holidays`;
    const holidaysQ = query(
      collection(db, holidaysPath),
      where('ownerId', '==', uid),
      limit(150)
    );
    const unsubHolidays = onSnapshot(
      holidaysQ,
      (snap) => {
        const list: Holiday[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Holiday, 'id'>),
        }));
        list.sort((a, b) => b.date.localeCompare(a.date));
        setHolidays(list);
        markSettled('holidays');
      },
      (err) => {
        setLoading(false);
        if (isOfflineError(err)) {
          setError('Database is currently unreachable. Please check your connection and try again.');
          return;
        }
        setError('Unable to load holidays.');
        handleFirestoreError(err, OperationType.LIST, holidaysPath);
      }
    );

    return () => {
      unsubConfig();
      unsubProfile();
      unsubSubjects();
      unsubSlots();
      unsubLogs();
      unsubHolidays();
    };
  }, [authReady, uid, isVerified]);

  const updateProfileSettings = useCallback(
    async (
      updates: Partial<
        Pick<
          UserProfile,
          | 'displayName'
          | 'semesterName'
          | 'targetPercent'
          | 'latePolicy'
          | 'odPolicy'
          | 'workingDays'
          | 'collegeName'
          | 'branch'
          | 'yearOfStudy'
          | 'section'
          | 'rollNumber'
          | 'photoURL'
          | 'theme'
        >
      >
    ) => {
      if (!uid) return;
      const path = `users/${uid}`;
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.displayName !== undefined) {
        const name = clampString(updates.displayName, BLUEPRINT_LIMITS.displayNameMax);
        if (!name) throw new Error('Display name cannot be empty.');
        payload.displayName = name;
      }
      if (updates.semesterName !== undefined) {
        payload.semesterName = clampString(updates.semesterName, BLUEPRINT_LIMITS.semesterNameMax);
      }
      if (updates.targetPercent !== undefined) {
        payload.targetPercent = clampInt(
          updates.targetPercent,
          BLUEPRINT_LIMITS.targetMin,
          BLUEPRINT_LIMITS.targetMax
        );
      }
      if (updates.latePolicy !== undefined) {
        payload.latePolicy = updates.latePolicy;
      }
      if (updates.odPolicy !== undefined) {
        payload.odPolicy = updates.odPolicy;
      }
      if (updates.workingDays !== undefined) {
        const cleaned = Array.from(new Set(updates.workingDays.filter((d) => d >= 0 && d <= 6)));
        payload.workingDays = cleaned.length > 0 ? cleaned.slice(0, 7) : [1, 2, 3, 4, 5];
      }
      if (updates.collegeName !== undefined) {
        payload.collegeName = clampString(updates.collegeName, BLUEPRINT_LIMITS.collegeNameMax);
      }
      if (updates.branch !== undefined) {
        payload.branch = clampString(updates.branch, BLUEPRINT_LIMITS.branchMax);
      }
      if (updates.yearOfStudy !== undefined) {
        payload.yearOfStudy = clampString(updates.yearOfStudy, BLUEPRINT_LIMITS.yearOfStudyMax);
      }
      if (updates.section !== undefined) {
        payload.section = clampString(updates.section, BLUEPRINT_LIMITS.sectionMax);
      }
      if (updates.rollNumber !== undefined) {
        payload.rollNumber = clampString(updates.rollNumber, BLUEPRINT_LIMITS.rollNumberMax);
      }
      if (updates.photoURL !== undefined) {
        const trimmedUrl = updates.photoURL.trim();
        if (
          trimmedUrl &&
          !trimmedUrl.startsWith('https://') &&
          !trimmedUrl.startsWith('http://')
        ) {
          throw new Error('Profile picture URL must start with https:// or http://.');
        }
        payload.photoURL = trimmedUrl.slice(0, BLUEPRINT_LIMITS.photoUrlMax);
      }
      if (updates.theme !== undefined) {
        payload.theme = updates.theme === 'light' ? 'light' : 'dark';
      }
      try {
        await updateDoc(doc(db, path), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [uid]
  );

  const createSubject = useCallback(
    async (input: SubjectInput): Promise<string | null> => {
      if (!uid) return null;
      const id = generateId('sub');
      const path = `users/${uid}/subjects/${id}`;
      const name = clampString(input.name, BLUEPRINT_LIMITS.subjectNameMax);
      if (!name) throw new Error('Subject name is required.');
      const priorTotal = clampInt(input.priorTotal, 0, BLUEPRINT_LIMITS.priorMax);
      const priorAttended = Math.min(
        priorTotal,
        clampInt(input.priorAttended, 0, BLUEPRINT_LIMITS.priorMax)
      );

      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          name,
          code: clampString(input.code, BLUEPRINT_LIMITS.subjectCodeMax),
          type: input.type,
          professor: clampString(input.professor, BLUEPRINT_LIMITS.professorMax),
          room: clampString(input.room, BLUEPRINT_LIMITS.roomMax),
          color: input.color,
          targetPercent: clampInt(
            input.targetPercent,
            BLUEPRINT_LIMITS.targetMin,
            BLUEPRINT_LIMITS.targetMax
          ),
          priorAttended,
          priorTotal,
          archived: Boolean(input.archived),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [uid]
  );

  const updateSubject = useCallback(
    async (subjectId: string, input: Partial<SubjectInput>) => {
      if (!uid) return;
      const path = `users/${uid}/subjects/${subjectId}`;
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (input.name !== undefined) {
        const name = clampString(input.name, BLUEPRINT_LIMITS.subjectNameMax);
        if (!name) throw new Error('Subject name is required.');
        payload.name = name;
      }
      if (input.code !== undefined) payload.code = clampString(input.code, BLUEPRINT_LIMITS.subjectCodeMax);
      if (input.type !== undefined) payload.type = input.type;
      if (input.professor !== undefined) {
        payload.professor = clampString(input.professor, BLUEPRINT_LIMITS.professorMax);
      }
      if (input.room !== undefined) payload.room = clampString(input.room, BLUEPRINT_LIMITS.roomMax);
      if (input.color !== undefined) payload.color = input.color;
      if (input.targetPercent !== undefined) {
        payload.targetPercent = clampInt(
          input.targetPercent,
          BLUEPRINT_LIMITS.targetMin,
          BLUEPRINT_LIMITS.targetMax
        );
      }
      if (input.priorTotal !== undefined || input.priorAttended !== undefined) {
        const existingSub = subjects.find((s) => s.id === subjectId);
        const total = clampInt(
          input.priorTotal ?? existingSub?.priorTotal ?? 0,
          0,
          BLUEPRINT_LIMITS.priorMax
        );
        const attended = Math.min(
          total,
          clampInt(input.priorAttended ?? existingSub?.priorAttended ?? 0, 0, BLUEPRINT_LIMITS.priorMax)
        );
        payload.priorTotal = total;
        payload.priorAttended = attended;
      }
      if (input.archived !== undefined) payload.archived = Boolean(input.archived);

      try {
        await updateDoc(doc(db, path), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [uid, subjects]
  );

  const deleteSubject = useCallback(
    async (subjectId: string) => {
      if (!uid) return;
      const path = `users/${uid}/subjects/${subjectId}`;
      try {
        const batch = writeBatch(db);
        const relatedSlots = slots.filter((s) => s.subjectId === subjectId);
        const relatedLogs = logs.filter((l) => l.subjectId === subjectId);
        for (const s of relatedSlots) {
          batch.delete(doc(db, `users/${uid}/timetable/${s.id}`));
        }
        for (const l of relatedLogs) {
          batch.delete(doc(db, `users/${uid}/attendanceLogs/${l.id}`));
        }
        batch.delete(doc(db, path));
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid, slots, logs]
  );

  const createSlot = useCallback(
    async (input: SlotInput) => {
      if (!uid) return;
      const id = generateId('slot');
      const path = `users/${uid}/timetable/${id}`;
      if (!BLUEPRINT_LIMITS.timePattern.test(input.startTime) || !BLUEPRINT_LIMITS.timePattern.test(input.endTime)) {
        throw new Error('Use valid 24-hour times (HH:MM).');
      }
      if (input.startTime >= input.endTime) {
        throw new Error('End time must be after start time.');
      }

      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          subjectId: input.subjectId,
          dayOfWeek: clampInt(input.dayOfWeek, 0, 6),
          startTime: input.startTime,
          endTime: input.endTime,
          room: clampString(input.room, BLUEPRINT_LIMITS.roomMax),
          label: clampString(input.label, BLUEPRINT_LIMITS.labelMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [uid]
  );

  const updateSlot = useCallback(
    async (slotId: string, input: SlotInput) => {
      if (!uid) return;
      const path = `users/${uid}/timetable/${slotId}`;
      if (input.startTime >= input.endTime) {
        throw new Error('End time must be after start time.');
      }
      try {
        await updateDoc(doc(db, path), {
          subjectId: input.subjectId,
          dayOfWeek: clampInt(input.dayOfWeek, 0, 6),
          startTime: input.startTime,
          endTime: input.endTime,
          room: clampString(input.room, BLUEPRINT_LIMITS.roomMax),
          label: clampString(input.label, BLUEPRINT_LIMITS.labelMax),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [uid]
  );

  const deleteSlot = useCallback(
    async (slotId: string) => {
      if (!uid) return;
      const path = `users/${uid}/timetable/${slotId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const markSlotAttendance = useCallback(
    async (
      slot: TimetableSlot,
      date: string,
      status: AttendanceStatus,
      note?: string
    ) => {
      if (!uid) return;
      const logId = sanitizeId(`${date}_${slot.id}`);
      const path = `users/${uid}/attendanceLogs/${logId}`;
      const existing = logs.find((l) => l.id === logId);

      try {
        if (existing) {
          await updateDoc(doc(db, path), {
            status,
            note: clampString(note !== undefined ? note : existing.note, BLUEPRINT_LIMITS.noteMax),
            startTime: slot.startTime,
            endTime: slot.endTime,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, path), {
            ownerId: uid,
            subjectId: slot.subjectId,
            slotId: slot.id,
            date,
            startTime: slot.startTime,
            endTime: slot.endTime,
            status,
            isExtra: false,
            note: clampString(note ?? '', BLUEPRINT_LIMITS.noteMax),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [uid, logs]
  );

  const updateLogEntry = useCallback(
    async (logId: string, updates: { status?: AttendanceStatus; note?: string }) => {
      if (!uid) return;
      const path = `users/${uid}/attendanceLogs/${logId}`;
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.note !== undefined) payload.note = clampString(updates.note, BLUEPRINT_LIMITS.noteMax);
      try {
        await updateDoc(doc(db, path), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [uid]
  );

  const clearLogEntry = useCallback(
    async (logId: string) => {
      if (!uid) return;
      const path = `users/${uid}/attendanceLogs/${logId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const addExtraClassLog = useCallback(
    async (input: ExtraClassInput) => {
      if (!uid) return;
      const logId = generateId('extra');
      const path = `users/${uid}/attendanceLogs/${logId}`;
      if (!BLUEPRINT_LIMITS.datePattern.test(input.date)) {
        throw new Error('Select a valid date.');
      }
      if (input.startTime >= input.endTime) {
        throw new Error('End time must be after start time.');
      }
      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          subjectId: input.subjectId,
          slotId: '',
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
          status: input.status,
          isExtra: true,
          note: clampString(input.note, BLUEPRINT_LIMITS.noteMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [uid]
  );

  const markAllForDate = useCallback(
    async (dateSlots: TimetableSlot[], date: string, status: AttendanceStatus) => {
      if (!uid || dateSlots.length === 0) return;
      const path = `users/${uid}/attendanceLogs`;
      try {
        const batch = writeBatch(db);
        for (const slot of dateSlots) {
          const logId = sanitizeId(`${date}_${slot.id}`);
          const ref = doc(db, `users/${uid}/attendanceLogs/${logId}`);
          const existing = logs.find((l) => l.id === logId);
          if (existing) {
            batch.update(ref, {
              status,
              startTime: slot.startTime,
              endTime: slot.endTime,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, {
              ownerId: uid,
              subjectId: slot.subjectId,
              slotId: slot.id,
              date,
              startTime: slot.startTime,
              endTime: slot.endTime,
              status,
              isExtra: false,
              note: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [uid, logs]
  );

  const setHolidayForDate = useCallback(
    async (date: string, title: string) => {
      if (!uid) return;
      const path = `users/${uid}/holidays/${date}`;
      const cleanTitle = clampString(title, BLUEPRINT_LIMITS.holidayTitleMax) || 'Holiday';
      const existing = holidays.find((h) => h.id === date);
      try {
        if (existing) {
          await updateDoc(doc(db, path), {
            title: cleanTitle,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, path), {
            ownerId: uid,
            date,
            title: cleanTitle,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [uid, holidays]
  );

  const removeHoliday = useCallback(
    async (date: string) => {
      if (!uid) return;
      const path = `users/${uid}/holidays/${date}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const copyDaySlots = useCallback(
    async (fromDay: number, toDay: number) => {
      if (!uid || fromDay === toDay) return;
      const source = slots.filter((s) => s.dayOfWeek === fromDay);
      if (source.length === 0) return;
      const path = `users/${uid}/timetable`;
      try {
        const batch = writeBatch(db);
        for (const s of source) {
          const newId = generateId('slot');
          batch.set(doc(db, `users/${uid}/timetable/${newId}`), {
            ownerId: uid,
            subjectId: s.subjectId,
            dayOfWeek: toDay,
            startTime: s.startTime,
            endTime: s.endTime,
            room: s.room,
            label: s.label,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [uid, slots]
  );

  const importCsddTimetable = useCallback(async () => {
    if (!uid || !user) return;
    const subjectsPath = `users/${uid}/subjects`;
    const slotsPath = `users/${uid}/timetable`;
    const holidaysPath = `users/${uid}/holidays`;
    const userPath = `users/${uid}`;
    const targetPct = profile?.targetPercent ?? 75;
    let currentPath = subjectsPath;

    try {
      // Check live existence first so we never overwrite immutable createdAt on existing docs
      const [existingSubsSnap, existingSlotsSnap, existingHolidaysSnap, userSnap] =
        await Promise.all([
          getDocs(query(collection(db, subjectsPath), where('ownerId', '==', uid), limit(100))),
          getDocs(query(collection(db, slotsPath), where('ownerId', '==', uid), limit(200))),
          getDocs(query(collection(db, holidaysPath), where('ownerId', '==', uid), limit(150))),
          getDoc(doc(db, userPath)),
        ]);

      const existingSubIds = new Set(existingSubsSnap.docs.map((d) => d.id));
      const existingSlotIds = new Set(existingSlotsSnap.docs.map((d) => d.id));
      const existingHolidayIds = new Set(existingHolidaysSnap.docs.map((d) => d.id));

      // Phase 1: Write subjects first so Firestore exists() checks pass for timetable slots
      currentPath = subjectsPath;
      const subBatch = writeBatch(db);
      for (const s of CSDD_SUBJECTS) {
        const ref = doc(db, subjectsPath, s.id);
        if (existingSubIds.has(s.id)) {
          subBatch.update(ref, {
            name: s.name,
            code: s.code,
            type: s.type,
            professor: s.professor,
            room: s.room,
            color: s.color,
            archived: false,
            updatedAt: serverTimestamp(),
          });
        } else {
          subBatch.set(ref, {
            ownerId: uid,
            name: s.name,
            code: s.code,
            type: s.type,
            professor: s.professor,
            room: s.room,
            color: s.color,
            targetPercent: clampInt(
              targetPct,
              BLUEPRINT_LIMITS.targetMin,
              BLUEPRINT_LIMITS.targetMax
            ),
            priorAttended: 0,
            priorTotal: 0,
            archived: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await subBatch.commit();

      // Phase 2: Write all weekly timetable slots now that subjects exist
      currentPath = slotsPath;
      const slotBatch = writeBatch(db);
      for (const slot of CSDD_SLOTS) {
        const ref = doc(db, slotsPath, slot.id);
        if (existingSlotIds.has(slot.id)) {
          slotBatch.update(ref, {
            subjectId: slot.subjectId,
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
            label: slot.label,
            updatedAt: serverTimestamp(),
          });
        } else {
          slotBatch.set(ref, {
            ownerId: uid,
            subjectId: slot.subjectId,
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
            label: slot.label,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await slotBatch.commit();

      // Phase 3: Sync all 26 official 2027 General Holidays idempotently
      currentPath = holidaysPath;
      const holidayBatch = writeBatch(db);
      for (const h of GENERAL_HOLIDAYS_2027) {
        const ref = doc(db, holidaysPath, h.date);
        const title = clampString(h.title, BLUEPRINT_LIMITS.holidayTitleMax);
        if (existingHolidayIds.has(h.date)) {
          holidayBatch.update(ref, {
            title,
            updatedAt: serverTimestamp(),
          });
        } else {
          holidayBatch.set(ref, {
            ownerId: uid,
            date: h.date,
            title,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await holidayBatch.commit();

      // Phase 4: Create or update user profile with semester label and Mon-Sat working days
      currentPath = userPath;
      if (userSnap.exists()) {
        await updateDoc(doc(db, userPath), {
          semesterName: CSDD_META.semesterName,
          workingDays: CSDD_META.workingDays,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, userPath), {
          ownerId: uid,
          displayName:
            clampString(
              user.displayName || user.email?.split('@')[0] || 'Student',
              BLUEPRINT_LIMITS.displayNameMax
            ) || 'Student',
          email: clampString(user.email || 'student@example.com', BLUEPRINT_LIMITS.emailMax),
          semesterName: CSDD_META.semesterName,
          targetPercent: targetPct,
          latePolicy: DEFAULT_PROFILE_SETTINGS.latePolicy,
          odPolicy: DEFAULT_PROFILE_SETTINGS.odPolicy,
          workingDays: CSDD_META.workingDays,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setError(null);
    } catch (err) {
      if (isOfflineError(err)) {
        setError('Could not reach the database right now. Check your connection and try again.');
        return;
      }
      setError('Unable to import CSD-D timetable. Please check permissions and try again.');
      handleFirestoreError(err, OperationType.WRITE, currentPath);
    }
  }, [uid, user, profile]);

  const saveExtractedTimetable = useCallback(
    async (payload: ExtractedTimetablePayload, mode: TimetableImportMode) => {
      if (!uid || !user) {
        throw new Error('Please sign in before saving your timetable.');
      }
      const subjectsPath = `users/${uid}/subjects`;
      const slotsPath = `users/${uid}/timetable`;
      const userPath = `users/${uid}`;
      const targetPct = clampInt(
        profile?.targetPercent ?? DEFAULT_PROFILE_SETTINGS.targetPercent,
        BLUEPRINT_LIMITS.targetMin,
        BLUEPRINT_LIMITS.targetMax
      );
      let currentPath = subjectsPath;

      try {
        // Fetch live records for this student only so we never duplicate subjects or overwrite createdAt
        const [existingSubsSnap, existingSlotsSnap, userSnap] = await Promise.all([
          getDocs(query(collection(db, subjectsPath), where('ownerId', '==', uid), limit(100))),
          getDocs(query(collection(db, slotsPath), where('ownerId', '==', uid), limit(200))),
          getDoc(doc(db, userPath)),
        ]);

        const existingByCode = new Map<string, { id: string; data: Omit<Subject, 'id'> }>();
        const existingByName = new Map<string, { id: string; data: Omit<Subject, 'id'> }>();
        const allExistingSubs: { id: string; data: Omit<Subject, 'id'> }[] = [];

        for (const d of existingSubsSnap.docs) {
          const data = d.data() as Omit<Subject, 'id'>;
          const entry = { id: d.id, data };
          allExistingSubs.push(entry);
          const codeKey = normalizeMatchKey(data.code || '');
          const nameKey = normalizeMatchKey(data.name || '');
          if (codeKey) existingByCode.set(codeKey, entry);
          if (nameKey) existingByName.set(nameKey, entry);
        }

        // Phase 1: Upsert extracted subjects so Firestore exists() checks pass for timetable slots
        currentPath = subjectsPath;
        const tempToDocId = new Map<string, string>();
        const matchedExistingIds = new Set<string>();
        const subOps: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

        payload.subjects.forEach((sub, idx) => {
          const cleanName = clampString(sub.name, BLUEPRINT_LIMITS.subjectNameMax);
          if (!cleanName) return;
          const cleanCode = clampString(sub.code, BLUEPRINT_LIMITS.subjectCodeMax);
          const cleanProf = clampString(sub.professor, BLUEPRINT_LIMITS.professorMax);
          const cleanRoom = clampString(sub.room, BLUEPRINT_LIMITS.roomMax);
          const cleanType: SubjectType =
            sub.type === 'lab' || sub.type === 'tutorial' ? sub.type : 'lecture';

          const codeKey = normalizeMatchKey(cleanCode);
          const nameKey = normalizeMatchKey(cleanName);
          const match =
            (nameKey ? existingByName.get(nameKey) : undefined) ||
            (codeKey ? existingByCode.get(codeKey) : undefined);

          if (match && !matchedExistingIds.has(match.id)) {
            matchedExistingIds.add(match.id);
            tempToDocId.set(sub.tempId, match.id);
            const ref = doc(db, subjectsPath, match.id);
            subOps.push((batch) => {
              batch.update(ref, {
                name: cleanName,
                code: cleanCode,
                type: cleanType,
                professor: cleanProf || match.data.professor || '',
                room: cleanRoom || match.data.room || '',
                archived: false,
                updatedAt: serverTimestamp(),
              });
            });
          } else {
            const newId = sanitizeId(generateId('sub'));
            tempToDocId.set(sub.tempId, newId);
            const color = PALETTE_CYCLE[idx % PALETTE_CYCLE.length];
            const ref = doc(db, subjectsPath, newId);
            subOps.push((batch) => {
              batch.set(ref, {
                ownerId: uid,
                name: cleanName,
                code: cleanCode,
                type: cleanType,
                professor: cleanProf,
                room: cleanRoom,
                color,
                targetPercent: targetPct,
                priorAttended: 0,
                priorTotal: 0,
                archived: false,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            });
          }
        });

        // In replace mode, archive unmatched active subjects so past attendance logs remain intact
        if (mode === 'replace') {
          for (const entry of allExistingSubs) {
            if (!matchedExistingIds.has(entry.id) && !entry.data.archived) {
              const ref = doc(db, subjectsPath, entry.id);
              subOps.push((batch) => {
                batch.update(ref, {
                  archived: true,
                  updatedAt: serverTimestamp(),
                });
              });
            }
          }
        }

        const CHUNK_SIZE = 350;
        for (let i = 0; i < subOps.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          subOps.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
          await batch.commit();
        }

        // Phase 2: Replace or append timetable slots now that all subject docs exist
        currentPath = slotsPath;
        const slotOps: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

        if (mode === 'replace') {
          for (const d of existingSlotsSnap.docs) {
            const ref = doc(db, slotsPath, d.id);
            slotOps.push((batch) => batch.delete(ref));
          }
        }

        const existingSlotSignatures = new Set(
          mode === 'merge'
            ? existingSlotsSnap.docs.map((d) => {
                const s = d.data() as Omit<TimetableSlot, 'id'>;
                return `${s.subjectId}|${s.dayOfWeek}|${s.startTime}|${s.endTime}`;
              })
            : []
        );

        const extractedDays = new Set<number>();
        for (const slot of payload.slots) {
          const mappedSubId = tempToDocId.get(slot.subjectTempId);
          if (!mappedSubId) continue;
          const dayOfWeek = clampInt(slot.dayOfWeek, 0, 6);
          if (
            !BLUEPRINT_LIMITS.timePattern.test(slot.startTime) ||
            !BLUEPRINT_LIMITS.timePattern.test(slot.endTime) ||
            slot.startTime >= slot.endTime
          ) {
            continue;
          }
          const sig = `${mappedSubId}|${dayOfWeek}|${slot.startTime}|${slot.endTime}`;
          if (existingSlotSignatures.has(sig)) {
            extractedDays.add(dayOfWeek);
            continue;
          }
          existingSlotSignatures.add(sig);
          extractedDays.add(dayOfWeek);

          const newSlotId = sanitizeId(generateId('slot'));
          const ref = doc(db, slotsPath, newSlotId);
          slotOps.push((batch) => {
            batch.set(ref, {
              ownerId: uid,
              subjectId: mappedSubId,
              dayOfWeek,
              startTime: slot.startTime,
              endTime: slot.endTime,
              room: clampString(slot.room, BLUEPRINT_LIMITS.roomMax),
              label: clampString(slot.periodLabel, BLUEPRINT_LIMITS.labelMax),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
        }

        for (let i = 0; i < slotOps.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          slotOps.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
          await batch.commit();
        }

        // Phase 3: Update student's profile label and active working days
        currentPath = userPath;
        const derivedDays =
          extractedDays.size > 0
            ? Array.from(extractedDays).sort((a, b) => a - b)
            : (profile?.workingDays ?? DEFAULT_PROFILE_SETTINGS.workingDays);
        const cleanSemester = clampString(payload.semesterName, BLUEPRINT_LIMITS.semesterNameMax);

        if (userSnap.exists()) {
          const patch: Record<string, unknown> = {
            workingDays: derivedDays,
            updatedAt: serverTimestamp(),
          };
          if (cleanSemester || mode === 'replace') {
            patch.semesterName = cleanSemester || (userSnap.data() as UserProfile).semesterName;
          }
          await updateDoc(doc(db, userPath), patch);
        } else {
          await setDoc(doc(db, userPath), {
            ownerId: uid,
            displayName:
              clampString(
                user.displayName || user.email?.split('@')[0] || 'Student',
                BLUEPRINT_LIMITS.displayNameMax
              ) || 'Student',
            email: clampString(user.email || 'student@example.com', BLUEPRINT_LIMITS.emailMax),
            semesterName: cleanSemester || DEFAULT_PROFILE_SETTINGS.semesterName,
            targetPercent: targetPct,
            latePolicy: DEFAULT_PROFILE_SETTINGS.latePolicy,
            odPolicy: DEFAULT_PROFILE_SETTINGS.odPolicy,
            workingDays: derivedDays,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setError(null);
      } catch (err) {
        if (isOfflineError(err)) {
          const offlineMsg =
            'Could not reach the database right now. Check your connection and try again.';
          setError(offlineMsg);
          throw new Error(offlineMsg);
        }
        setError('Unable to save your uploaded timetable. Please try again.');
        handleFirestoreError(err, OperationType.WRITE, currentPath);
      }
    },
    [uid, user, profile]
  );

  const deleteAccountData = useCallback(async () => {
    if (!uid) return;
    const subCols = ['attendanceLogs', 'timetable', 'holidays', 'subjects'];
    try {
      for (const colName of subCols) {
        const colPath = `users/${uid}/${colName}`;
        const snap = await getDocs(query(collection(db, colPath), where('ownerId', '==', uid), limit(500)));
        if (snap.empty) continue;
        const CHUNK = 350;
        for (let i = 0; i < snap.docs.length; i += CHUNK) {
          const batch = writeBatch(db);
          snap.docs.slice(i, i + CHUNK).forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
      await deleteDoc(doc(db, 'users', uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    }
  }, [uid]);

  return {
    profile,
    appConfig,
    isAdmin,
    subjects,
    slots,
    logs,
    holidays,
    loading,
    error,
    clearError: () => setError(null),
    updateProfileSettings,
    createSubject,
    updateSubject,
    deleteSubject,
    createSlot,
    updateSlot,
    deleteSlot,
    copyDaySlots,
    markSlotAttendance,
    updateLogEntry,
    clearLogEntry,
    addExtraClassLog,
    markAllForDate,
    setHolidayForDate,
    removeHoliday,
    importCsddTimetable,
    saveExtractedTimetable,
    deleteAccountData,
  };
}
