import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  extractTimetableFromFile,
  formatFileSize,
  validateTimetableFile,
} from '../lib/timetableExtractor';
import { BLUEPRINT_LIMITS, WEEKDAYS, type SubjectType } from '../types/attendance';
import {
  TIMETABLE_UPLOAD_LIMITS,
  type ExtractedSlot,
  type ExtractedSubject,
  type ExtractedTimetablePayload,
  type TimetableImportMode,
} from '../types/timetableUpload';

interface UploadTimetableModalProps {
  open: boolean;
  user: User;
  hasExistingSchedule: boolean;
  onClose: () => void;
  onConfirm: (
    payload: ExtractedTimetablePayload,
    mode: TimetableImportMode
  ) => Promise<void>;
}

type Step = 'upload' | 'scanning' | 'review';
type ReviewTab = 'subjects' | 'schedule';

let localSeq = 1;
function nextTempId(prefix: string): string {
  localSeq += 1;
  return `${prefix}_u${localSeq}_${Date.now().toString(36)}`;
}

export function UploadTimetableModal({
  open,
  user,
  hasExistingSchedule,
  onClose,
  onConfirm,
}: UploadTimetableModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<Step>('upload');
  const [reviewTab, setReviewTab] = useState<ReviewTab>('subjects');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [semesterName, setSemesterName] = useState('');
  const [subjects, setSubjects] = useState<ExtractedSubject[]>([]);
  const [slots, setSlots] = useState<ExtractedSlot[]>([]);
  const [dayFilter, setDayFilter] = useState<number | 'all'>('all');
  const [importMode, setImportMode] = useState<TimetableImportMode>(
    hasExistingSchedule ? 'replace' : 'merge'
  );

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setImportMode(hasExistingSchedule ? 'replace' : 'merge');
    }
  }, [open, hasExistingSchedule]);

  useEffect(() => {
    if (!selectedFile || !selectedFile.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.tempId, s])), [subjects]);

  const filteredSlots = useMemo(() => {
    const list = dayFilter === 'all' ? slots : slots.filter((s) => s.dayOfWeek === dayFilter);
    return [...list].sort((a, b) =>
      a.dayOfWeek === b.dayOfWeek
        ? a.startTime.localeCompare(b.startTime)
        : a.dayOfWeek - b.dayOfWeek
    );
  }, [slots, dayFilter]);

  const daysWithSlots = useMemo(() => {
    const set = new Set(slots.map((s) => s.dayOfWeek));
    return WEEKDAYS.filter((d) => set.has(d.value));
  }, [slots]);

  if (!open) return null;

  const resetAll = () => {
    setStep('upload');
    setReviewTab('subjects');
    setSelectedFile(null);
    setSemesterName('');
    setSubjects([]);
    setSlots([]);
    setDayFilter('all');
    setErrorMsg(null);
    setSaving(false);
    setDragActive(false);
  };

  const handleClose = () => {
    if (step === 'scanning' || saving) return;
    resetAll();
    onClose();
  };

  const acceptFile = (file: File | null | undefined) => {
    if (!file) return;
    const validationErr = validateTimetableFile(file);
    if (validationErr) {
      setErrorMsg(validationErr);
      setSelectedFile(null);
      return;
    }
    setErrorMsg(null);
    setSelectedFile(file);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    acceptFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    acceptFile(e.dataTransfer.files?.[0]);
  };

  const handleExtract = async () => {
    if (!selectedFile) return;
    setErrorMsg(null);
    setStep('scanning');
    try {
      const result = await extractTimetableFromFile(selectedFile, user);
      setSemesterName(result.semesterName);
      setSubjects(result.subjects);
      setSlots(result.slots);
      setDayFilter('all');
      setReviewTab('subjects');
      setStep('review');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to read this timetable. Please upload a clearer PDF, JPG, or PNG.';
      setErrorMsg(msg);
      setStep('upload');
    }
  };

  const handleUpdateSubject = (tempId: string, patch: Partial<ExtractedSubject>) => {
    setSubjects((prev) => prev.map((s) => (s.tempId === tempId ? { ...s, ...patch } : s)));
  };

  const handleAddSubject = () => {
    const newSub: ExtractedSubject = {
      tempId: nextTempId('sub'),
      name: '',
      code: '',
      type: 'lecture',
      professor: '',
      room: '',
    };
    setSubjects((prev) => [...prev, newSub]);
  };

  const handleDeleteSubject = (tempId: string) => {
    setSubjects((prev) => prev.filter((s) => s.tempId !== tempId));
    setSlots((prev) => prev.filter((slot) => slot.subjectTempId !== tempId));
  };

  const handleUpdateSlot = (tempId: string, patch: Partial<ExtractedSlot>) => {
    setSlots((prev) => prev.map((s) => (s.tempId === tempId ? { ...s, ...patch } : s)));
  };

  const handleAddSlot = () => {
    const fallbackSubId = subjects[0]?.tempId ?? '';
    if (!fallbackSubId) {
      setErrorMsg('Add at least one subject before adding class periods.');
      setReviewTab('subjects');
      return;
    }
    const newSlot: ExtractedSlot = {
      tempId: nextTempId('slot'),
      subjectTempId: fallbackSubId,
      dayOfWeek: dayFilter === 'all' ? 1 : dayFilter,
      periodLabel: '',
      startTime: '09:00',
      endTime: '10:00',
      room: subjects[0]?.room ?? '',
    };
    setSlots((prev) => [...prev, newSlot]);
  };

  const handleDeleteSlot = (tempId: string) => {
    setSlots((prev) => prev.filter((s) => s.tempId !== tempId));
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    const cleanedSubjects = subjects
      .map((s) => ({
        ...s,
        name: s.name.trim().slice(0, BLUEPRINT_LIMITS.subjectNameMax),
        code: s.code.trim().slice(0, BLUEPRINT_LIMITS.subjectCodeMax),
        professor: s.professor.trim().slice(0, BLUEPRINT_LIMITS.professorMax),
        room: s.room.trim().slice(0, BLUEPRINT_LIMITS.roomMax),
      }))
      .filter((s) => s.name.length > 0);

    if (cleanedSubjects.length === 0) {
      setReviewTab('subjects');
      setErrorMsg('Please keep or add at least one subject with a valid name.');
      return;
    }

    const validSubIds = new Set(cleanedSubjects.map((s) => s.tempId));
    for (const slot of slots) {
      if (!validSubIds.has(slot.subjectTempId)) {
        setReviewTab('schedule');
        setErrorMsg('Every class period must be assigned to a valid subject.');
        return;
      }
      if (
        !BLUEPRINT_LIMITS.timePattern.test(slot.startTime) ||
        !BLUEPRINT_LIMITS.timePattern.test(slot.endTime) ||
        slot.startTime >= slot.endTime
      ) {
        setReviewTab('schedule');
        setErrorMsg('Please ensure every class period has valid start and end times (start before end).');
        return;
      }
    }

    const cleanedSlots = slots.map((s) => ({
      ...s,
      periodLabel: s.periodLabel.trim().slice(0, BLUEPRINT_LIMITS.labelMax),
      room: s.room.trim().slice(0, BLUEPRINT_LIMITS.roomMax),
    }));

    setSaving(true);
    try {
      await onConfirm(
        {
          semesterName: semesterName.trim().slice(0, BLUEPRINT_LIMITS.semesterNameMax),
          subjects: cleanedSubjects,
          slots: cleanedSlots,
        },
        importMode
      );
      resetAll();
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not save your timetable right now. Please try again.';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-timetable-title"
    >
      <div className="w-full sm:max-w-3xl max-h-[92vh] sm:max-h-[88vh] bg-[#161b22] border border-[#2a313c] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#2a313c] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="upload-timetable-title"
              className="font-display text-base sm:text-lg font-bold text-[#f0f4f8]"
            >
              {step === 'review' ? 'Review Extracted Timetable' : 'Upload Timetable'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {step === 'upload'
                ? 'Upload a PDF, JPG, or PNG to extract your own subjects and schedule.'
                : step === 'scanning'
                  ? 'Reading subjects, codes, days, and timings...'
                  : 'Edit, add, or remove anything before saving to your account.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={step === 'scanning' || saving}
            className="p-2 text-slate-400 hover:text-white hover:bg-[#1c222b] disabled:opacity-40 rounded-lg cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="bg-red-500/15 border border-red-500/40 rounded-xl px-4 py-3 flex items-start gap-2.5 text-sm text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <p className="leading-snug">{errorMsg}</p>
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => inputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-colors cursor-pointer space-y-3 ${
                  dragActive
                    ? 'border-teal-400 bg-teal-500/10'
                    : 'border-[#303846] bg-[#0d1117] hover:border-teal-400/60'
                }`}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept={TIMETABLE_UPLOAD_LIMITS.acceptAttr}
                  onChange={handleInputChange}
                  className="hidden"
                />

                {selectedFile ? (
                  <div className="flex flex-col items-center gap-3">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Selected timetable preview"
                        className="max-h-48 rounded-xl border border-[#2a313c] object-contain"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center">
                        <FileText className="w-7 h-7 text-teal-300" />
                      </div>
                    )}
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[#f0f4f8] break-all">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-400 font-mono">
                        {formatFileSize(selectedFile.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFile(null);
                        setErrorMsg(null);
                      }}
                      className="text-xs font-medium text-teal-300 hover:text-teal-200 underline cursor-pointer"
                    >
                      Choose a different file
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center mx-auto">
                      <Upload className="w-5 h-5 text-teal-300" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#f0f4f8]">
                        Tap to browse or drop your timetable here
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Supports PDF, JPG, JPEG, and PNG · Max 10 MB
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-[#1c222b] border border-[#2a313c] rounded-xl px-4 py-3 text-xs text-slate-300 space-y-1">
                <p className="font-semibold text-[#f0f4f8]">Private to your account</p>
                <p className="text-slate-400 leading-relaxed">
                  Your uploaded timetable and extracted subjects are stored only under your personal
                  account. You can review and edit every subject and class period before saving, and
                  update anytime your schedule changes.
                </p>
              </div>
            </div>
          )}

          {step === 'scanning' && (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-teal-300 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-base font-bold text-[#f0f4f8]">
                  Scanning your timetable
                </p>
                <p className="text-xs text-slate-400 max-w-xs">
                  Identifying subject names, codes, days, period numbers, and class timings. This
                  usually takes a few seconds.
                </p>
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-4">
              {/* Semester / Label + Save Mode */}
              <div className="grid grid-cols-1 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">
                    Timetable label (optional)
                  </span>
                  <input
                    type="text"
                    value={semesterName}
                    onChange={(e) => setSemesterName(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.semesterNameMax}
                    placeholder="e.g. CSE-A · Sem 4 · Room B-204"
                    className="w-full px-3 py-2 text-sm text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-xl focus:outline-none focus:border-teal-400"
                  />
                </label>

                {hasExistingSchedule && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setImportMode('replace')}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        importMode === 'replace'
                          ? 'bg-teal-500/10 border-teal-400/70'
                          : 'bg-[#0d1117] border-[#2a313c] hover:border-slate-500'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#f0f4f8]">
                        Replace current timetable
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        Switches active schedule to this upload and archives removed subjects. Past
                        attendance logs stay safe.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportMode('merge')}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        importMode === 'merge'
                          ? 'bg-teal-500/10 border-teal-400/70'
                          : 'bg-[#0d1117] border-[#2a313c] hover:border-slate-500'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#f0f4f8]">
                        Add / merge with existing
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        Keeps your existing subjects and schedule, adding new extracted items along
                        with updates.
                      </p>
                    </button>
                  </div>
                )}
              </div>

              {/* Sub-tab Switcher */}
              <div className="flex items-center justify-between gap-2 border-b border-[#2a313c] pb-2">
                <div className="inline-flex items-center gap-1 bg-[#0d1117] border border-[#2a313c] p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setReviewTab('subjects')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      reviewTab === 'subjects'
                        ? 'bg-teal-400 text-[#042f2e]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Subjects ({subjects.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewTab('schedule')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      reviewTab === 'schedule'
                        ? 'bg-teal-400 text-[#042f2e]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Schedule ({slots.length})
                  </button>
                </div>

                {reviewTab === 'subjects' ? (
                  <button
                    type="button"
                    onClick={handleAddSubject}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-teal-300 bg-teal-500/15 hover:bg-teal-500/25 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add subject
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-teal-300 bg-teal-500/15 hover:bg-teal-500/25 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add period
                  </button>
                )}
              </div>

              {reviewTab === 'subjects' && (
                <div className="space-y-3">
                  {subjects.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No subjects left. Click &ldquo;Add subject&rdquo; to create one.
                    </div>
                  ) : (
                    subjects.map((sub, idx) => (
                      <div
                        key={sub.tempId}
                        className="bg-[#0d1117] border border-[#2a313c] rounded-xl p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-slate-500">
                            Subject #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubject(sub.tempId)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-400 hover:text-red-300 hover:bg-red-500/15 rounded-md cursor-pointer"
                            aria-label={`Remove ${sub.name || 'subject'}`}
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <input
                            type="text"
                            value={sub.name}
                            onChange={(e) =>
                              handleUpdateSubject(sub.tempId, { name: e.target.value })
                            }
                            maxLength={BLUEPRINT_LIMITS.subjectNameMax}
                            placeholder="Subject name *"
                            aria-label="Subject name"
                            className="sm:col-span-6 px-3 py-2 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />
                          <input
                            type="text"
                            value={sub.code}
                            onChange={(e) =>
                              handleUpdateSubject(sub.tempId, { code: e.target.value })
                            }
                            maxLength={BLUEPRINT_LIMITS.subjectCodeMax}
                            placeholder="Code (optional)"
                            aria-label="Subject code"
                            className="sm:col-span-3 px-3 py-2 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />
                          <select
                            value={sub.type}
                            onChange={(e) =>
                              handleUpdateSubject(sub.tempId, {
                                type: e.target.value as SubjectType,
                              })
                            }
                            aria-label="Subject type"
                            className="sm:col-span-3 px-3 py-2 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400 cursor-pointer"
                          >
                            <option value="lecture">Lecture</option>
                            <option value="lab">Lab</option>
                            <option value="tutorial">Tutorial</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={sub.professor}
                            onChange={(e) =>
                              handleUpdateSubject(sub.tempId, { professor: e.target.value })
                            }
                            maxLength={BLUEPRINT_LIMITS.professorMax}
                            placeholder="Faculty / Professor (optional)"
                            aria-label="Faculty name"
                            className="px-3 py-1.5 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />
                          <input
                            type="text"
                            value={sub.room}
                            onChange={(e) =>
                              handleUpdateSubject(sub.tempId, { room: e.target.value })
                            }
                            maxLength={BLUEPRINT_LIMITS.roomMax}
                            placeholder="Room / Lab (optional)"
                            aria-label="Default room"
                            className="px-3 py-1.5 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {reviewTab === 'schedule' && (
                <div className="space-y-3">
                  {daysWithSlots.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDayFilter('all')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border cursor-pointer ${
                          dayFilter === 'all'
                            ? 'bg-teal-500/20 text-teal-200 border-teal-400/60'
                            : 'bg-[#0d1117] text-slate-400 border-[#2a313c] hover:text-white'
                        }`}
                      >
                        All ({slots.length})
                      </button>
                      {daysWithSlots.map((day) => {
                        const count = slots.filter((s) => s.dayOfWeek === day.value).length;
                        return (
                          <button
                            key={day.value}
                            type="button"
                            onClick={() => setDayFilter(day.value)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border cursor-pointer ${
                              dayFilter === day.value
                                ? 'bg-teal-500/20 text-teal-200 border-teal-400/60'
                                : 'bg-[#0d1117] text-slate-400 border-[#2a313c] hover:text-white'
                            }`}
                          >
                            {day.short} ({count})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {filteredSlots.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No class periods for this view. Click &ldquo;Add period&rdquo; to add one.
                    </div>
                  ) : (
                    filteredSlots.map((slot) => (
                      <div
                        key={slot.tempId}
                        className="bg-[#0d1117] border border-[#2a313c] rounded-xl p-3 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <select
                            value={slot.subjectTempId}
                            onChange={(e) =>
                              handleUpdateSlot(slot.tempId, { subjectTempId: e.target.value })
                            }
                            aria-label="Class subject"
                            className="sm:col-span-5 px-2.5 py-2 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400 cursor-pointer"
                          >
                            {subjects.map((s) => (
                              <option key={s.tempId} value={s.tempId}>
                                {s.name || 'Unnamed subject'}
                              </option>
                            ))}
                          </select>

                          <select
                            value={slot.dayOfWeek}
                            onChange={(e) =>
                              handleUpdateSlot(slot.tempId, { dayOfWeek: Number(e.target.value) })
                            }
                            aria-label="Day of week"
                            className="sm:col-span-3 px-2.5 py-2 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400 cursor-pointer"
                          >
                            {WEEKDAYS.map((d) => (
                              <option key={d.value} value={d.value}>
                                {d.long}
                              </option>
                            ))}
                          </select>

                          <input
                            type="text"
                            value={slot.periodLabel}
                            onChange={(e) =>
                              handleUpdateSlot(slot.tempId, { periodLabel: e.target.value })
                            }
                            maxLength={BLUEPRINT_LIMITS.labelMax}
                            placeholder="Period (e.g. P1)"
                            aria-label="Period label"
                            className="sm:col-span-3 px-2.5 py-2 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />

                          <button
                            type="button"
                            onClick={() => handleDeleteSlot(slot.tempId)}
                            className="sm:col-span-1 p-2 text-slate-400 hover:text-red-300 hover:bg-red-500/15 rounded-lg flex items-center justify-center cursor-pointer"
                            aria-label={`Delete period for ${subjectMap.get(slot.subjectTempId)?.name || 'subject'}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="time"
                            value={slot.startTime}
                            onChange={(e) =>
                              handleUpdateSlot(slot.tempId, { startTime: e.target.value })
                            }
                            aria-label="Start time"
                            className="px-2.5 py-1.5 text-xs font-mono text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />
                          <input
                            type="time"
                            value={slot.endTime}
                            onChange={(e) =>
                              handleUpdateSlot(slot.tempId, { endTime: e.target.value })
                            }
                            aria-label="End time"
                            className="px-2.5 py-1.5 text-xs font-mono text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />
                          <input
                            type="text"
                            value={slot.room}
                            onChange={(e) =>
                              handleUpdateSlot(slot.tempId, { room: e.target.value })
                            }
                            maxLength={BLUEPRINT_LIMITS.roomMax}
                            placeholder="Room"
                            aria-label="Period room"
                            className="px-2.5 py-1.5 text-xs text-[#f0f4f8] bg-[#161b22] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-[#2a313c] bg-[#1c222b] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          {step === 'upload' && (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedFile}
                onClick={handleExtract}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-45 rounded-xl transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Extract Timetable
              </button>
            </>
          )}

          {step === 'scanning' && (
            <p className="text-xs text-slate-400 w-full text-center">
              Please keep this window open while scanning completes...
            </p>
          )}

          {step === 'review' && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setStep('upload');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Upload another
              </button>
              <button
                type="button"
                disabled={saving || subjects.length === 0}
                onClick={handleConfirm}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Confirm &amp; Save
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
