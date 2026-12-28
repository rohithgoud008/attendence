import { useState, type FormEvent } from 'react';
import {
  BarChart3,
  CalendarCheck2,
  FileUp,
  MailCheck,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { BLUEPRINT_LIMITS } from '../types/attendance';

type AuthMode = 'login' | 'register' | 'reset';

export function SignInView() {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendResetEmail,
    signingIn,
    authError,
    authNotice,
    clearAuthMessages,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [branch, setBranch] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('2nd Year');
  const [section, setSection] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    clearAuthMessages();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (mode === 'login') {
      if (!email.trim() || !password) {
        setLocalError('Please enter your email and password.');
        return;
      }
      await signInWithEmail(email, password);
      return;
    }

    if (mode === 'reset') {
      if (!email.trim()) {
        setLocalError('Please enter your registered email address.');
        return;
      }
      await sendResetEmail(email);
      return;
    }

    // Registration validation
    if (!fullName.trim()) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }
    await registerWithEmail({
      fullName,
      email,
      password,
      collegeName,
      branch,
      yearOfStudy,
      section,
      rollNumber,
    });
  };

  const inputClass =
    'w-full px-3 py-2 text-sm text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-400/20 focus:border-teal-400 placeholder:text-slate-500';

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-[#0d1117] flex flex-col">
      <header className="h-16 border-b border-[#2a313c] bg-[#161b22] px-4 sm:px-6 flex items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight text-[#f0f4f8] whitespace-nowrap shrink-0">
          AttendLog
        </span>
        <button
          type="button"
          onClick={signInWithGoogle}
          disabled={signingIn}
          className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {signingIn ? 'Opening...' : 'Google Sign-In'}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Auth Form Card */}
          <div className="lg:col-span-7 bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 sm:p-8 flex flex-col gap-6">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-teal-400">
                Smart multi-student attendance tracker
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#f0f4f8]">
                {mode === 'login'
                  ? 'Sign in to your account'
                  : mode === 'register'
                    ? 'Create your student account'
                    : 'Reset your password'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                {mode === 'login'
                  ? 'Access your personal timetable, subjects, attendance calendar, and reports.'
                  : mode === 'register'
                    ? 'Each student gets an isolated account with their own subjects and uploaded timetable.'
                    : 'Enter your email address and we will send a password reset link.'}
              </p>
            </div>

            {mode !== 'reset' && (
              <div className="flex items-center gap-1 p-1 bg-[#0d1117] border border-[#2a313c] rounded-xl">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-teal-400 text-[#042f2e]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-teal-400 text-[#042f2e]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Register
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Full name *</span>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        maxLength={BLUEPRINT_LIMITS.displayNameMax}
                        placeholder="e.g. Rohith Goud"
                        className={inputClass}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Roll number</span>
                      <input
                        type="text"
                        value={rollNumber}
                        onChange={(e) => setRollNumber(e.target.value)}
                        maxLength={BLUEPRINT_LIMITS.rollNumberMax}
                        placeholder="e.g. 24XX1A6701"
                        className={inputClass}
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-300">College name</span>
                    <input
                      type="text"
                      value={collegeName}
                      onChange={(e) => setCollegeName(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.collegeNameMax}
                      placeholder="e.g. ABC Institute of Technology"
                      className={inputClass}
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Branch</span>
                      <input
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        maxLength={BLUEPRINT_LIMITS.branchMax}
                        placeholder="e.g. CSD / CSE"
                        className={inputClass}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Year of study</span>
                      <select
                        value={yearOfStudy}
                        onChange={(e) => setYearOfStudy(e.target.value)}
                        className={inputClass}
                      >
                        <option value="1st Year">1st Year</option>
                        <option value="2nd Year">2nd Year</option>
                        <option value="3rd Year">3rd Year</option>
                        <option value="4th Year">4th Year</option>
                        <option value="Postgraduate">Postgraduate</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Section</span>
                      <input
                        type="text"
                        value={section}
                        onChange={(e) => setSection(e.target.value)}
                        maxLength={BLUEPRINT_LIMITS.sectionMax}
                        placeholder="e.g. D"
                        className={inputClass}
                      />
                    </label>
                  </div>
                </>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-300">Email address *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.emailMax}
                  placeholder="student@college.edu"
                  className={inputClass}
                  autoComplete="email"
                />
              </label>

              {mode !== 'reset' && (
                <div className={mode === 'register' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-300">Password *</span>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'Min 6 characters' : 'Your password'}
                      className={inputClass}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    />
                  </label>

                  {mode === 'register' && (
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Confirm password *</span>
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className={inputClass}
                        autoComplete="new-password"
                      />
                    </label>
                  )}
                </div>
              )}

              {displayError && (
                <p
                  className="text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-xl px-3.5 py-2.5"
                  role="alert"
                >
                  {displayError}
                </p>
              )}

              {authNotice && (
                <p className="text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3.5 py-2.5">
                  {authNotice}
                </p>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="w-full py-2.5 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {signingIn
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign in'
                    : mode === 'register'
                      ? 'Create account & send verification'
                      : 'Send password reset link'}
              </button>

              <div className="flex items-center justify-between text-xs pt-0.5">
                {mode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="text-teal-300 hover:text-teal-200 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-teal-300 hover:text-teal-200 cursor-pointer"
                  >
                    Back to login
                  </button>
                )}
              </div>
            </form>

            {mode !== 'reset' && (
              <>
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="flex-1 h-px bg-[#2a313c]" />
                  <span>or continue with</span>
                  <span className="flex-1 h-px bg-[#2a313c]" />
                </div>

                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-[#f0f4f8] bg-[#0d1117] border border-[#303846] hover:border-teal-400/60 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  Continue with Google
                </button>
              </>
            )}

            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              Every student&apos;s subjects, timetable, and attendance stay strictly private.
            </p>
          </div>

          {/* Right Feature Highlights Card */}
          <div className="lg:col-span-5 bg-[#161b22] border border-[#2a313c] rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <h2 className="font-display text-sm font-bold text-[#f0f4f8]">
                Built for every college student
              </h2>
              <div className="divide-y divide-[#2a313c]">
                <div className="py-3.5 flex items-start gap-3">
                  <FileUp className="w-4 h-4 text-teal-400 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#f0f4f8]">
                      AI timetable upload (PDF / Image)
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Upload your own class timetable, review extracted subjects and periods, and
                      save to your private schedule.
                    </p>
                  </div>
                </div>
                <div className="py-3.5 flex items-start gap-3">
                  <CalendarCheck2 className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#f0f4f8]">
                      Ringed calendar &amp; 2027 holidays
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Track Present, Absent, Late, On Duty, Cancelled classes, and holidays in one
                      tap.
                    </p>
                  </div>
                </div>
                <div className="py-3.5 flex items-start gap-3">
                  <BarChart3 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#f0f4f8]">
                      Predictions, alerts &amp; PDF/CSV reports
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Know how many hours you must attend or can miss per subject and export
                      reports anytime.
                    </p>
                  </div>
                </div>
                <div className="py-3.5 flex items-start gap-3">
                  <MailCheck className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#f0f4f8]">
                      Verified multi-user isolation
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Security rules isolate every student&apos;s data by authenticated account ID.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#2a313c] flex items-center justify-between text-xs">
              <span className="text-slate-400">Default target threshold</span>
              <span className="font-mono font-bold text-teal-300 tabular-nums">75.0%</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
