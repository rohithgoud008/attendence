import type { Timestamp } from 'firebase/firestore';

export type SubjectType = 'lecture' | 'lab' | 'tutorial';

export type SubjectColor =
  | 'forest'
  | 'slate'
  | 'amber'
  | 'indigo'
  | 'teal'
  | 'rose'
  | 'stone'
  | 'sky';

export type LatePolicy = 'present' | 'half' | 'absent';
export type OdPolicy = 'present' | 'exclude';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'od' | 'cancelled';

export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  timePattern: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  displayNameMax: 100,
  emailMax: 150,
  semesterNameMax: 80,
  subjectNameMax: 80,
  subjectCodeMax: 24,
  professorMax: 80,
  roomMax: 40,
  labelMax: 40,
  noteMax: 240,
  holidayTitleMax: 80,
  collegeNameMax: 120,
  branchMax: 80,
  yearOfStudyMax: 24,
  sectionMax: 24,
  rollNumberMax: 40,
  photoUrlMax: 500,
  announcementMax: 280,
  targetMin: 50,
  targetMax: 99,
  priorMax: 1000,
} as const;

export type AppTheme = 'dark' | 'light';

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  semesterName: string;
  targetPercent: number;
  latePolicy: LatePolicy;
  odPolicy: OdPolicy;
  workingDays: number[];
  collegeName?: string;
  branch?: string;
  yearOfStudy?: string;
  section?: string;
  rollNumber?: string;
  theme?: AppTheme;
  photoURL?: string;
  accountDisabled?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AppConfig {
  defaultTargetPercent: number;
  uploadsEnabled: boolean;
  announcement: string;
  updatedAt?: Timestamp | null;
}

export interface Subject {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  type: SubjectType;
  professor: string;
  room: string;
  color: SubjectColor;
  targetPercent: number;
  priorAttended: number;
  priorTotal: number;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TimetableSlot {
  id: string;
  ownerId: string;
  subjectId: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  room: string;
  label: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AttendanceLog {
  id: string;
  ownerId: string;
  subjectId: string;
  slotId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  status: AttendanceStatus;
  isExtra: boolean;
  note: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Holiday {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  title: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const SUBJECT_COLORS: Record<
  SubjectColor,
  { label: string; bar: string; text: string; surface: string; border: string }
> = {
  forest: {
    label: 'Forest',
    bar: 'bg-emerald-700',
    text: 'text-emerald-800',
    surface: 'bg-emerald-50',
    border: 'border-emerald-200',
  },
  slate: {
    label: 'Slate',
    bar: 'bg-slate-700',
    text: 'text-slate-800',
    surface: 'bg-slate-100',
    border: 'border-slate-300',
  },
  amber: {
    label: 'Amber',
    bar: 'bg-amber-700',
    text: 'text-amber-800',
    surface: 'bg-amber-50',
    border: 'border-amber-200',
  },
  indigo: {
    label: 'Indigo',
    bar: 'bg-indigo-700',
    text: 'text-indigo-800',
    surface: 'bg-indigo-50',
    border: 'border-indigo-200',
  },
  teal: {
    label: 'Teal',
    bar: 'bg-teal-700',
    text: 'text-teal-800',
    surface: 'bg-teal-50',
    border: 'border-teal-200',
  },
  rose: {
    label: 'Rose',
    bar: 'bg-rose-700',
    text: 'text-rose-800',
    surface: 'bg-rose-50',
    border: 'border-rose-200',
  },
  stone: {
    label: 'Stone',
    bar: 'bg-stone-600',
    text: 'text-stone-800',
    surface: 'bg-stone-100',
    border: 'border-stone-300',
  },
  sky: {
    label: 'Sky',
    bar: 'bg-sky-700',
    text: 'text-sky-800',
    surface: 'bg-sky-50',
    border: 'border-sky-200',
  },
};

export const WEEKDAYS = [
  { value: 1, short: 'Mon', long: 'Monday' },
  { value: 2, short: 'Tue', long: 'Tuesday' },
  { value: 3, short: 'Wed', long: 'Wednesday' },
  { value: 4, short: 'Thu', long: 'Thursday' },
  { value: 5, short: 'Fri', long: 'Friday' },
  { value: 6, short: 'Sat', long: 'Saturday' },
  { value: 0, short: 'Sun', long: 'Sunday' },
] as const;

export const STATUS_META: Record<
  AttendanceStatus,
  { label: string; shortLabel: string; activeClass: string; textClass: string }
> = {
  present: {
    label: 'Present',
    shortLabel: 'P',
    activeClass: 'bg-emerald-700 text-white border-emerald-700',
    textClass: 'text-emerald-700',
  },
  absent: {
    label: 'Absent',
    shortLabel: 'A',
    activeClass: 'bg-red-700 text-white border-red-700',
    textClass: 'text-red-700',
  },
  late: {
    label: 'Late',
    shortLabel: 'L',
    activeClass: 'bg-amber-600 text-white border-amber-600',
    textClass: 'text-amber-700',
  },
  od: {
    label: 'On Duty',
    shortLabel: 'OD',
    activeClass: 'bg-slate-800 text-white border-slate-800',
    textClass: 'text-slate-700',
  },
  cancelled: {
    label: 'Cancelled',
    shortLabel: 'C',
    activeClass: 'bg-slate-200 text-slate-800 border-slate-300',
    textClass: 'text-slate-500',
  },
};

export type AppView = 'today' | 'subjects' | 'timetable' | 'history' | 'settings';
