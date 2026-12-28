import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { RefreshCw, Shield, Users } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  BLUEPRINT_LIMITS,
  type AppConfig,
  type UserProfile,
} from '../types/attendance';

interface AdminViewProps {
  currentUserId: string;
  appConfig: AppConfig | null;
}

interface DirectoryUser extends UserProfile {
  id: string;
}

export function AdminView({ currentUserId, appConfig }: AdminViewProps) {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [defaultTargetPercent, setDefaultTargetPercent] = useState(
    appConfig?.defaultTargetPercent ?? 75
  );
  const [uploadsEnabled, setUploadsEnabled] = useState(appConfig?.uploadsEnabled ?? true);
  const [announcement, setAnnouncement] = useState(appConfig?.announcement ?? '');
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    if (!appConfig) return;
    setDefaultTargetPercent(appConfig.defaultTargetPercent);
    setUploadsEnabled(appConfig.uploadsEnabled);
    setAnnouncement(appConfig.announcement);
  }, [appConfig]);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(200)));
      const list: DirectoryUser[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as UserProfile),
      }));
      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      setUsers(list);
    } catch {
      setErrorMsg('Unable to load user directory. Make sure you have administrator permissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const handleToggleDisable = async (target: DirectoryUser) => {
    if (target.id === currentUserId) return;
    setErrorMsg(null);
    try {
      const nextDisabled = !target.accountDisabled;
      await updateDoc(doc(db, 'users', target.id), {
        accountDisabled: nextDisabled,
        updatedAt: serverTimestamp(),
      });
      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, accountDisabled: nextDisabled } : u))
      );
    } catch {
      setErrorMsg('Could not update account status.');
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const targetVal = Math.max(
        BLUEPRINT_LIMITS.targetMin,
        Math.min(BLUEPRINT_LIMITS.targetMax, Math.round(defaultTargetPercent))
      );
      await setDoc(doc(db, 'appConfig', 'global'), {
        defaultTargetPercent: targetVal,
        uploadsEnabled,
        announcement: announcement.trim().slice(0, BLUEPRINT_LIMITS.announcementMax),
        updatedAt: serverTimestamp(),
      });
      setSavedMsg('Application settings saved.');
    } catch {
      setErrorMsg('Unable to save global settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const disabledCount = users.filter((u) => u.accountDisabled).length;
  const activeCount = users.length - disabledCount;

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-teal-300 text-xs font-semibold">
            <Shield className="w-4 h-4" />
            Administrator console
          </div>
          <h2 className="font-display text-lg font-bold text-[#f0f4f8]">
            Accounts &amp; app settings
          </h2>
          <p className="text-xs text-slate-400">
            For student privacy, administrators only see account directory metadata and aggregate
            counts — never private attendance logs or uploaded timetables.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDirectory()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0d1117] border border-[#303846] hover:border-teal-400/60 rounded-xl cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="bg-red-500/15 border border-red-500/40 rounded-xl px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Aggregate Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Registered students</p>
          <p className="font-mono text-2xl font-bold text-[#f0f4f8] tabular-nums">{users.length}</p>
        </div>
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Active accounts</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">{activeCount}</p>
        </div>
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Disabled accounts</p>
          <p className="font-mono text-2xl font-bold text-red-400 tabular-nums">{disabledCount}</p>
        </div>
      </div>

      {/* App-Wide Settings */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 space-y-4"
      >
        <h3 className="font-display text-sm font-bold text-[#f0f4f8]">
          Application-wide settings
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Default target %</span>
            <input
              type="number"
              min={BLUEPRINT_LIMITS.targetMin}
              max={BLUEPRINT_LIMITS.targetMax}
              value={defaultTargetPercent}
              onChange={(e) => setDefaultTargetPercent(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-xl focus:outline-none focus:border-teal-400"
            />
          </label>

          <label className="flex items-center gap-3 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={uploadsEnabled}
              onChange={(e) => setUploadsEnabled(e.target.checked)}
              className="w-4 h-4 accent-teal-400"
            />
            <span className="text-xs sm:text-sm text-slate-200">
              Allow AI timetable uploads for students
            </span>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-300">
            Optional announcement banner (visible to all signed-in students)
          </span>
          <input
            type="text"
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.announcementMax}
            placeholder="e.g. Semester exams begin on May 10. Verify your attendance reports."
            className="w-full px-3 py-2 text-sm text-[#f0f4f8] bg-[#0d1117] border border-[#303846] rounded-xl focus:outline-none focus:border-teal-400"
          />
        </label>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-emerald-400">{savedMsg}</span>
          <button
            type="submit"
            disabled={savingConfig}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-50 rounded-xl cursor-pointer"
          >
            {savingConfig ? 'Saving...' : 'Save global settings'}
          </button>
        </div>
      </form>

      {/* Registered Student Directory */}
      <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2a313c] flex items-center gap-2">
          <Users className="w-4 h-4 text-teal-400" />
          <h3 className="font-display text-sm font-bold text-[#f0f4f8]">
            Registered accounts ({users.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading directory...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#2a313c] bg-[#1c222b]">
                  <th className="py-2.5 px-5 text-xs font-semibold text-slate-400">Student</th>
                  <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Email</th>
                  <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Branch / Sec</th>
                  <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Status</th>
                  <th className="py-2.5 px-5 text-xs font-semibold text-slate-400">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a313c]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#1c222b]/50">
                    <td className="py-3 px-5 text-xs sm:text-sm font-medium text-[#f0f4f8]">
                      {u.displayName}
                      {u.rollNumber && (
                        <span className="block text-[11px] font-mono text-slate-500">
                          {u.rollNumber}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400">{u.email}</td>
                    <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                      {[u.branch, u.section].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`font-semibold ${
                          u.accountDisabled ? 'text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        {u.accountDisabled ? 'Disabled' : 'Active'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-xs">
                      {u.id === currentUserId ? (
                        <span className="text-slate-500">You</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleDisable(u)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer ${
                            u.accountDisabled
                              ? 'text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/15'
                              : 'text-red-300 border-red-500/40 hover:bg-red-500/15'
                          }`}
                        >
                          {u.accountDisabled ? 'Enable' : 'Disable'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
