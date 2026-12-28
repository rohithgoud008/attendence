import { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Plus,
  Settings,
  Shield,
  Upload,
} from 'lucide-react';
import { AdminView } from './components/AdminView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExtraClassModal } from './components/ExtraClassModal';
import { OverviewView } from './components/OverviewView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { SignInView } from './components/SignInView';
import { SlotModal } from './components/SlotModal';
import { SubjectModal } from './components/SubjectModal';
import { SubjectsView } from './components/SubjectsView';
import { TimetableView } from './components/TimetableView';
import { UploadTimetableModal } from './components/UploadTimetableModal';
import { VerifyEmailView } from './components/VerifyEmailView';
import { AuthProvider, useAuth } from './hooks/useAuth';
import {
  useAttendanceData,
  type SlotInput,
  type SubjectInput,
} from './hooks/useAttendanceData';
import { toLocalDateString } from './lib/attendanceMath';
import type { AppTheme, Subject, TimetableSlot } from './types/attendance';

type MainTab = 'overview' | 'subjects' | 'timetable' | 'reports' | 'settings' | 'admin';

const THEME_KEY = 'attendlog_theme';

function AttendanceWorkspace() {
  const { user, authReady, signOut, changeUserPassword, deleteCurrentAccount } = useAuth();
  const data = useAttendanceData(user, authReady);

  const [activeTab, setActiveTab] = useState<MainTab>('overview');
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateString());
  const [theme, setTheme] = useState<AppTheme>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [slotDefaultDay, setSlotDefaultDay] = useState(1);

  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);

  // Sync persisted theme from Firestore profile
  useEffect(() => {
    if (data.profile?.theme) {
      setTheme(data.profile.theme);
    }
  }, [data.profile?.theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') root.classList.add('theme-light');
    else root.classList.remove('theme-light');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const targetPercent = data.profile?.targetPercent ?? data.appConfig?.defaultTargetPercent ?? 75;
  const latePolicy = data.profile?.latePolicy ?? 'present';
  const odPolicy = data.profile?.odPolicy ?? 'present';
  const workingDays = data.profile?.workingDays ?? [1, 2, 3, 4, 5, 6];
  const uploadsEnabled = data.appConfig?.uploadsEnabled !== false;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0d1117] flex items-center justify-center p-6">
        <p className="text-sm text-slate-400">Loading Attendance...</p>
      </div>
    );
  }

  if (!user) {
    return <SignInView />;
  }

  if (!user.emailVerified) {
    return <VerifyEmailView />;
  }

  if (data.profile?.accountDisabled) {
    return (
      <div className="min-h-screen bg-[#0d1117] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#161b22] border border-red-500/40 rounded-2xl p-7 text-center space-y-4">
          <h1 className="font-display text-lg font-bold text-red-300">Account disabled</h1>
          <p className="text-sm text-slate-400">
            Your account has been disabled by an administrator. Please contact your college
            coordinator for help.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="px-4 py-2 text-sm font-semibold text-slate-200 bg-[#0d1117] border border-[#303846] rounded-xl cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const displayName = data.profile?.displayName || user.displayName || 'Student';
  const avatarUrl = data.profile?.photoURL || user.photoURL || '';
  const initials =
    displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'S';

  const navItems: { id: MainTab; label: string; short: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', short: 'Home', icon: LayoutDashboard },
    { id: 'subjects', label: 'Subject-wise', short: 'Subjects', icon: BookOpen },
    { id: 'timetable', label: 'Timetable', short: 'Schedule', icon: CalendarDays },
    { id: 'reports', label: 'Reports', short: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', short: 'Settings', icon: Settings },
    ...(data.isAdmin ? [{ id: 'admin' as const, label: 'Admin', short: 'Admin', icon: Shield }] : []),
  ];

  const handleOpenAddSubject = () => {
    setEditingSubject(null);
    setSubjectModalOpen(true);
  };

  const handleOpenEditSubject = (subject: Subject) => {
    setEditingSubject(subject);
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (input: SubjectInput, subjectId?: string) => {
    if (subjectId) {
      await data.updateSubject(subjectId, input);
    } else {
      await data.createSubject(input);
    }
  };

  const handleOpenAddSlot = (dayOfWeek: number) => {
    setEditingSlot(null);
    setSlotDefaultDay(dayOfWeek);
    setSlotModalOpen(true);
  };

  const handleOpenEditSlot = (slot: TimetableSlot) => {
    setEditingSlot(slot);
    setSlotDefaultDay(slot.dayOfWeek);
    setSlotModalOpen(true);
  };

  const handleSaveSlot = async (input: SlotInput, slotId?: string) => {
    if (slotId) {
      await data.updateSlot(slotId, input);
    } else {
      await data.createSlot(input);
    }
  };

  const handleOpenUpload = () => {
    if (!uploadsEnabled && !data.isAdmin) {
      return;
    }
    setUploadModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#0d1117] flex">
      {/* Desktop Sidebar Navigation */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-[#161b22] border-r border-[#2a313c] sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-[#2a313c] flex items-center">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-display text-lg font-bold tracking-tight text-[#f0f4f8] cursor-pointer"
          >
            AttendLog
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Sidebar navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-400 text-[#042f2e] font-semibold'
                    : 'text-slate-400 hover:text-[#f0f4f8] hover:bg-[#1c222b]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#2a313c] space-y-2">
          <button
            type="button"
            onClick={handleOpenUpload}
            disabled={!uploadsEnabled && !data.isAdmin}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-teal-200 bg-[#0d1117] border border-teal-500/40 hover:border-teal-400 disabled:opacity-40 rounded-xl cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload timetable
          </button>

          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div className="w-8 h-8 rounded-full bg-teal-500/20 border border-teal-400/40 flex items-center justify-center text-xs font-bold text-teal-200 shrink-0 overflow-hidden">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#f0f4f8] truncate">{displayName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {data.profile?.rollNumber || data.profile?.branch || user.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-[#1c222b] rounded-lg cursor-pointer"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Mobile + Action Shortcuts on Desktop) */}
        <header className="sticky top-0 z-30 bg-[#161b22] border-b border-[#2a313c] h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="lg:hidden font-display text-lg font-bold tracking-tight text-[#f0f4f8] whitespace-nowrap cursor-pointer"
            >
              AttendLog
            </button>
            <h1 className="hidden lg:block font-display text-base font-bold text-[#f0f4f8] truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenUpload}
              disabled={!uploadsEnabled && !data.isAdmin}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-300 bg-[#1c222b] border border-teal-500/40 hover:border-teal-400 disabled:opacity-40 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload timetable
            </button>

            <button
              type="button"
              onClick={handleOpenAddSubject}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add subject</span>
            </button>

            <div
              className="lg:hidden w-8 h-8 rounded-full bg-teal-500/20 border border-teal-400/40 flex items-center justify-center text-xs font-bold text-teal-200 shrink-0 overflow-hidden"
              title={displayName}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              className="lg:hidden p-2 text-slate-400 hover:text-white hover:bg-[#1c222b] rounded-lg transition-colors cursor-pointer"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-5 pb-24 lg:pb-8 space-y-5">
          {/* Optional Global Admin Announcement */}
          {data.appConfig?.announcement && (
            <div className="bg-violet-500/10 border border-violet-500/30 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-violet-200">
              <Megaphone className="w-4 h-4 text-violet-300 shrink-0" />
              <p>{data.appConfig.announcement}</p>
            </div>
          )}

          {/* Preserved Segmented Switcher for Overview / Subject-wise */}
          {(activeTab === 'overview' || activeTab === 'subjects') && (
            <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`flex-1 py-2.5 px-4 text-sm font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'overview'
                    ? 'bg-teal-400 text-[#042f2e]'
                    : 'text-slate-300 hover:bg-[#1c222b]'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('subjects')}
                className={`flex-1 py-2.5 px-4 text-sm font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'subjects'
                    ? 'bg-teal-400 text-[#042f2e]'
                    : 'text-slate-300 hover:bg-[#1c222b]'
                }`}
              >
                Subject-wise
              </button>
            </div>
          )}

          {uploadSuccessMsg && (
            <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-sm text-emerald-200">{uploadSuccessMsg}</p>
              <button
                type="button"
                onClick={() => setUploadSuccessMsg(null)}
                className="text-xs font-medium text-emerald-300 underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {data.error && (
            <div className="bg-red-500/15 border border-red-500/40 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-sm text-red-200">{data.error}</p>
              <button
                type="button"
                onClick={data.clearError}
                className="text-xs font-medium text-red-300 underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {data.loading ? (
            <div className="space-y-4">
              <div className="h-28 bg-[#161b22] border border-[#2a313c] rounded-2xl animate-pulse" />
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 h-80 bg-[#161b22] border border-[#2a313c] rounded-2xl animate-pulse" />
                <div className="lg:col-span-7 h-80 bg-[#161b22] border border-[#2a313c] rounded-2xl animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  subjects={data.subjects}
                  slots={data.slots}
                  logs={data.logs}
                  holidays={data.holidays}
                  defaultTargetPercent={targetPercent}
                  latePolicy={latePolicy}
                  odPolicy={odPolicy}
                  semesterName={data.profile?.semesterName ?? ''}
                  studentName={displayName}
                  onMarkSlot={data.markSlotAttendance}
                  onUpdateLog={data.updateLogEntry}
                  onClearLog={data.clearLogEntry}
                  onMarkAll={data.markAllForDate}
                  onSetHoliday={data.setHolidayForDate}
                  onRemoveHoliday={data.removeHoliday}
                  onImportCsdd={data.importCsddTimetable}
                  onOpenUploadTimetable={handleOpenUpload}
                  onOpenExtraModal={() => setExtraModalOpen(true)}
                  onOpenAddSubject={handleOpenAddSubject}
                  onOpenTimetable={() => setActiveTab('timetable')}
                />
              )}

              {activeTab === 'subjects' && (
                <SubjectsView
                  subjects={data.subjects}
                  logs={data.logs}
                  latePolicy={latePolicy}
                  odPolicy={odPolicy}
                  onAddSubject={handleOpenAddSubject}
                  onOpenUploadTimetable={handleOpenUpload}
                  onEditSubject={handleOpenEditSubject}
                  onToggleArchive={async (s) => {
                    await data.updateSubject(s.id, { archived: !s.archived });
                  }}
                  onDeleteSubject={data.deleteSubject}
                />
              )}

              {activeTab === 'timetable' && (
                <TimetableView
                  subjects={data.subjects}
                  slots={data.slots}
                  workingDays={workingDays}
                  semesterName={data.profile?.semesterName ?? ''}
                  onAddSlot={handleOpenAddSlot}
                  onEditSlot={handleOpenEditSlot}
                  onCopyDay={data.copyDaySlots}
                  onImportCsdd={data.importCsddTimetable}
                  onOpenUploadTimetable={handleOpenUpload}
                  onAddSubject={handleOpenAddSubject}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView
                  profile={data.profile}
                  subjects={data.subjects}
                  logs={data.logs}
                  defaultTargetPercent={targetPercent}
                  latePolicy={latePolicy}
                  odPolicy={odPolicy}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  user={user}
                  profile={data.profile}
                  subjects={data.subjects}
                  logs={data.logs}
                  holidays={data.holidays}
                  theme={theme}
                  onChangeTheme={setTheme}
                  onSaveSettings={data.updateProfileSettings}
                  onAddHoliday={data.setHolidayForDate}
                  onRemoveHoliday={data.removeHoliday}
                  onChangePassword={changeUserPassword}
                  onDeleteAccount={async (pwd) => {
                    await data.deleteAccountData();
                    await deleteCurrentAccount(pwd);
                  }}
                />
              )}

              {activeTab === 'admin' && data.isAdmin && (
                <AdminView currentUserId={user.uid} appConfig={data.appConfig} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#161b22] border-t border-[#2a313c] flex items-center justify-around h-16 px-1"
        aria-label="Mobile navigation"
      >
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer ${
                active ? 'text-teal-300' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.short}</span>
            </button>
          );
        })}
        {data.isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer ${
              activeTab === 'admin' ? 'text-teal-300' : 'text-slate-400'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Admin</span>
          </button>
        )}
      </nav>

      <SubjectModal
        open={subjectModalOpen}
        initialSubject={editingSubject}
        defaultTargetPercent={targetPercent}
        onClose={() => setSubjectModalOpen(false)}
        onSave={handleSaveSubject}
      />

      <SlotModal
        open={slotModalOpen}
        initialSlot={editingSlot}
        defaultDayOfWeek={slotDefaultDay}
        subjects={data.subjects}
        onClose={() => setSlotModalOpen(false)}
        onSave={handleSaveSlot}
        onDelete={data.deleteSlot}
      />

      <ExtraClassModal
        open={extraModalOpen}
        defaultDate={selectedDate}
        subjects={data.subjects}
        onClose={() => setExtraModalOpen(false)}
        onSave={data.addExtraClassLog}
      />

      <UploadTimetableModal
        open={uploadModalOpen}
        user={user}
        hasExistingSchedule={
          data.subjects.some((s) => !s.archived) || data.slots.length > 0
        }
        onClose={() => setUploadModalOpen(false)}
        onConfirm={async (payload, mode) => {
          await data.saveExtractedTimetable(payload, mode);
          setUploadSuccessMsg(
            `Saved ${payload.subjects.length} ${payload.subjects.length === 1 ? 'subject' : 'subjects'} and ${payload.slots.length} weekly ${payload.slots.length === 1 ? 'period' : 'periods'} to your personal timetable.`
          );
          setActiveTab('overview');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AttendanceWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
