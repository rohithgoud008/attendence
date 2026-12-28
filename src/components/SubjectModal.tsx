import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  SUBJECT_COLORS,
  type Subject,
  type SubjectColor,
  type SubjectType,
} from '../types/attendance';
import type { SubjectInput } from '../hooks/useAttendanceData';

interface SubjectModalProps {
  open: boolean;
  initialSubject: Subject | null;
  defaultTargetPercent: number;
  onClose: () => void;
  onSave: (input: SubjectInput, subjectId?: string) => Promise<void>;
}

const COLOR_KEYS = Object.keys(SUBJECT_COLORS) as SubjectColor[];

export function SubjectModal({
  open,
  initialSubject,
  defaultTargetPercent,
  onClose,
  onSave,
}: SubjectModalProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<SubjectType>('lecture');
  const [professor, setProfessor] = useState('');
  const [room, setRoom] = useState('');
  const [color, setColor] = useState<SubjectColor>('forest');
  const [targetPercent, setTargetPercent] = useState(defaultTargetPercent);
  const [priorAttended, setPriorAttended] = useState(0);
  const [priorTotal, setPriorTotal] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialSubject) {
      setName(initialSubject.name);
      setCode(initialSubject.code);
      setType(initialSubject.type);
      setProfessor(initialSubject.professor);
      setRoom(initialSubject.room);
      setColor(initialSubject.color);
      setTargetPercent(initialSubject.targetPercent);
      setPriorAttended(initialSubject.priorAttended);
      setPriorTotal(initialSubject.priorTotal);
    } else {
      setName('');
      setCode('');
      setType('lecture');
      setProfessor('');
      setRoom('');
      setColor('forest');
      setTargetPercent(defaultTargetPercent);
      setPriorAttended(0);
      setPriorTotal(0);
    }
    setFormError(null);
  }, [open, initialSubject, defaultTargetPercent]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Enter a subject name.');
      return;
    }
    if (priorAttended > priorTotal) {
      setFormError('Starting attended hours cannot exceed starting total hours.');
      return;
    }
    if (targetPercent < BLUEPRINT_LIMITS.targetMin || targetPercent > BLUEPRINT_LIMITS.targetMax) {
      setFormError(`Target percentage must be between ${BLUEPRINT_LIMITS.targetMin} and ${BLUEPRINT_LIMITS.targetMax}.`);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await onSave(
        {
          name: trimmedName,
          code: code.trim(),
          type,
          professor: professor.trim(),
          room: room.trim(),
          color,
          targetPercent,
          priorAttended,
          priorTotal,
          archived: initialSubject?.archived ?? false,
        },
        initialSubject?.id
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save subject.');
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
      aria-labelledby="subject-modal-title"
    >
      <div className="w-full max-w-lg bg-[#161b22] border border-[#2a313c] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#2a313c] flex items-center justify-between">
          <h2 id="subject-modal-title" className="font-display text-base font-bold text-[#f0f4f8]">
            {initialSubject ? 'Edit subject' : 'Add subject'}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="sub-name" className="block text-xs font-medium text-slate-300">
                Subject name
              </label>
              <input
                id="sub-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.subjectNameMax}
                placeholder="e.g. Discrete Mathematics"
                className={inputClass}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-code" className="block text-xs font-medium text-slate-300">
                Code
              </label>
              <input
                id="sub-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.subjectCodeMax}
                placeholder="25IT251"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="sub-type" className="block text-xs font-medium text-slate-300">
                Type
              </label>
              <select
                id="sub-type"
                value={type}
                onChange={(e) => setType(e.target.value as SubjectType)}
                className={inputClass}
              >
                <option value="lecture">Lecture</option>
                <option value="lab">Lab</option>
                <option value="tutorial">Tutorial</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-room" className="block text-xs font-medium text-slate-300">
                Default room
              </label>
              <input
                id="sub-room"
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.roomMax}
                placeholder="CM-227"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-target" className="block text-xs font-medium text-slate-300">
                Target %
              </label>
              <input
                id="sub-target"
                type="number"
                min={BLUEPRINT_LIMITS.targetMin}
                max={BLUEPRINT_LIMITS.targetMax}
                value={targetPercent}
                onChange={(e) => setTargetPercent(Number(e.target.value))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sub-prof" className="block text-xs font-medium text-slate-300">
              Faculty (optional)
            </label>
            <input
              id="sub-prof"
              type="text"
              value={professor}
              onChange={(e) => setProfessor(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.professorMax}
              placeholder="Mrs P Nagarani"
              className={inputClass}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-300">Accent marker</span>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_KEYS.map((key) => {
                const c = SUBJECT_COLORS[key];
                const selected = color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColor(key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      selected
                        ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                        : 'border-[#303846] bg-[#0d1117] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-sm ${c.bar}`} aria-hidden="true" />
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#2a313c] space-y-2">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-slate-300">
                Starting hours before tracking (optional)
              </p>
              <p className="text-xs text-slate-500">
                Use if you are joining mid-semester with prior attended and conducted hours.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="sub-prior-att" className="block text-xs text-slate-400">
                  Attended hours so far
                </label>
                <input
                  id="sub-prior-att"
                  type="number"
                  min={0}
                  step={0.5}
                  max={BLUEPRINT_LIMITS.priorMax}
                  value={priorAttended}
                  onChange={(e) => setPriorAttended(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sub-prior-tot" className="block text-xs text-slate-400">
                  Total conducted hours so far
                </label>
                <input
                  id="sub-prior-tot"
                  type="number"
                  min={0}
                  step={0.5}
                  max={BLUEPRINT_LIMITS.priorMax}
                  value={priorTotal}
                  onChange={(e) => setPriorTotal(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>
          </div>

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
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : initialSubject ? 'Save changes' : 'Add subject'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
