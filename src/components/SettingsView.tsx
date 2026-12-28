import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Download, KeyRound, Moon, Sun, Trash2, UserX } from 'lucide-react';
import {
  GENERAL_HOLIDAYS_2027,
  GENERAL_HOLIDAYS_NOTE,
} from '../data/holidays2027';
import { exportAttendanceCsv, formatReadableDate, toLocalDateString } from '../lib/attendanceMath';
import {
  BLUEPRINT_LIMITS,
  WEEKDAYS,
  type AppTheme,
  type AttendanceLog,
  type Holiday,
  type LatePolicy,
  type OdPolicy,
  type Subject,
  type UserProfile,
} from '../types/attendance';

interface SettingsViewProps {
  user: User;
  profile: UserProfile | null;
  subjects: Subject[];
  logs: AttendanceLog[];
  holidays: Holiday[];
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  onSaveSettings: (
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
  ) => Promise<void>;
  onAddHoliday: (date: string, title: string) => Promise<void>;
  onRemoveHoliday: (date: string) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onDeleteAccount: (currentPassword?: string) => Promise<void>;
}

export function SettingsView({
  user,
  profile,
  subjects,
  logs,
  holidays,
  theme,
  onChangeTheme,
  onSaveSettings,
  onAddHoliday,
  onRemoveHoliday,
  onChangePassword,
  onDeleteAccount,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [semesterName, setSemesterName] = useState(profile?.semesterName ?? '');
  const [collegeName, setCollegeName] = useState(profile?.collegeName ?? '');
  const [branch, setBranch] = useState(profile?.branch ?? '');
  const [yearOfStudy, setYearOfStudy] = useState(profile?.yearOfStudy ?? '');
  const [section, setSection] = useState(profile?.section ?? '');
  const [rollNumber, setRollNumber] = useState(profile?.rollNumber ?? '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL ?? '');

  const [targetPercent, setTargetPercent] = useState(profile?.targetPercent ?? 75);
  const [latePolicy, setLatePolicy] = useState<LatePolicy>(profile?.latePolicy ?? 'present');
  const [odPolicy, setOdPolicy] = useState<OdPolicy>(profile?.odPolicy ?? 'present');
  const [workingDays, setWorkingDays] = useState<number[]>(profile?.workingDays ?? [1, 2, 3, 4, 5, 6]);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newHolidayDate, setNewHolidayDate] = useState(toLocalDateString());
  const [newHolidayTitle, setNewHolidayTitle] = useState('');

  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [changingPwd, setChangingPwd] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePwd, setDeletePwd] = useState('');
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isPasswordUser = user.providerData.some((p) => p.providerId === 'password');

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setSemesterName(profile.semesterName);
    setCollegeName(profile.collegeName ?? '');
    setBranch(profile.branch ?? '');
    setYearOfStudy(profile.yearOfStudy ?? '');
    setSection(profile.section ?? '');
    setRollNumber(profile.rollNumber ?? '');
    setPhotoURL(profile.photoURL ?? '');
    setTargetPercent(profile.targetPercent);
    setLatePolicy(profile.latePolicy);
    setOdPolicy(profile.odPolicy);
    setWorkingDays(profile.workingDays);
  }, [profile]);

  const toggleDay = (dayVal: number) => {
    setWorkingDays((prev) => {
      if (prev.includes(dayVal)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayVal) : prev;
      }
      return [...prev, dayVal];
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await onSaveSettings({
        displayName,
        semesterName,
        collegeName,
        branch,
        yearOfStudy,
        section,
        rollNumber,
        photoURL,
        targetPercent,
        latePolicy,
        odPolicy,
        workingDays,
        theme,
      });
      setSavedMsg('Profile & settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleThemeSelect = async (next: AppTheme) => {
    onChangeTheme(next);
    try {
      await onSaveSettings({ theme: next });
    } catch {
      // localStorage already updated
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);
    if (newPwd.length < 6) {
      setPwdErr('New password must be at least 6 characters.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdErr('New passwords do not match.');
      return;
    }
    setChangingPwd(true);
    try {
      await onChangePassword(currPwd, newPwd);
      setCurrPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setPwdMsg('Password updated successfully.');
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setChangingPwd(false);
    }
  };

  const handleDeleteAccountSubmit = async () => {
    setDeleteErr(null);
    if (isPasswordUser && !deletePwd) {
      setDeleteErr('Please enter your password to confirm deletion.');
      return;
    }
    setDeleting(true);
    try {
      await onDeleteAccount(deletePwd || undefined);
    } catch (err) {
      setDeleteErr(err instanceof Error ? err.message : 'Could not delete account.');
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportAttendanceCsv(subjects, logs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${toLocalDateString()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddHolidaySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate) return;
    await onAddHoliday(newHolidayDate, newHolidayTitle.trim() || 'Holiday');
    setNewHolidayTitle('');
  };

  const weekdayHolidays = GENERAL_HOLIDAYS_2027.filter((h) => !h.isSundayFestival);
  const sundayFestivals = GENERAL_HOLIDAYS_2027.filter((h) => h.isSundayFestival);

  const inputClass =
    'w-full px-3 py-2 text-sm text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-400/20 focus:border-teal-400';

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Appearance Toggle */}
      <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-[#f0f4f8]">Appearance</h2>
          <p className="text-xs text-slate-400">
            Choose between the default Obsidian dark theme or a light theme.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 bg-[#0d1117] border border-[#2a313c] rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void handleThemeSelect('dark')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              theme === 'dark' ? 'bg-teal-400 text-[#042f2e]' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Dark
          </button>
          <button
            type="button"
            onClick={() => void handleThemeSelect('light')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              theme === 'light' ? 'bg-teal-400 text-[#042f2e]' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Light
          </button>
        </div>
      </div>

      {/* Student Profile & Attendance Rules */}
      <form
        onSubmit={handleSave}
        className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 space-y-5"
      >
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-[#f0f4f8]">
            Student profile &amp; attendance rules
          </h2>
          <p className="text-xs text-slate-400">
            Update your academic details and match rules to your college policy.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="set-name" className="block text-xs font-medium text-slate-300">
              Full name
            </label>
            <input
              id="set-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.displayNameMax}
              className={inputClass}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-roll" className="block text-xs font-medium text-slate-300">
              Roll number
            </label>
            <input
              id="set-roll"
              type="text"
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.rollNumberMax}
              placeholder="e.g. 24XX1A6701"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="set-college" className="block text-xs font-medium text-slate-300">
              College name
            </label>
            <input
              id="set-college"
              type="text"
              value={collegeName}
              onChange={(e) => setCollegeName(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.collegeNameMax}
              placeholder="Your college or university"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-photo" className="block text-xs font-medium text-slate-300">
              Profile picture URL (optional)
            </label>
            <input
              id="set-photo"
              type="url"
              value={photoURL}
              onChange={(e) => setPhotoURL(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.photoUrlMax}
              placeholder="https://..."
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="set-branch" className="block text-xs font-medium text-slate-300">
              Branch
            </label>
            <input
              id="set-branch"
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.branchMax}
              placeholder="e.g. CSD / CSE"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-year" className="block text-xs font-medium text-slate-300">
              Year of study
            </label>
            <input
              id="set-year"
              type="text"
              value={yearOfStudy}
              onChange={(e) => setYearOfStudy(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.yearOfStudyMax}
              placeholder="e.g. 2nd Year"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-section" className="block text-xs font-medium text-slate-300">
              Section
            </label>
            <input
              id="set-section"
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.sectionMax}
              placeholder="e.g. D"
              className={inputClass}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="set-sem" className="block text-xs font-medium text-slate-300">
            Semester / timetable label
          </label>
          <input
            id="set-sem"
            type="text"
            value={semesterName}
            onChange={(e) => setSemesterName(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.semesterNameMax}
            placeholder="e.g. Sem 4 · Room B-204"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="set-target" className="block text-xs font-medium text-slate-300">
              Default target %
            </label>
            <input
              id="set-target"
              type="number"
              min={BLUEPRINT_LIMITS.targetMin}
              max={BLUEPRINT_LIMITS.targetMax}
              value={targetPercent}
              onChange={(e) => setTargetPercent(Number(e.target.value))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-late" className="block text-xs font-medium text-slate-300">
              Late counts as
            </label>
            <select
              id="set-late"
              value={latePolicy}
              onChange={(e) => setLatePolicy(e.target.value as LatePolicy)}
              className={inputClass}
            >
              <option value="present">Full present (1.0)</option>
              <option value="half">Half credit (0.5)</option>
              <option value="absent">Absent (0.0)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-od" className="block text-xs font-medium text-slate-300">
              On Duty (OD) counts as
            </label>
            <select
              id="set-od"
              value={odPolicy}
              onChange={(e) => setOdPolicy(e.target.value as OdPolicy)}
              className={inputClass}
            >
              <option value="present">Present (counts toward total)</option>
              <option value="exclude">Excluded (ignored)</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-300">Working college days</span>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => {
              const active = workingDays.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => toggleDay(day.value)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-400 text-[#042f2e] border-teal-400'
                      : 'bg-[#0d1117] text-slate-300 border-[#303846] hover:border-slate-500'
                  }`}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            {savedMsg && <span className="text-emerald-400 font-medium">{savedMsg}</span>}
            {errorMsg && <span className="text-red-400 font-medium">{errorMsg}</span>}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save profile & settings'}
          </button>
        </div>
      </form>

      {/* Change Password (Email/Password Accounts) */}
      {isPasswordUser && (
        <form
          onSubmit={handlePasswordSubmit}
          className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-teal-400" />
            <h2 className="font-display text-base font-bold text-[#f0f4f8]">Change password</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="password"
              required
              value={currPwd}
              onChange={(e) => setCurrPwd(e.target.value)}
              placeholder="Current password"
              className={inputClass}
              autoComplete="current-password"
            />
            <input
              type="password"
              required
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="New password (min 6)"
              className={inputClass}
              autoComplete="new-password"
            />
            <input
              type="password"
              required
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder="Confirm new password"
              className={inputClass}
              autoComplete="new-password"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              {pwdMsg && <span className="text-emerald-400 font-medium">{pwdMsg}</span>}
              {pwdErr && <span className="text-red-400 font-medium">{pwdErr}</span>}
            </div>
            <button
              type="submit"
              disabled={changingPwd}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-teal-200 bg-[#0d1117] border border-teal-500/40 hover:border-teal-400 disabled:opacity-50 rounded-xl cursor-pointer"
            >
              {changingPwd ? 'Updating...' : 'Update password'}
            </button>
          </div>
        </form>
      )}

      {/* Custom Holidays Manager */}
      <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-[#f0f4f8]">Custom holidays</h2>
          <p className="text-xs text-slate-400">
            Add extra college breaks, bandhs, or fest holidays beyond the official 2027 list below.
          </p>
        </div>

        <form onSubmit={handleAddHolidaySubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="date"
            value={newHolidayDate}
            onChange={(e) => setNewHolidayDate(e.target.value)}
            className="px-3 py-2 text-sm font-mono tabular-nums text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
            required
          />
          <input
            type="text"
            value={newHolidayTitle}
            onChange={(e) => setNewHolidayTitle(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.holidayTitleMax}
            placeholder="Holiday title (e.g. Tech Fest)"
            className="flex-1 px-3 py-2 text-sm text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-lg focus:outline-none focus:border-teal-400"
          />
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            Add holiday
          </button>
        </form>

        {holidays.length > 0 && (
          <ul className="divide-y divide-[#2a313c] border-t border-[#2a313c]">
            {holidays.map((h) => (
              <li key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#f0f4f8]">{h.title}</p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {formatReadableDate(h.date)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveHoliday(h.date)}
                  className="p-1.5 text-slate-500 hover:text-red-300 hover:bg-red-500/15 rounded-md cursor-pointer"
                  aria-label={`Remove ${h.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Built-in 2027 General Holidays Reference Table */}
      <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#2a313c] space-y-1">
          <h2 className="font-display text-base font-bold text-[#f0f4f8]">
            2027 General Holidays ({GENERAL_HOLIDAYS_2027.length})
          </h2>
          <p className="text-xs text-violet-300">{GENERAL_HOLIDAYS_NOTE}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#2a313c] bg-[#1c222b]">
                <th className="py-2.5 px-5 text-xs font-semibold text-slate-400">Date</th>
                <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Day</th>
                <th className="py-2.5 px-5 text-xs font-semibold text-slate-400">Occasion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a313c]">
              {weekdayHolidays.map((h) => (
                <tr key={h.date} className="hover:bg-[#1c222b]/50">
                  <td className="py-2.5 px-5 font-mono text-xs text-violet-300 tabular-nums whitespace-nowrap">
                    {h.date}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-400 whitespace-nowrap">{h.day}</td>
                  <td className="py-2.5 px-5 text-xs font-medium text-[#f0f4f8]">{h.title}</td>
                </tr>
              ))}
              <tr className="bg-[#1c222b]">
                <td colSpan={3} className="py-2 px-5 text-[11px] font-semibold text-slate-400">
                  Festivals occurring on Sunday (2027)
                </td>
              </tr>
              {sundayFestivals.map((h) => (
                <tr key={h.date} className="hover:bg-[#1c222b]/50">
                  <td className="py-2.5 px-5 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                    {h.date}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">{h.day}</td>
                  <td className="py-2.5 px-5 text-xs text-slate-300">{h.title}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Export */}
      <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-[#f0f4f8]">Export backup</h2>
          <p className="text-xs text-slate-400">
            Download all {logs.length} recorded attendance entries as a CSV spreadsheet.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={logs.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 bg-[#1c222b] border border-[#303846] hover:border-teal-400/60 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Download CSV
        </button>
      </div>

      {/* Delete Account Section */}
      <div className="bg-red-500/5 border border-red-500/30 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-red-300">Delete account</h2>
            <p className="text-xs text-slate-400">
              Permanently remove your profile, subjects, timetable, and attendance history.
            </p>
          </div>
          {!showDeleteConfirm && (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-red-300 bg-red-500/10 border border-red-500/40 hover:bg-red-500/20 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <UserX className="w-4 h-4" />
              Delete my account
            </button>
          )}
        </div>

        {showDeleteConfirm && (
          <div className="pt-3 border-t border-red-500/20 space-y-3">
            {isPasswordUser ? (
              <input
                type="password"
                value={deletePwd}
                onChange={(e) => setDeletePwd(e.target.value)}
                placeholder="Enter your password to confirm deletion"
                className={inputClass}
              />
            ) : (
              <p className="text-xs text-slate-300">
                You will be prompted to confirm your Google account before deletion completes.
              </p>
            )}
            {deleteErr && <p className="text-xs text-red-300">{deleteErr}</p>}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteAccountSubmit()}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 disabled:opacity-50 rounded-xl cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Confirm permanent deletion'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setDeletePwd('');
                  setDeleteErr(null);
                }}
                className="px-3 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
