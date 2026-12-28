import { useMemo, useState } from 'react';
import { Copy, Plus, Upload } from 'lucide-react';
import { CSDD_META } from '../data/csddTimetable';
import { formatHours, formatTime12h, getDurationHours } from '../lib/attendanceMath';
import {
  SUBJECT_COLORS,
  WEEKDAYS,
  type Subject,
  type TimetableSlot,
} from '../types/attendance';

interface TimetableViewProps {
  subjects: Subject[];
  slots: TimetableSlot[];
  workingDays: number[];
  semesterName: string;
  onAddSlot: (dayOfWeek: number) => void;
  onEditSlot: (slot: TimetableSlot) => void;
  onCopyDay: (fromDay: number, toDay: number) => Promise<void>;
  onImportCsdd: () => Promise<void>;
  onOpenUploadTimetable: () => void;
  onAddSubject: () => void;
}

export function TimetableView({
  subjects,
  slots,
  workingDays,
  semesterName,
  onAddSlot,
  onEditSlot,
  onCopyDay,
  onImportCsdd,
  onOpenUploadTimetable,
  onAddSubject,
}: TimetableViewProps) {
  const [showAllDays, setShowAllDays] = useState(false);
  const [copyFrom, setCopyFrom] = useState(1);
  const [copyTo, setCopyTo] = useState(2);
  const [copying, setCopying] = useState(false);
  const [importing, setImporting] = useState(false);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);

  const displayedDays = useMemo(() => {
    if (showAllDays) return WEEKDAYS;
    const set = new Set(workingDays);
    for (const s of slots) set.add(s.dayOfWeek);
    return WEEKDAYS.filter((d) => set.has(d.value));
  }, [showAllDays, workingDays, slots]);

  const handleCopy = async () => {
    if (copyFrom === copyTo) return;
    setCopying(true);
    try {
      await onCopyDay(copyFrom, copyTo);
    } finally {
      setCopying(false);
    }
  };

  const handleImport = async () => {
    setImporting(true);
    try {
      await onImportCsdd();
    } finally {
      setImporting(false);
    }
  };

  const isCsddSchedule =
    subjects.some((s) => s.id.startsWith('csdd_')) ||
    semesterName.toUpperCase().includes('CSD-D');

  if (activeSubjects.length === 0) {
    return (
      <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-10 text-center space-y-4">
        <div className="max-w-md mx-auto space-y-1.5">
          <h2 className="font-display text-lg font-bold text-[#f0f4f8]">
            Upload your personal weekly timetable
          </h2>
          <p className="text-sm text-slate-400">
            Upload a PDF, JPG, or PNG timetable to automatically extract your subjects, days, and
            timings — or load the CSD-D preset if that is your section.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenUploadTimetable}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-xl transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload Timetable
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={handleImport}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-teal-300 bg-[#1c222b] border border-teal-500/40 hover:border-teal-400 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            {importing ? 'Loading...' : 'Import CSD-D Preset'}
          </button>
          <button
            type="button"
            onClick={onAddSubject}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-200 bg-[#1c222b] border border-[#303846] hover:border-slate-500 rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add manually
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Contextual Timing Banner */}
      {isCsddSchedule ? (
        <div className="bg-teal-500/10 border border-teal-500/20 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-200">
          <span className="font-medium">
            Section {CSDD_META.section} · Room {CSDD_META.room} · Class Incharge:{' '}
            {CSDD_META.classIncharge}
          </span>
          <span className="font-mono tabular-nums">
            Break: {CSDD_META.breakTime} · Lunch: {CSDD_META.lunchTime}
          </span>
        </div>
      ) : semesterName ? (
        <div className="bg-teal-500/10 border border-teal-500/20 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-200">
          <span className="font-medium">{semesterName}</span>
          <span className="text-teal-300/80">Personal timetable</span>
        </div>
      ) : null}

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenUploadTimetable}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-200 bg-teal-500/15 border border-teal-500/40 hover:border-teal-400 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload timetable
          </button>

          <button
            type="button"
            onClick={() => setShowAllDays((prev) => !prev)}
            className="px-3 py-2 text-xs font-medium text-slate-200 bg-[#161b22] border border-[#2a313c] hover:border-slate-500 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            {showAllDays ? 'Working days only' : 'Show all 7 days'}
          </button>

          {isCsddSchedule && (
            <button
              type="button"
              disabled={importing}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-300 bg-[#161b22] border border-[#2a313c] hover:border-teal-500/50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {importing ? 'Syncing...' : 'Sync CSD-D timetable'}
            </button>
          )}

          {slots.length > 0 && (
            <div className="inline-flex flex-wrap items-center gap-2 bg-[#161b22] border border-[#2a313c] rounded-xl px-2.5 py-1.5 text-xs">
              <span className="text-slate-400">Copy</span>
              <select
                value={copyFrom}
                onChange={(e) => setCopyFrom(Number(e.target.value))}
                aria-label="Copy schedule from day"
                className="font-medium text-[#f0f4f8] bg-[#161b22] focus:outline-none cursor-pointer"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.short}
                  </option>
                ))}
              </select>
              <span className="text-slate-500">to</span>
              <select
                value={copyTo}
                onChange={(e) => setCopyTo(Number(e.target.value))}
                aria-label="Copy schedule to day"
                className="font-medium text-[#f0f4f8] bg-[#161b22] focus:outline-none cursor-pointer"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.short}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={copying || copyFrom === copyTo}
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-teal-300 bg-teal-500/15 hover:bg-teal-500/25 disabled:opacity-40 rounded cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onAddSlot(1)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add class slot
        </button>
      </div>

      {/* Weekly Day Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(() => {
          const now = new Date();
          const todayDow = now.getDay();
          const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
          return displayedDays.map((day) => {
            const isToday = day.value === todayDow;
            const daySlots = slots
              .filter((s) => s.dayOfWeek === day.value && subjectMap.has(s.subjectId))
              .sort((a, b) => a.startTime.localeCompare(b.startTime));

            return (
              <div
                key={day.value}
                className={`bg-[#161b22] rounded-2xl flex flex-col overflow-hidden border ${
                  isToday ? 'border-teal-400/70' : 'border-[#2a313c]'
                }`}
              >
                <div
                  className={`px-4 py-3 border-b flex items-center justify-between ${
                    isToday
                      ? 'bg-teal-500/10 border-teal-500/30'
                      : 'bg-[#1c222b] border-[#2a313c]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-sm font-bold text-[#f0f4f8]">{day.long}</h2>
                      {isToday && (
                        <span className="text-[10px] font-bold text-teal-300 uppercase tracking-wide">
                          Today
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 tabular-nums">
                      {daySlots.length} {daySlots.length === 1 ? 'session' : 'sessions'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddSlot(day.value)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-300 bg-[#161b22] border border-[#303846] hover:border-teal-400/50 rounded-lg transition-colors cursor-pointer"
                    aria-label={`Add class on ${day.long}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>

                {daySlots.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No classes scheduled</div>
                ) : (
                  <ul className="divide-y divide-[#2a313c]">
                    {daySlots.map((slot) => {
                      const sub = subjectMap.get(slot.subjectId)!;
                      const color = SUBJECT_COLORS[sub.color];
                      const isLive = isToday && slot.startTime <= nowHHMM && slot.endTime > nowHHMM;
                      return (
                        <li key={slot.id}>
                          <button
                            type="button"
                            onClick={() => onEditSlot(slot)}
                            className={`w-full text-left px-4 py-3 transition-colors flex items-start gap-3 cursor-pointer ${
                              isLive ? 'bg-teal-500/10 hover:bg-teal-500/15' : 'hover:bg-[#1c222b]/70'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-10 rounded-sm shrink-0 mt-0.5 ${color.bar}`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-semibold text-[#f0f4f8] truncate">
                                  {sub.name}
                                </p>
                                {isLive && (
                                  <span className="text-[10px] font-bold text-teal-300 shrink-0">
                                    LIVE
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-teal-300/90 font-mono tabular-nums">
                                {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)} ·{' '}
                                {formatHours(getDurationHours(slot.startTime, slot.endTime))}
                              </p>
                              <p className="text-xs text-slate-400 truncate">
                                {[slot.label || null, slot.room || sub.room || null]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                              {sub.professor && (
                                <p className="text-[11px] text-slate-500 truncate">
                                  {sub.professor}
                                </p>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          });
        })()}
      </div>
    </div>
  );
}
