import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  WEEKDAYS,
  type Subject,
  type TimetableSlot,
} from '../types/attendance';
import type { SlotInput } from '../hooks/useAttendanceData';

interface SlotModalProps {
  open: boolean;
  initialSlot: TimetableSlot | null;
  defaultDayOfWeek: number;
  subjects: Subject[];
  onClose: () => void;
  onSave: (input: SlotInput, slotId?: string) => Promise<void>;
  onDelete?: (slotId: string) => Promise<void>;
}

export function SlotModal({
  open,
  initialSlot,
  defaultDayOfWeek,
  subjects,
  onClose,
  onSave,
  onDelete,
}: SlotModalProps) {
  const activeSubjects = subjects.filter((s) => !s.archived || s.id === initialSlot?.subjectId);
  const [subjectId, setSubjectId] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(defaultDayOfWeek);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [room, setRoom] = useState('');
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialSlot) {
      setSubjectId(initialSlot.subjectId);
      setDayOfWeek(initialSlot.dayOfWeek);
      setStartTime(initialSlot.startTime);
      setEndTime(initialSlot.endTime);
      setRoom(initialSlot.room);
      setLabel(initialSlot.label);
    } else {
      const firstSub = activeSubjects[0];
      setSubjectId(firstSub?.id ?? '');
      setDayOfWeek(defaultDayOfWeek);
      setStartTime('09:00');
      setEndTime('10:00');
      setRoom(firstSub?.room ?? '');
      setLabel('');
    }
    setFormError(null);
  }, [open, initialSlot, defaultDayOfWeek]);

  if (!open) return null;

  const handleSubjectChange = (nextId: string) => {
    setSubjectId(nextId);
    if (!initialSlot) {
      const sub = subjects.find((s) => s.id === nextId);
      if (sub?.room) setRoom(sub.room);
    }
  };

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
      await onSave(
        {
          subjectId,
          dayOfWeek,
          startTime,
          endTime,
          room: room.trim(),
          label: label.trim(),
        },
        initialSlot?.id
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save class slot.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialSlot || !onDelete) return;
    setSaving(true);
    setFormError(null);
    try {
      await onDelete(initialSlot.id);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to remove class slot.');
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
      aria-labelledby="slot-modal-title"
    >
      <div className="w-full max-w-md bg-[#161b22] border border-[#2a313c] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#2a313c] flex items-center justify-between">
          <h2 id="slot-modal-title" className="font-display text-base font-bold text-[#f0f4f8]">
            {initialSlot ? 'Edit weekly class' : 'Add weekly class'}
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
              Add at least one subject before scheduling weekly classes.
            </p>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="slot-sub" className="block text-xs font-medium text-slate-300">
                  Subject
                </label>
                <select
                  id="slot-sub"
                  value={subjectId}
                  onChange={(e) => handleSubjectChange(e.target.value)}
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
                <label htmlFor="slot-day" className="block text-xs font-medium text-slate-300">
                  Day of week
                </label>
                <select
                  id="slot-day"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className={inputClass}
                >
                  {WEEKDAYS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.long}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="slot-start" className="block text-xs font-medium text-slate-300">
                    Start time
                  </label>
                  <input
                    id="slot-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="slot-end" className="block text-xs font-medium text-slate-300">
                    End time
                  </label>
                  <input
                    id="slot-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="slot-room" className="block text-xs font-medium text-slate-300">
                    Room (optional)
                  </label>
                  <input
                    id="slot-room"
                    type="text"
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.roomMax}
                    placeholder="CM-227"
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="slot-label" className="block text-xs font-medium text-slate-300">
                    Session note
                  </label>
                  <input
                    id="slot-label"
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.labelMax}
                    placeholder="e.g. Period III"
                    className={inputClass}
                  />
                </div>
              </div>
            </>
          )}

          {formError && (
            <p className="text-sm text-red-400" role="alert">
              {formError}
            </p>
          )}

          <div className="pt-2 flex items-center justify-between gap-2">
            <div>
              {initialSlot && onDelete && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/15 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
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
                  {saving ? 'Saving...' : initialSlot ? 'Save changes' : 'Add class'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
