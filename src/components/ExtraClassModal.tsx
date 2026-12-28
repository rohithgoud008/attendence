import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  STATUS_META,
  type AttendanceStatus,
  type Subject,
} from '../types/attendance';
import type { ExtraClassInput } from '../hooks/useAttendanceData';

interface ExtraClassModalProps {
  open: boolean;
  defaultDate: string;
  subjects: Subject[];
  onClose: () => void;
  onSave: (input: ExtraClassInput) => Promise<void>;
}

const STATUS_OPTIONS: AttendanceStatus[] = ['present', 'absent', 'late', 'od', 'cancelled'];

function darkOptionClass(opt: AttendanceStatus): string {
  switch (opt) {
    case 'present':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50';
    case 'absent':
      return 'bg-red-500/20 text-red-300 border-red-500/50';
    case 'late':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/50';
    case 'od':
      return 'bg-teal-500/20 text-teal-300 border-teal-500/50';
    case 'cancelled':
      return 'bg-slate-700/60 text-slate-200 border-slate-500';
  }
}

export function ExtraClassModal({
  open,
  defaultDate,
  subjects,
  onClose,
  onSave,
}: ExtraClassModalProps) {
  const activeSubjects = subjects.filter((s) => !s.archived);
  const [subjectId, setSubjectId] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('15:00');
  const [status, setStatus] = useState<AttendanceStatus>('present');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSubjectId(activeSubjects[0]?.id ?? '');
    setDate(defaultDate);
    setStartTime('14:00');
    setEndTime('15:00');
    setStatus('present');
    setNote('');
    setFormError(null);
  }, [open, defaultDate]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!subjectId) {
      setFormError('Select a subject.');
      return;
    }
    if (startTime >= endTime) {
      setFormError('End time must be after start time.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onSave({
        subjectId,
        date,
        startTime,
        endTime,
        status,
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to log extra class.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-400/20 focus:border-teal-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="extra-modal-title"
    >
      <div className="w-full max-w-md bg-[#161b22] border border-[#2a313c] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#2a313c] flex items-center justify-between">
          <h2 id="extra-modal-title" className="font-display text-base font-bold text-[#f0f4f8]">
            Log extra class
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-md cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {activeSubjects.length === 0 ? (
            <p className="text-sm text-slate-400">
              Add a subject first to log extra or makeup classes.
            </p>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="extra-sub" className="block text-xs font-medium text-slate-300">
                  Subject
                </label>
                <select
                  id="extra-sub"
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className={inputClass}
                  required
                >
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code ? `${s.code} — ${s.name}` : s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="extra-date" className="block text-xs font-medium text-slate-300">
                  Date
                </label>
                <input
                  id="extra-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="extra-start" className="block text-xs font-medium text-slate-300">
                    Start time
                  </label>
                  <input
                    id="extra-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="extra-end" className="block text-xs font-medium text-slate-300">
                    End time
                  </label>
                  <input
                    id="extra-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">Status</span>
                <div className="flex flex-wrap gap-1.5">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setStatus(opt)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        status === opt
                          ? darkOptionClass(opt)
                          : 'bg-[#0d1117] text-slate-300 border-[#303846] hover:border-slate-500'
                      }`}
                    >
                      {STATUS_META[opt].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="extra-note" className="block text-xs font-medium text-slate-300">
                  Note (optional)
                </label>
                <input
                  id="extra-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.noteMax}
                  placeholder="Makeup lecture or lab revision"
                  className={inputClass}
                />
              </div>
            </>
          )}

          {formError && (
            <p className="text-sm text-red-400" role="alert">
              {formError}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 bg-[#1c222b] border border-[#303846] hover:border-slate-500 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {activeSubjects.length > 0 && (
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {saving ? 'Logging...' : 'Save extra class'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
