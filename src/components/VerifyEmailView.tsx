import { MailCheck, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export function VerifyEmailView() {
  const {
    user,
    signingIn,
    authError,
    authNotice,
    resendVerificationEmail,
    refreshUserSession,
    signOut,
  } = useAuth();

  return (
    <div className="min-h-screen bg-[#0d1117] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-[#161b22] border border-[#2a313c] rounded-2xl p-7 space-y-5 text-center">
        <div className="w-12 h-12 rounded-2xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center mx-auto">
          <MailCheck className="w-6 h-6 text-teal-300" />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-xl font-bold text-[#f0f4f8]">
            Verify your email address
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            We sent a verification link to{' '}
            <span className="font-semibold text-[#f0f4f8]">{user?.email}</span>. Click that link to
            unlock your private attendance dashboard.
          </p>
        </div>

        {authError && (
          <p className="text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-xl px-3.5 py-2.5">
            {authError}
          </p>
        )}

        {authNotice && (
          <p className="text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3.5 py-2.5">
            {authNotice}
          </p>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void refreshUserSession()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {signingIn ? 'Checking...' : "I've verified — open dashboard"}
          </button>

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void resendVerificationEmail()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-slate-200 bg-[#0d1117] border border-[#303846] hover:border-teal-400/60 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Resend verification email
          </button>
        </div>

        <button
          type="button"
          onClick={() => void signOut()}
          className="text-xs font-medium text-slate-400 hover:text-white underline cursor-pointer"
        >
          Sign out and use another account
        </button>
      </div>
    </div>
  );
}
