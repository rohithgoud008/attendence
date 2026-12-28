import { useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  computeStats,
  exportAttendanceCsv,
  formatCount,
  formatHours,
  formatPercent,
  getDurationHours,
  scoreLogEntry,
  shiftDate,
  toLocalDateString,
} from '../lib/attendanceMath';
import type {
  AttendanceLog,
  LatePolicy,
  OdPolicy,
  Subject,
  UserProfile,
} from '../types/attendance';

interface ReportsViewProps {
  profile: UserProfile | null;
  subjects: Subject[];
  logs: AttendanceLog[];
  defaultTargetPercent: number;
  latePolicy: LatePolicy;
  odPolicy: OdPolicy;
}

function getBandColor(pct: number | null): string {
  if (pct === null) return '#64748b';
  if (pct >= 85) return '#34d399';
  if (pct >= 75) return '#fbbf24';
  return '#f87171';
}

export function ReportsView({
  profile,
  subjects,
  logs,
  defaultTargetPercent,
  latePolicy,
  odPolicy,
}: ReportsViewProps) {
  const [includeArchived, setIncludeArchived] = useState(false);

  const visibleSubjects = useMemo(
    () => (includeArchived ? subjects : subjects.filter((s) => !s.archived)),
    [subjects, includeArchived]
  );

  const subjectRows = useMemo(() => {
    return visibleSubjects.map((sub) => {
      const subLogs = logs.filter((l) => l.subjectId === sub.id);
      const stats = computeStats(
        subLogs,
        sub.targetPercent,
        latePolicy,
        odPolicy,
        sub.priorAttended,
        sub.priorTotal
      );
      return { subject: sub, stats };
    });
  }, [visibleSubjects, logs, latePolicy, odPolicy]);

  const overallStats = useMemo(() => {
    const ids = new Set(visibleSubjects.map((s) => s.id));
    const scopedLogs = logs.filter((l) => ids.has(l.subjectId));
    const priorAtt = visibleSubjects.reduce((acc, s) => acc + s.priorAttended, 0);
    const priorTot = visibleSubjects.reduce((acc, s) => acc + s.priorTotal, 0);
    return computeStats(scopedLogs, defaultTargetPercent, latePolicy, odPolicy, priorAtt, priorTot);
  }, [visibleSubjects, logs, defaultTargetPercent, latePolicy, odPolicy]);

  const subjectChartData = useMemo(
    () =>
      subjectRows.map(({ subject, stats }) => ({
        name: subject.code || subject.name.slice(0, 12),
        fullName: subject.name,
        percentage: stats.percentage ?? 0,
        hasData: stats.percentage !== null,
        color: getBandColor(stats.percentage),
      })),
    [subjectRows]
  );

  const monthlyData = useMemo(() => {
    const map = new Map<
      string,
      { month: string; label: string; present: number; absent: number; total: number }
    >();
    for (const log of logs) {
      const key = log.date.slice(0, 7);
      const current = map.get(key) ?? {
        month: key,
        label: new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        }),
        present: 0,
        absent: 0,
        total: 0,
      };
      const hrs = getDurationHours(log.startTime, log.endTime);
      const score = scoreLogEntry(log.status, latePolicy, odPolicy, hrs);
      current.present += score.attended;
      current.absent += score.conducted - score.attended;
      current.total += score.conducted;
      map.set(key, current);
    }
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((item) => ({
        ...item,
        percentage: item.total > 0 ? Math.round((item.present / item.total) * 1000) / 10 : 0,
      }));
  }, [logs, latePolicy, odPolicy]);

  const weeklyTrend = useMemo(() => {
    const today = toLocalDateString();
    const buckets: { label: string; attended: number; conducted: number; percentage: number | null }[] = [];
    for (let w = 5; w >= 0; w -= 1) {
      const end = shiftDate(today, -w * 7);
      const start = shiftDate(end, -6);
      let att = 0;
      let cond = 0;
      for (const log of logs) {
        if (log.date >= start && log.date <= end) {
          const hrs = getDurationHours(log.startTime, log.endTime);
          const s = scoreLogEntry(log.status, latePolicy, odPolicy, hrs);
          att += s.attended;
          cond += s.conducted;
        }
      }
      buckets.push({
        label: `${start.slice(5)}`,
        attended: att,
        conducted: cond,
        percentage: cond > 0 ? Math.round((att / cond) * 1000) / 10 : null,
      });
    }
    return buckets.filter((b) => b.conducted > 0);
  }, [logs, latePolicy, odPolicy]);

  const handleDownloadCsv = () => {
    const csv = exportAttendanceCsv(subjects, logs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_report_${toLocalDateString()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = () => {
    const docPdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const studentName = profile?.displayName || 'Student';
    const metaParts = [
      profile?.rollNumber ? `Roll: ${profile.rollNumber}` : null,
      profile?.branch ? `Branch: ${profile.branch}` : null,
      profile?.section ? `Section: ${profile.section}` : null,
      profile?.collegeName || null,
    ].filter(Boolean);

    docPdf.setFontSize(18);
    docPdf.setTextColor(15, 23, 42);
    docPdf.text('Attendance Report', 40, 48);

    docPdf.setFontSize(10);
    docPdf.setTextColor(71, 85, 105);
    docPdf.text(`Student: ${studentName}`, 40, 68);
    if (metaParts.length > 0) {
      docPdf.text(metaParts.join('  |  '), 40, 82);
    }
    docPdf.text(`Generated: ${toLocalDateString()}  |  Target: ${defaultTargetPercent}%`, 40, 96);

    autoTable(docPdf, {
      startY: 112,
      head: [['Overall %', 'Attended (hrs)', 'Conducted (hrs)', 'Present / OD (hrs)', 'Absent (hrs)', 'Cancelled (hrs)']],
      body: [
        [
          formatPercent(overallStats.percentage),
          formatCount(overallStats.attended),
          formatCount(overallStats.total),
          formatCount(overallStats.presentHours),
          formatCount(overallStats.absentHours),
          formatCount(overallStats.cancelledHours),
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110] },
      styles: { fontSize: 9 },
    });

    const afterSummaryY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180;

    autoTable(docPdf, {
      startY: afterSummaryY + 20,
      head: [['Subject', 'Code', 'Attended hrs', 'Total hrs', '%', 'Target', 'Status / Advice']],
      body: subjectRows.map(({ subject, stats }) => [
        subject.name,
        subject.code || '-',
        formatCount(stats.attended),
        formatCount(stats.total),
        formatPercent(stats.percentage),
        `${subject.targetPercent}%`,
        stats.status === 'empty'
          ? 'No hours logged'
          : stats.status === 'below'
            ? `Attend next ${formatHours(stats.mustAttend)}`
            : `Can miss ${formatHours(stats.canMiss)}`,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 8.5 },
    });

    if (monthlyData.length > 0) {
      const afterSubsY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300;
      autoTable(docPdf, {
        startY: afterSubsY + 20,
        head: [['Month', 'Present hrs', 'Absent hrs', 'Conducted hrs', 'Attendance %']],
        body: monthlyData.map((m) => [
          m.label,
          formatCount(m.present),
          formatCount(m.absent),
          formatCount(m.total),
          `${m.percentage.toFixed(1)}%`,
        ]),
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85] },
        styles: { fontSize: 8.5 },
      });
    }

    docPdf.save(`attendance_report_${toLocalDateString()}.pdf`);
  };

  return (
    <div className="space-y-5">
      {/* Header & Export Actions */}
      <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-[#f0f4f8]">
            Reports &amp; Analytics
          </h2>
          <p className="text-xs text-slate-400">
            Live hour-weighted attendance breakdown calculated strictly from your recorded schedule.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeArchived((v) => !v)}
            className="px-3 py-2 text-xs font-medium text-slate-300 bg-[#0d1117] border border-[#303846] hover:border-slate-500 rounded-xl cursor-pointer whitespace-nowrap"
          >
            {includeArchived ? 'Hide archived' : 'Include archived'}
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={logs.length === 0 && visibleSubjects.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-200 bg-[#0d1117] border border-teal-500/40 hover:border-teal-400 disabled:opacity-45 rounded-xl cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={visibleSubjects.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#042f2e] bg-teal-400 hover:bg-teal-300 disabled:opacity-45 rounded-xl cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      {/* Overall Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Overall</p>
          <p
            className={`font-mono text-2xl font-bold tabular-nums ${
              overallStats.percentage === null
                ? 'text-[#f0f4f8]'
                : overallStats.percentage >= 85
                  ? 'text-emerald-400'
                  : overallStats.percentage >= 75
                    ? 'text-amber-300'
                    : 'text-red-400'
            }`}
          >
            {formatPercent(overallStats.percentage)}
          </p>
        </div>
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Conducted (hrs)</p>
          <p className="font-mono text-2xl font-bold text-[#f0f4f8] tabular-nums">
            {formatCount(overallStats.total)}
          </p>
        </div>
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Present / OD (hrs)</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {formatCount(overallStats.presentHours)}
          </p>
        </div>
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Absent / Cancelled (hrs)</p>
          <p className="font-mono text-2xl font-bold tabular-nums">
            <span className="text-red-400">{formatCount(overallStats.absentHours)}</span>
            <span className="text-slate-600 mx-1">/</span>
            <span className="text-slate-400 text-lg">{formatCount(overallStats.cancelledHours)}</span>
          </p>
        </div>
      </div>

      {visibleSubjects.length === 0 ? (
        <div className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-10 text-center space-y-2">
          <Download className="w-6 h-6 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-[#f0f4f8]">No attendance data yet</p>
          <p className="text-xs text-slate-400">
            Upload your timetable or add subjects and mark classes to generate charts and reports.
          </p>
        </div>
      ) : (
        <>
          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#f0f4f8]">
                  Subject-wise percentage
                </h3>
                <span className="text-[11px] text-slate-400">Green ≥85% · Yellow ≥75%</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjectChartData} margin={{ top: 10, right: 12, left: -16, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2a313c" />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#161b22',
                        borderColor: '#303846',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${Number(val).toFixed(1)}%`, 'Attendance']}
                    />
                    <ReferenceLine y={75} stroke="#fbbf24" strokeDasharray="4 4" />
                    <ReferenceLine y={85} stroke="#34d399" strokeDasharray="4 4" />
                    <Bar dataKey="percentage" radius={[6, 6, 0, 0]}>
                      {subjectChartData.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#f0f4f8]">
                {monthlyData.length > 0 ? 'Monthly Present vs Absent' : 'Weekly trend'}
              </h3>
              {monthlyData.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  Mark daily attendance classes to populate monthly trends.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyData} margin={{ top: 10, right: 12, left: -16, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#2a313c" />
                      <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#161b22',
                          borderColor: '#303846',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="present" name="Present" fill="#34d399" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="absent" name="Absent" fill="#f87171" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {weeklyTrend.length > 1 && (
            <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#f0f4f8]">
                Weekly attendance trend
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weeklyTrend} margin={{ top: 10, right: 16, left: -16, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2a313c" />
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#161b22',
                        borderColor: '#303846',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${Number(val).toFixed(1)}%`, 'Weekly %']}
                    />
                    <ReferenceLine y={defaultTargetPercent} stroke="#2dd4bf" strokeDasharray="4 4" />
                    <Line
                      type="monotone"
                      dataKey="percentage"
                      stroke="#2dd4bf"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#2dd4bf' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Subject-wise Report Table */}
          <section className="bg-[#161b22] border border-[#2a313c] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#2a313c]">
              <h3 className="font-display text-sm font-bold text-[#f0f4f8]">
                Subject-wise report
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#2a313c] bg-[#1c222b]">
                    <th className="py-2.5 px-5 text-xs font-semibold text-slate-400">Subject</th>
                    <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Code</th>
                    <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Attended hrs</th>
                    <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Conducted hrs</th>
                    <th className="py-2.5 px-4 text-xs font-semibold text-slate-400">Attendance</th>
                    <th className="py-2.5 px-5 text-xs font-semibold text-slate-400">Guidance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2a313c]">
                  {subjectRows.map(({ subject, stats }) => {
                    const tone =
                      stats.percentage === null
                        ? 'text-slate-400'
                        : stats.percentage >= 85
                          ? 'text-emerald-400'
                          : stats.percentage >= 75
                            ? 'text-amber-300'
                            : 'text-red-400';
                    return (
                      <tr key={subject.id} className="hover:bg-[#1c222b]/50">
                        <td className="py-3 px-5 text-xs sm:text-sm font-medium text-[#f0f4f8]">
                          {subject.name}
                          {subject.archived && (
                            <span className="ml-2 text-[10px] text-slate-500">(Archived)</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                          {subject.code || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#f0f4f8] tabular-nums">
                          {formatCount(stats.attended)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#f0f4f8] tabular-nums">
                          {formatCount(stats.total)}
                        </td>
                        <td className={`py-3 px-4 font-mono text-xs font-bold tabular-nums ${tone}`}>
                          {formatPercent(stats.percentage)}
                        </td>
                        <td className="py-3 px-5 text-xs text-slate-400 whitespace-nowrap">
                          {stats.status === 'empty'
                            ? 'No hours logged'
                            : stats.status === 'below'
                              ? `Attend next ${formatHours(stats.mustAttend)} to hit ${subject.targetPercent}%`
                              : `Can miss ${formatHours(stats.canMiss)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
