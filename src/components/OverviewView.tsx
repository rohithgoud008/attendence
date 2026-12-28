import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  MessageSquare,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  GENERAL_HOLIDAYS_MAP,
  SPECIAL_WORKING_DAYS,
} from '../data/holidays2027';
import {
  computeStats,
  formatCount,
  formatHours,
  formatPercent,
  formatReadableDate,
  formatTime12h,
  getDurationHours,
  parseLocalDate,
  sanitizeId,
  scoreLogEntry,
  shiftDate,
  toLocalDateString,
} from '../lib/attendanceMath';
import {
  BLUEPRINT_LIMITS,
  STATUS_META,
  type AttendanceLog,
  type AttendanceStatus,
  type Holiday,
  type LatePolicy,
  type OdPolicy,
  type Subject,
  type TimetableSlot,
} from '../types/attendance';

interface OverviewViewProps {
  selectedDate: string;
  onChangeDate: (next: string) => void;
  subjects: Subject[];
  slots: TimetableSlot[];
  logs: AttendanceLog[];
  holidays: Holiday[];
  defaultTargetPercent: number;
  latePolicy: LatePolicy;
  odPolicy: OdPolicy;
  semesterName: string;
  studentName?: string;
  onMarkSlot: (slot: TimetableSlot, date: string, status: AttendanceStatus, note?: string) => Promise<void>;
  onUpdateLog: (logId: string, updates: { status?: AttendanceStatus; note?: string }) => Promise<void>;
  onClearLog: (logId: string) => Promise<void>;
  onMarkAll: (dateSlots: TimetableSlot[], date: string, status: AttendanceStatus) => Promise<void>;
  onSetHoliday: (date: string, title: string) => Promise<void>;
  onRemoveHoliday: (date: string) => Promise<void>;
  onImportCsdd: () => Promise<void>;
  onOpenUploadTimetable: () => void;
  onOpenExtraModal: () => void;
  onOpenAddSubject: () => void;
  onOpenTimetable: () => void;
}

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const STATUS_BUTTONS: AttendanceStatus[] = ['present', 'absent', 'late', 'od', 'cancelled'];

function badgeClasses(status: AttendanceStatus | null): string {
  switch (status) {
    case 'present':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    case 'absent':
      return 'bg-red-500/15 text-red-300 border-red-500/40';
    case 'late':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'od':
      return 'bg-teal-500/15 text-teal-300 border-teal-500/40';
    case 'cancelled':
      return 'bg-slate-700/50 text-slate-300 border-slate-600';
    default:
      return 'bg-[#1c222b] text-slate-300 border-[#303846] hover:border-teal-400/60 hover:text-teal-300';
  }
}

export function OverviewView({
  selectedDate,
  onChangeDate,
  subjects,
  slots,
  logs,
  holidays,
  defaultTargetPercent,
  latePolicy,
  odPolicy,
  semesterName,
  studentName,
  onMarkSlot,
  onUpdateLog,
  onClearLog,
  onMarkAll,
  onSetHoliday,
  onRemoveHoliday,
  onImportCsdd,
  onOpenUploadTimetable,
  onOpenExtraModal,
  onOpenAddSubject,
  onOpenTimetable,
}: OverviewViewProps) {
  const initialDate = parseLocalDate(selectedDate);
  const [monthCursor, setMonthCursor] = useState({
    year: initialDate.getFullYear(),
    month: initialDate.getMonth(),
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [expandedSlotId, setExpandedSlotId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [showHolidayInput, setShowHolidayInput] = useState(false);
  const [holidayDraft, setHolidayDraft] = useState('');

  const todayStr = toLocalDateString();
  const selectedDayOfWeek = parseLocalDate(selectedDate).getDay();
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const logsById = useMemo(() => new Map(logs.map((l) => [l.id, l])), [logs]);
  const userHolidayMap = useMemo(() => new Map(holidays.map((h) => [h.date, h])), [holidays]);

  // Merge user-saved Firestore holidays with the official 2027 General Holidays list
  const getHolidayInfo = (dateStr: string): { title: string; isCustom: boolean; note?: string } | null => {
    const custom = userHolidayMap.get(dateStr);
    const general = GENERAL_HOLIDAYS_MAP.get(dateStr);
    if (custom) {
      return { title: custom.title, isCustom: true, note: general?.note };
    }
    if (general) {
      return { title: general.title, isCustom: false, note: general.note };
    }
    return null;
  };

  const logsByDate = useMemo(() => {
    const map = new Map<string, AttendanceLog[]>();
    for (const log of logs) {
      const list = map.get(log.date) ?? [];
      list.push(log);
      map.set(log.date, list);
    }
    return map;
  }, [logs]);

  const overallStats = useMemo(() => {
    const activeIds = new Set(activeSubjects.map((s) => s.id));
    const activeLogs = logs.filter((l) => activeIds.has(l.subjectId));
    const priorAtt = activeSubjects.reduce((sum, s) => sum + s.priorAttended, 0);
    const priorTot = activeSubjects.reduce((sum, s) => sum + s.priorTotal, 0);
    return computeStats(activeLogs, defaultTargetPercent, latePolicy, odPolicy, priorAtt, priorTot);
  }, [activeSubjects, logs, defaultTargetPercent, latePolicy, odPolicy]);

  // Subject-level Green (>=85%) / Yellow (75-84.99%) / Red (<75%) alerts
  const lowSubjects = useMemo(() => {
    return activeSubjects
      .map((s) => {
        const subLogs = logs.filter((l) => l.subjectId === s.id);
        const st = computeStats(
          subLogs,
          s.targetPercent,
          latePolicy,
          odPolicy,
          s.priorAttended,
          s.priorTotal
        );
        return { subject: s, stats: st };
      })
      .filter(({ stats }) => stats.percentage !== null && stats.percentage < 75)
      .sort((a, b) => (a.stats.percentage ?? 0) - (b.stats.percentage ?? 0));
  }, [activeSubjects, logs, latePolicy, odPolicy]);

  // Upcoming classes remaining today based on live local time
  const nowDate = new Date();
  const nowHHMM = `${String(nowDate.getHours()).padStart(2, '0')}:${String(nowDate.getMinutes()).padStart(2, '0')}`;
  const todayDayOfWeek = nowDate.getDay();
  const upcomingToday = useMemo(() => {
    if (getHolidayInfo(todayStr)) return [];
    return slots
      .filter((slot) => {
        if (slot.dayOfWeek !== todayDayOfWeek) return false;
        const sub = subjectMap.get(slot.subjectId);
        return sub && !sub.archived && slot.endTime > nowHHMM;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .slice(0, 3);
  }, [slots, todayDayOfWeek, subjectMap, nowHHMM, todayStr, userHolidayMap]);

  // Last 7 days quick weekly overview
  const weeklySummary = useMemo(() => {
    const days: { dateStr: string; label: string; attended: number; conducted: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const ds = shiftDate(todayStr, -i);
      const dayLogs = logsByDate.get(ds) ?? [];
      let att = 0;
      let cond = 0;
      for (const l of dayLogs) {
        const hrs = getDurationHours(l.startTime, l.endTime);
        const score = scoreLogEntry(l.status, latePolicy, odPolicy, hrs);
        att += score.attended;
        cond += score.conducted;
      }
      days.push({
        dateStr: ds,
        label: parseLocalDate(ds).toLocaleDateString('en-US', { weekday: 'narrow' }),
        attended: att,
        conducted: cond,
      });
    }
    return days;
  }, [todayStr, logsByDate, latePolicy, odPolicy]);

  const scheduledSlots = useMemo(() => {
    return slots
      .filter((slot) => {
        if (slot.dayOfWeek !== selectedDayOfWeek) return false;
        const sub = subjectMap.get(slot.subjectId);
        return sub && !sub.archived;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [slots, selectedDayOfWeek, subjectMap]);

  const extraLogs = useMemo(() => {
    return logs
      .filter((l) => l.date === selectedDate && l.isExtra)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [logs, selectedDate]);

  const selectedHoliday = getHolidayInfo(selectedDate);
  const specialWorkingNote = SPECIAL_WORKING_DAYS[selectedDate] ?? null;

  const calendarCells = useMemo(() => {
    const first = new Date(monthCursor.year, monthCursor.month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(monthCursor.year, monthCursor.month + 1, 0).getDate();
    const cells: { dateStr: string | null; day: number | null }[] = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ dateStr: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({
        dateStr: toLocalDateString(new Date(monthCursor.year, monthCursor.month, d)),
        day: d,
      });
    }
    return cells;
  }, [monthCursor]);

  const monthLabel = new Date(monthCursor.year, monthCursor.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const formattedHeaderDate = parseLocalDate(selectedDate).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const selectDateAndSyncMonth = (dateStr: string) => {
    onChangeDate(dateStr);
    const d = parseLocalDate(dateStr);
    if (d.getMonth() !== monthCursor.month || d.getFullYear() !== monthCursor.year) {
      setMonthCursor({ year: d.getFullYear(), month: d.getMonth() });
    }
    setExpandedSlotId(null);
  };

  const shiftMonth = (delta: number) => {
    setMonthCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const handleImport = async () => {
    setImporting(true);
    try {
      await onImportCsdd();
    } finally {
      setImporting(false);
    }
  };

  const handleMark = async (slot: TimetableSlot, status: AttendanceStatus) => {
    setBusyId(slot.id);
    try {
      await onMarkSlot(slot, selectedDate, status);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNote = async (slot: TimetableSlot, log: AttendanceLog | undefined) => {
    setBusyId(slot.id);
    try {
      if (log) {
        await onUpdateLog(log.id, { note: noteDraft });
      } else {
        await onMarkSlot(slot, selectedDate, 'present', noteDraft);
      }
      setExpandedSlotId(null);
      setNoteDraft('');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveHoliday = async () => {
    await onSetHoliday(selectedDate, holidayDraft.trim() || 'Holiday');
    setShowHolidayInput(false);
    setHolidayDraft('');
  };

  const hasCsddLoaded = slots.length > 0 || activeSubjects.length > 0;

  const statusSummaryLine =
    overallStats.status === 'empty'
      ? `Target ${defaultTargetPercent}% · Calculated by hours · 2027 General Holidays loaded.`
      : overallStats.status === 'below'
        ? `Below ${defaultTargetPercent}% target — attend the next ${formatHours(overallStats.mustAttend)} to catch up.`
        : `On track above ${defaultTargetPercent}% — you can miss ${formatHours(overallStats.canMiss)} upcoming.`;

  // Upcoming holidays within the viewed month for quick scanning
  const monthPrefix = `${monthCursor.year}-${String(monthCursor.month + 1).padStart(2, '0')}`;
  const monthHolidays = useMemo(() => {
    const map = new Map<string, string>();
    for (const [date, h] of GENERAL_HOLIDAYS_MAP.entries()) {
      if (date.startsWith(monthPrefix)) map.set(date, h.title);
    }
    for (const h of holidays) {
      if (h.date.startsWith(monthPrefix)) map.set(h.date, h.title);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [monthPrefix, holidays]);

  return (
    <div className="space-y-5">
      {/* Summary Card */}
      <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl overflow-hidden">
        <div className="bg-teal-500/10 border-b border-teal-500/20 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <Info className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm font-medium text-teal-200 leading-snug">
              {studentName ? `${studentName} · ` : ''}
              {semesterName || 'Personal Timetable'} · {statusSummaryLine}
            </p>
          </div>
          {hasCsddLoaded && (
            <button
              type="button"
              onClick={onOpenUploadTimetable}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-200 bg-[#161b22] border border-teal-500/40 hover:border-teal-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Update timetable
            </button>
          )}
        </div>

        <div className="px-5 py-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="space-y-0.5">
            <p className="text-xs text-slate-400">Overall</p>
            <p
              className={`font-mono text-2xl font-bold tabular-nums ${
                overallStats.percentage === null
                  ? 'text-[#f0f4f8]'
                  : overallStats.percentage < 75
                    ? 'text-red-400'
                    : overallStats.percentage < 85
                      ? 'text-amber-300'
                      : 'text-emerald-400'
              }`}
            >
              {formatPercent(overallStats.percentage)}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-slate-400">Attended / Total hrs</p>
            <p className="font-mono text-2xl font-bold text-[#f0f4f8] tabular-nums">
              {formatCount(overallStats.attended)}
              <span className="text-slate-500 font-normal text-lg">
                /{formatCount(overallStats.total)}
              </span>
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-slate-400">Present / Absent hrs</p>
            <p className="font-mono text-2xl font-bold tabular-nums">
              <span className="text-emerald-400">
                {formatCount(overallStats.presentHours)}
              </span>
              <span className="text-slate-600 font-normal mx-1">/</span>
              <span className="text-red-400">{formatCount(overallStats.absentHours)}</span>
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-slate-400">Target</p>
            <p className="font-mono text-2xl font-bold text-teal-300 tabular-nums">
              {defaultTargetPercent}%
            </p>
          </div>
        </div>

        {/* Last 7 Days Weekly Strip */}
        <div className="px-5 py-3 border-t border-[#2a313c] bg-[#1c222b]/50 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-400">Last 7 days</span>
          <div className="flex items-center gap-2">
            {weeklySummary.map((day) => {
              const rate = day.conducted > 0 ? day.attended / day.conducted : null;
              const pillColor =
                rate === null
                  ? 'bg-[#0d1117] border-[#2a313c] text-slate-500'
                  : rate >= 0.85
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : rate >= 0.75
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-red-500/15 border-red-500/40 text-red-300';
              return (
                <button
                  key={day.dateStr}
                  type="button"
                  onClick={() => selectDateAndSyncMonth(day.dateStr)}
                  title={`${formatReadableDate(day.dateStr)}: ${day.conducted > 0 ? `${formatCount(day.attended)}/${formatCount(day.conducted)} hrs` : 'No classes logged'}`}
                  className={`w-7 h-7 rounded-full border text-[11px] font-semibold flex items-center justify-center cursor-pointer transition-colors ${pillColor}`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Low Attendance Alert Banner */}
      {lowSubjects.length > 0 && (
        <section className="bg-red-500/10 border border-red-500/35 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs sm:text-sm">
            <p className="font-semibold text-red-300">
              Attendance alert ({lowSubjects.length}{' '}
              {lowSubjects.length === 1 ? 'subject' : 'subjects'} below 75%)
            </p>
            <p className="text-red-200/90 leading-relaxed">
              {lowSubjects
                .slice(0, 2)
                .map(
                  ({ subject, stats }) =>
                    `Your ${subject.code || subject.name} attendance is ${formatPercent(stats.percentage)}. Attend the next ${formatHours(stats.mustAttend)} to catch up.`
                )
                .join(' ')}
            </p>
          </div>
        </section>
      )}

      {/* Upcoming Classes Today Strip */}
      {upcomingToday.length > 0 && (
        <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-300 shrink-0">
            <Clock className="w-4 h-4" />
            Upcoming today
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {upcomingToday.map((slot) => {
              const sub = subjectMap.get(slot.subjectId);
              const isLive = slot.startTime <= nowHHMM && slot.endTime > nowHHMM;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => selectDateAndSyncMonth(todayStr)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    isLive
                      ? 'bg-teal-500/15 border-teal-400 text-teal-200 font-semibold'
                      : 'bg-[#0d1117] border-[#2a313c] text-slate-300 hover:border-teal-400/50'
                  }`}
                >
                  <span>{sub?.code || sub?.name}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {formatTime12h(slot.startTime)}
                  </span>
                  {isLive && <span className="text-[10px] text-teal-300">LIVE</span>}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Upload Personal Timetable / Optional CSD-D Preset Banner when empty */}
      {!hasCsddLoaded && (
        <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[#f0f4f8]">
              Upload your personal timetable
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Upload a PDF, JPG, or PNG of your college timetable to automatically extract your own
              subjects, codes, days, and timings — then review and confirm before saving.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenUploadTimetable}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Upload Timetable
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={handleImport}
              className="px-4 py-2.5 text-sm font-medium text-teal-300 bg-[#1c222b] border border-teal-500/40 hover:border-teal-400 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              {importing ? 'Loading...' : 'Import CSD-D Preset'}
            </button>
            <button
              type="button"
              onClick={onOpenAddSubject}
              className="px-4 py-2.5 text-sm font-medium text-slate-200 bg-[#1c222b] border border-[#303846] hover:border-slate-500 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              Add manually
            </button>
          </div>
        </section>
      )}

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Daily Attendance Calendar Card */}
        <section className="lg:col-span-5 bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-2 text-slate-300 hover:text-white hover:bg-[#1c222b] rounded-lg transition-colors cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="text-center">
              <h2 className="font-display text-base font-bold text-[#f0f4f8]">{monthLabel}</h2>
              <p className="text-xs text-slate-400 mt-0.5">Daily Attendance</p>
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-2 text-slate-300 hover:text-white hover:bg-[#1c222b] rounded-lg transition-colors cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => selectDateAndSyncMonth(todayStr)}
                className="p-2 text-teal-400 hover:text-teal-300 hover:bg-[#1c222b] rounded-lg transition-colors cursor-pointer"
                title="Jump to today"
                aria-label="Jump to today"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-y-2 gap-x-1 pt-1">
            {WEEKDAY_INITIALS.map((label, idx) => (
              <div
                key={`hdr-${idx}`}
                className="text-center text-xs font-semibold text-slate-400 pb-1"
              >
                {label}
              </div>
            ))}

            {calendarCells.map((cell, idx) => {
              if (!cell.dateStr || !cell.day) {
                return <div key={`empty-${idx}`} className="h-10" />;
              }

              const dayLogs = logsByDate.get(cell.dateStr) ?? [];
              const isToday = cell.dateStr === todayStr;
              const isSelected = cell.dateStr === selectedDate;
              const holiday = getHolidayInfo(cell.dateStr);
              const isSpecialWorking = Boolean(SPECIAL_WORKING_DAYS[cell.dateStr]);

              const attendedCount = dayLogs.filter(
                (l) => l.status === 'present' || l.status === 'od' || l.status === 'late'
              ).length;
              const absentCount = dayLogs.filter((l) => l.status === 'absent').length;

              let ringStyle =
                'border-2 border-[#303846] text-slate-400 bg-[#161b22] hover:border-slate-500';

              if (holiday) {
                ringStyle = isSelected
                  ? 'border-2 border-violet-400 text-violet-200 bg-violet-500/25 font-semibold'
                  : 'border-2 border-violet-400/70 text-violet-300 bg-violet-500/10 font-semibold';
              } else if (absentCount > 0 && attendedCount === 0) {
                ringStyle = isSelected
                  ? 'border-2 border-red-400 text-red-200 bg-red-500/25 font-semibold'
                  : 'border-2 border-red-400/80 text-red-300 bg-[#161b22] font-semibold';
              } else if (absentCount > 0 && attendedCount > 0) {
                ringStyle = isSelected
                  ? 'border-2 border-amber-400 text-amber-200 bg-amber-500/25 font-semibold'
                  : 'border-2 border-amber-400/80 text-amber-300 bg-[#161b22] font-semibold';
              } else if (attendedCount > 0) {
                ringStyle = isSelected
                  ? 'border-2 border-emerald-400 text-emerald-200 bg-emerald-500/25 font-semibold'
                  : 'border-2 border-emerald-400/80 text-emerald-300 bg-[#161b22] font-semibold';
              } else if (isToday) {
                ringStyle = isSelected
                  ? 'border-2 border-dashed border-amber-400 text-amber-200 bg-amber-500/15 font-bold'
                  : 'border-2 border-dashed border-amber-400 text-amber-300 bg-[#161b22] font-bold';
              } else if (isSelected) {
                ringStyle = 'border-2 border-teal-400 text-teal-200 bg-teal-500/15 font-semibold';
              } else if (isSpecialWorking) {
                ringStyle = 'border-2 border-teal-500/60 text-teal-300 bg-teal-500/10 font-medium';
              }

              return (
                <div key={cell.dateStr} className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => selectDateAndSyncMonth(cell.dateStr!)}
                    aria-label={
                      holiday
                        ? `${formatReadableDate(cell.dateStr)} — Holiday: ${holiday.title}`
                        : formatReadableDate(cell.dateStr)
                    }
                    aria-pressed={isSelected}
                    title={holiday ? `Holiday: ${holiday.title}` : SPECIAL_WORKING_DAYS[cell.dateStr] || undefined}
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-mono text-xs tabular-nums transition-colors cursor-pointer ${ringStyle} ${
                      isSelected && !isToday ? 'ring-2 ring-teal-400/25' : ''
                    }`}
                  >
                    {cell.day}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Legend Row */}
          <div className="pt-3 border-t border-[#2a313c] flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Present
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-400" aria-hidden="true" />
              Absent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" aria-hidden="true" />
              Mixed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-400" aria-hidden="true" />
              Holiday
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full border border-dashed border-amber-400" aria-hidden="true" />
              Today
            </span>
          </div>

          {/* Holidays in this Month */}
          {monthHolidays.length > 0 && (
            <div className="pt-3 border-t border-[#2a313c] space-y-1.5">
              <p className="text-[11px] font-semibold text-violet-300">
                Holidays in {monthLabel}
              </p>
              <ul className="space-y-1">
                {monthHolidays.map(([dateStr, title]) => (
                  <li key={dateStr}>
                    <button
                      type="button"
                      onClick={() => selectDateAndSyncMonth(dateStr)}
                      className="w-full flex items-center justify-between gap-2 text-left text-xs text-slate-300 hover:text-violet-200 py-0.5 cursor-pointer"
                    >
                      <span className="truncate">{title}</span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        {dateStr.slice(8, 10)} {monthLabel.slice(0, 3)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Selected Day Schedule Card */}
        <section className="lg:col-span-7 bg-[#161b22] border border-[#2a313c] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2a313c] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => selectDateAndSyncMonth(shiftDate(selectedDate, -1))}
              className="p-2 text-slate-300 hover:text-white hover:bg-[#1c222b] rounded-lg transition-colors cursor-pointer"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <h2 className="font-display text-base font-bold text-[#f0f4f8] text-center">
              {formattedHeaderDate}
            </h2>

            <button
              type="button"
              onClick={() => selectDateAndSyncMonth(shiftDate(selectedDate, 1))}
              className="p-2 text-slate-300 hover:text-white hover:bg-[#1c222b] rounded-lg transition-colors cursor-pointer"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {specialWorkingNote && (
            <div className="px-5 py-2.5 bg-teal-500/10 border-b border-teal-500/20 text-xs text-teal-200">
              {specialWorkingNote}
            </div>
          )}

          {/* Quick Action Strip */}
          {hasCsddLoaded && (
            <div className="px-5 py-2.5 bg-[#1c222b] border-b border-[#2a313c] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {scheduledSlots.length > 0 && !selectedHoliday && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === 'ALL'}
                      onClick={async () => {
                        setBusyId('ALL');
                        try {
                          await onMarkAll(scheduledSlots, selectedDate, 'present');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      All present
                    </button>
                    <button
                      type="button"
                      disabled={busyId === 'ALL'}
                      onClick={async () => {
                        setBusyId('ALL');
                        try {
                          await onMarkAll(scheduledSlots, selectedDate, 'absent');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-red-300 bg-red-500/15 hover:bg-red-500/25 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      All absent
                    </button>
                  </>
                )}

                {selectedHoliday?.isCustom ? (
                  <button
                    type="button"
                    onClick={() => onRemoveHoliday(selectedDate)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-[#161b22] border border-[#303846] hover:border-slate-500 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    Remove holiday
                  </button>
                ) : !selectedHoliday ? (
                  <button
                    type="button"
                    onClick={() => setShowHolidayInput((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-400 hover:text-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <CalendarOff className="w-3.5 h-3.5" />
                    Holiday
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                onClick={onOpenExtraModal}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-300 hover:bg-teal-500/15 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Extra class
              </button>
            </div>
          )}

          {showHolidayInput && !selectedHoliday && (
            <div className="px-5 py-3 border-b border-[#2a313c] bg-[#1c222b] flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={holidayDraft}
                onChange={(e) => setHolidayDraft(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.holidayTitleMax}
                placeholder="Holiday name (e.g. Exam Break, College Fest)"
                className="flex-1 px-3 py-1.5 text-xs text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowHolidayInput(false)}
                  className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveHoliday}
                  className="px-3 py-1.5 text-xs font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-lg cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          )}

          {selectedHoliday ? (
            <div className="p-8 text-center space-y-2">
              <CalendarOff className="w-7 h-7 text-violet-400 mx-auto" />
              <p className="font-display text-base font-bold text-[#f0f4f8]">
                {selectedHoliday.title}
              </p>
              <p className="text-xs text-violet-300">
                {selectedHoliday.isCustom ? 'Custom holiday' : '2027 General Holiday'} · No classes counted
              </p>
              {selectedHoliday.note && (
                <p className="text-xs text-slate-400 pt-1">{selectedHoliday.note}</p>
              )}
            </div>
          ) : scheduledSlots.length === 0 && extraLogs.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-400">
                {selectedDayOfWeek === 0
                  ? 'Sunday — no classes scheduled.'
                  : 'No classes scheduled for this day.'}
              </p>
              {hasCsddLoaded && (
                <button
                  type="button"
                  onClick={onOpenTimetable}
                  className="px-3.5 py-2 text-xs font-medium text-teal-300 bg-teal-500/15 hover:bg-teal-500/25 rounded-lg cursor-pointer"
                >
                  Edit weekly timetable
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-[#2a313c]">
              {scheduledSlots.map((slot) => {
                const sub = subjectMap.get(slot.subjectId);
                if (!sub) return null;
                const logId = sanitizeId(`${selectedDate}_${slot.id}`);
                const log = logsById.get(logId);
                const isExpanded = expandedSlotId === slot.id;
                const roomText = slot.room || sub.room;
                const hrs = getDurationHours(slot.startTime, slot.endTime);
                const metaLine = [
                  sub.code || null,
                  `${formatTime12h(slot.startTime)} - ${formatTime12h(slot.endTime)}`,
                  formatHours(hrs),
                ]
                  .filter(Boolean)
                  .join(' · ');
                const subDetail = [slot.label || null, roomText || null]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <li key={slot.id} className="p-5 hover:bg-[#1c222b]/60 transition-colors space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (isExpanded) {
                              setExpandedSlotId(null);
                            } else {
                              setExpandedSlotId(slot.id);
                              setNoteDraft(log?.note ?? '');
                            }
                          }}
                          className="text-left group cursor-pointer"
                        >
                          <h3 className="font-display text-sm sm:text-base font-bold text-[#f0f4f8] group-hover:text-teal-300 transition-colors">
                            {sub.name}
                          </h3>
                        </button>
                        <p className="text-xs sm:text-sm font-medium text-slate-300 tabular-nums">
                          {metaLine}
                        </p>
                        {subDetail && (
                          <p className="text-xs text-slate-400">{subDetail}</p>
                        )}
                        {sub.professor && (
                          <p className="text-xs text-slate-500">Given by {sub.professor}</p>
                        )}
                        {log?.note && !isExpanded && (
                          <p className="text-xs text-teal-300 pt-0.5">Note: {log.note}</p>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === slot.id}
                          onClick={() => {
                            if (!log) void handleMark(slot, 'present');
                            else if (log.status === 'present') void handleMark(slot, 'absent');
                            else setExpandedSlotId(isExpanded ? null : slot.id);
                          }}
                          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${badgeClasses(
                            log?.status ?? null
                          )}`}
                          title={
                            !log
                              ? 'Tap to mark Present'
                              : log.status === 'present'
                                ? 'Tap to toggle Absent'
                                : 'Tap to change status'
                          }
                        >
                          {log ? STATUS_META[log.status].label : 'Mark'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isExpanded) {
                              setExpandedSlotId(null);
                            } else {
                              setExpandedSlotId(slot.id);
                              setNoteDraft(log?.note ?? '');
                            }
                          }}
                          className="text-[11px] font-medium text-slate-500 hover:text-teal-300 cursor-pointer whitespace-nowrap"
                        >
                          {isExpanded ? 'Hide options' : 'More options'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-[#2a313c] space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {STATUS_BUTTONS.map((st) => {
                            const active = log?.status === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={busyId === slot.id}
                                onClick={() => handleMark(slot, st)}
                                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? badgeClasses(st)
                                    : 'bg-[#0d1117] text-slate-300 border-[#303846] hover:border-slate-500'
                                }`}
                              >
                                {STATUS_META[st].label}
                              </button>
                            );
                          })}

                          {log && (
                            <button
                              type="button"
                              onClick={() => onClearLog(log.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-400 hover:text-red-300 hover:bg-red-500/15 rounded-md cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Clear
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            maxLength={BLUEPRINT_LIMITS.noteMax}
                            placeholder="Add unit or topic note (e.g. Unit 1 · Introduction)"
                            className="flex-1 px-3 py-1.5 text-xs text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-md focus:outline-none focus:border-teal-400"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveNote(slot, log)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-md cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}

              {extraLogs.map((log) => {
                const sub = subjectMap.get(log.subjectId);
                if (!sub) return null;
                return (
                  <li key={log.id} className="p-5 bg-[#1c222b]/40">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <h3 className="font-display text-sm sm:text-base font-bold text-[#f0f4f8]">
                          {sub.name}
                        </h3>
                        <p className="text-xs sm:text-sm font-medium text-slate-300 tabular-nums">
                          {formatTime12h(log.startTime)} - {formatTime12h(log.endTime)} ·{' '}
                          {formatHours(getDurationHours(log.startTime, log.endTime))} · Extra class
                        </p>
                        {log.note && <p className="text-xs text-slate-400">{log.note}</p>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={log.status}
                          onChange={(e) =>
                            onUpdateLog(log.id, { status: e.target.value as AttendanceStatus })
                          }
                          aria-label="Extra class status"
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${badgeClasses(
                            log.status
                          )}`}
                        >
                          {STATUS_BUTTONS.map((st) => (
                            <option key={st} value={st} className="text-slate-100 bg-[#161b22]">
                              {STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => onClearLog(log.id)}
                          className="p-1.5 text-slate-500 hover:text-red-300 hover:bg-red-500/15 rounded-md cursor-pointer"
                          aria-label="Remove extra class"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
