import { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Calculator, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { computeStats, formatCount, formatHours, formatPercent } from '../lib/attendanceMath';
import {
  SUBJECT_COLORS,
  type AttendanceLog,
  type LatePolicy,
  type OdPolicy,
  type Subject,
} from '../types/attendance';

interface SubjectsViewProps {
  subjects: Subject[];
  logs: AttendanceLog[];
  latePolicy: LatePolicy;
  odPolicy: OdPolicy;
  onAddSubject: () => void;
  onOpenUploadTimetable: () => void;
  onEditSubject: (subject: Subject) => void;
  onToggleArchive: (subject: Subject) => Promise<void>;
  onDeleteSubject: (subjectId: string) => Promise<void>;
}

export function SubjectsView({
  subjects,
  logs,
  latePolicy,
  odPolicy,
  onAddSubject,
  onOpenUploadTimetable,
  onEditSubject,
  onToggleArchive,
  onDeleteSubject,
}: SubjectsViewProps) {
  const [filter, setFilter] = useState<'active' | 'archived'>('active');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [calcId, setCalcId] = useState<string | null>(null);
  const [simAttend, setSimAttend] = useState(3);
  const [simMiss, setSimMiss] = useState(0);

  const visibleSubjects = useMemo(() => {
    return subjects.filter((s) => (filter === 'archived' ? s.archived : !s.archived));
  }, [subjects, filter]);

  const statsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStats>>();
    for (const s of subjects) {
      const subLogs = logs.filter((l) => l.subjectId === s.id);
      map.set(
        s.id,
        computeStats(subLogs, s.targetPercent, latePolicy, odPolicy, s.priorAttended, s.priorTotal)
      );
    }
    return map;
  }, [subjects, logs, latePolicy, odPolicy]);

  const activeCount = subjects.filter((s) => !s.archived).length;
  const archivedCount = subjects.filter((s) => s.archived).length;

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteSubject(id);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#161b22] border border-[#2a313c] rounded-xl self-start">
          <button
            type="button"
            onClick={() => setFilter('active')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'active'
                ? 'bg-teal-400 text-[#042f2e]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('archived')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'archived'
                ? 'bg-teal-400 text-[#042f2e]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Archived ({archivedCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onOpenUploadTimetable}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-semibold text-teal-200 bg-[#161b22] border border-teal-500/40 hover:border-teal-400 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Upload timetable
          </button>
          <button
            type="button"
            onClick={onAddSubject}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add subject
          </button>
        </div>
      </div>

      {visibleSubjects.length === 0 ? (
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-[#f0f4f8]">
            {filter === 'active' ? 'No subjects added yet' : 'No archived subjects'}
          </p>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {filter === 'active'
              ? 'Upload your timetable (PDF, JPG, or PNG) to extract your personal subjects automatically, or add them manually.'
              : 'Archived subjects appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleSubjects.map((subject) => {
            const stats = statsMap.get(subject.id)!;
            const color = SUBJECT_COLORS[subject.color];
            const barPct = stats.percentage === null ? 0 : Math.min(100, stats.percentage);
            const barTone =
              stats.percentage === null
                ? 'bg-slate-600'
                : stats.percentage < 75
                  ? 'bg-red-400'
                  : stats.percentage < 85
                    ? 'bg-amber-400'
                    : 'bg-emerald-400';

            const pctTone =
              stats.percentage === null
                ? 'text-slate-500'
                : stats.percentage < 75
                  ? 'text-red-400'
                  : stats.percentage < 85
                    ? 'text-amber-300'
                    : 'text-emerald-400';

            const marginText =
              stats.status === 'empty'
                ? 'No hours logged yet'
                : stats.status === 'below'
                  ? `Attend next ${formatHours(stats.mustAttend)} to reach ${subject.targetPercent}%`
                  : `Can miss ${formatHours(stats.canMiss)} while staying ≥ ${subject.targetPercent}%`;

            const confirming = confirmDeleteId === subject.id;
            const calcOpen = calcId === subject.id;
            const projTotal = stats.total + simAttend + simMiss;
            const projAttended = stats.attended + simAttend;
            const projPct = projTotal > 0 ? (projAttended / projTotal) * 100 : null;

            return (
              <div
                key={subject.id}
                className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`w-1.5 h-10 rounded-sm shrink-0 mt-0.5 ${color.bar}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="font-display text-sm sm:text-base font-bold text-[#f0f4f8] leading-snug">
                        {subject.name}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {[
                          subject.code || null,
                          subject.type.charAt(0).toUpperCase() + subject.type.slice(1),
                          subject.room || null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {subject.professor && (
                        <p className="text-xs text-slate-500">Given by {subject.professor}</p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className={`font-mono text-xl font-bold tabular-nums ${pctTone}`}>
                      {formatPercent(stats.percentage)}
                    </p>
                    <p className="font-mono text-xs text-slate-400 tabular-nums">
                      {formatCount(stats.attended)}/{formatCount(stats.total)} hrs
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="relative h-2 bg-[#0d1117] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barTone}`}
                      style={{ width: `${barPct}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-px bg-white/80"
                      style={{ left: `${subject.targetPercent}%` }}
                      title={`Target ${subject.targetPercent}%`}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <p className={`text-xs font-medium ${pctTone}`}>{marginText}</p>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      Target {subject.targetPercent}%
                    </span>
                  </div>
                </div>

                {calcOpen && (
                  <div className="bg-[#0d1117] border border-[#2a313c] rounded-xl p-3 space-y-2.5 text-xs">
                    <p className="font-semibold text-teal-300">Future attendance projection</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-slate-400">Attend next (hrs)</span>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          step={0.5}
                          value={simAttend}
                          onChange={(e) => setSimAttend(Math.max(0, Number(e.target.value)))}
                          className="w-full px-2.5 py-1.5 font-mono text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400">Miss next (hrs)</span>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          step={0.5}
                          value={simMiss}
                          onChange={(e) => setSimMiss(Math.max(0, Number(e.target.value)))}
                          className="w-full px-2.5 py-1.5 font-mono text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                        />
                      </label>
                    </div>
                    <p className="text-slate-300">
                      Projected:{' '}
                      <span
                        className={`font-mono font-bold ${
                          projPct === null
                            ? 'text-slate-400'
                            : projPct < 75
                              ? 'text-red-400'
                              : projPct < 85
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                        }`}
                      >
                        {formatPercent(projPct)}
                      </span>{' '}
                      <span className="text-slate-500 font-mono">
                        ({formatCount(projAttended)}/{formatCount(projTotal)} hrs)
                      </span>
                    </p>
                  </div>
                )}

                <div className="pt-2 border-t border-[#2a313c] flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (calcOpen) setCalcId(null);
                      else {
                        setCalcId(subject.id);
                        setSimAttend(stats.mustAttend > 0 ? stats.mustAttend : 2);
                        setSimMiss(0);
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      calcOpen
                        ? 'text-teal-300 bg-teal-500/15'
                        : 'text-slate-400 hover:text-teal-300 hover:bg-[#1c222b]'
                    }`}
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    Predict
                  </button>
                  <div className="flex items-center gap-1">
                  {confirming ? (
                    <div className="inline-flex items-center gap-2">
                      <span className="text-xs text-red-400">Delete all logs?</span>
                      <button
                        type="button"
                        disabled={busyId === subject.id}
                        onClick={() => handleDelete(subject.id)}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onEditSubject(subject)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-400 hover:text-teal-300 hover:bg-[#1c222b] rounded-md cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleArchive(subject)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-400 hover:text-teal-300 hover:bg-[#1c222b] rounded-md cursor-pointer"
                      >
                        {subject.archived ? (
                          <>
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            Restore
                          </>
                        ) : (
                          <>
                            <Archive className="w-3.5 h-3.5" />
                            Archive
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(subject.id)}
                        className="p-1.5 text-slate-500 hover:text-red-300 hover:bg-red-500/15 rounded-md cursor-pointer"
                        aria-label={`Delete ${subject.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
