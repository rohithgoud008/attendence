import type {
  AttendanceLog,
  AttendanceStatus,
  LatePolicy,
  OdPolicy,
  Subject,
} from '../types/attendance';

export interface AttendanceStats {
  attended: number;
  total: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  odCount: number;
  cancelledCount: number;
  presentHours: number;
  absentHours: number;
  cancelledHours: number;
  percentage: number | null; // null when total === 0
  targetPercent: number;
  status: 'safe' | 'borderline' | 'below' | 'empty';
  canMiss: number; // hours >= 0 when safe/borderline
  mustAttend: number; // hours > 0 when below target
}

/**
 * Converts a HH:MM start/end pair into academic attendance hours.
 * Rounded to the nearest 0.5 hr (min 0.5 hr) so a 3-period lab spanning a
 * 10-minute break (e.g. 09:00–12:10 = 190 min) cleanly counts as 3 hours.
 */
export function getDurationHours(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 1;
  const diffMin = eh * 60 + em - (sh * 60 + sm);
  if (diffMin <= 0) return 1;
  return Math.max(0.5, Math.round((diffMin / 60) * 2) / 2);
}

export function formatHours(val: number): string {
  const numStr = Number.isInteger(val) ? String(val) : val.toFixed(1);
  return `${numStr} ${val === 1 ? 'hr' : 'hrs'}`;
}

export function scoreLogEntry(
  status: AttendanceStatus,
  latePolicy: LatePolicy,
  odPolicy: OdPolicy,
  hours = 1
): { attended: number; conducted: number } {
  const weight = Number.isFinite(hours) && hours > 0 ? hours : 1;
  switch (status) {
    case 'present':
      return { attended: weight, conducted: weight };
    case 'absent':
      return { attended: 0, conducted: weight };
    case 'late':
      if (latePolicy === 'present') return { attended: weight, conducted: weight };
      if (latePolicy === 'half') return { attended: weight * 0.5, conducted: weight };
      return { attended: 0, conducted: weight };
    case 'od':
      if (odPolicy === 'present') return { attended: weight, conducted: weight };
      return { attended: 0, conducted: 0 };
    case 'cancelled':
      return { attended: 0, conducted: 0 };
  }
}

export function computeStats(
  logs: AttendanceLog[],
  targetPercent: number,
  latePolicy: LatePolicy,
  odPolicy: OdPolicy,
  priorAttended = 0,
  priorTotal = 0
): AttendanceStats {
  let attended = priorAttended;
  let total = priorTotal;
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let odCount = 0;
  let cancelledCount = 0;
  let presentHours = 0;
  let absentHours = 0;
  let cancelledHours = 0;

  for (const log of logs) {
    const hrs = getDurationHours(log.startTime, log.endTime);
    const score = scoreLogEntry(log.status, latePolicy, odPolicy, hrs);
    attended += score.attended;
    total += score.conducted;

    if (log.status === 'present') {
      presentCount += 1;
      presentHours += hrs;
    } else if (log.status === 'absent') {
      absentCount += 1;
      absentHours += hrs;
    } else if (log.status === 'late') {
      lateCount += 1;
      if (score.attended > 0) presentHours += score.attended;
      if (score.conducted - score.attended > 0) absentHours += score.conducted - score.attended;
    } else if (log.status === 'od') {
      odCount += 1;
      if (score.attended > 0) presentHours += hrs;
    } else if (log.status === 'cancelled') {
      cancelledCount += 1;
      cancelledHours += hrs;
    }
  }

  if (total === 0) {
    return {
      attended,
      total,
      presentCount,
      absentCount,
      lateCount,
      odCount,
      cancelledCount,
      presentHours,
      absentHours,
      cancelledHours,
      percentage: null,
      targetPercent,
      status: 'empty',
      canMiss: 0,
      mustAttend: 0,
    };
  }

  const ratio = attended / total;
  const percentage = Math.round(ratio * 1000) / 10;
  const targetRatio = targetPercent / 100;

  if (ratio >= targetRatio) {
    const canMiss = Math.max(0, Math.floor(attended / targetRatio - total));
    const status = percentage < targetPercent + 5 ? 'borderline' : 'safe';
    return {
      attended,
      total,
      presentCount,
      absentCount,
      lateCount,
      odCount,
      cancelledCount,
      presentHours,
      absentHours,
      cancelledHours,
      percentage,
      targetPercent,
      status,
      canMiss,
      mustAttend: 0,
    };
  }

  const mustAttend =
    targetRatio >= 1 ? 999 : Math.max(1, Math.ceil((targetRatio * total - attended) / (1 - targetRatio)));

  return {
    attended,
    total,
    presentCount,
    absentCount,
    lateCount,
    odCount,
    cancelledCount,
    presentHours,
    absentHours,
    cancelledHours,
    percentage,
    targetPercent,
    status: 'below',
    canMiss: 0,
    mustAttend,
  };
}

export function formatCount(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

export function formatPercent(val: number | null): string {
  if (val === null) return '—';
  return `${val.toFixed(1)}%`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function shiftDate(dateStr: string, deltaDays: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateString(d);
}

export function formatReadableDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}_${Date.now().toString(36)}_${rand}`);
}

export function exportAttendanceCsv(subjects: Subject[], logs: AttendanceLog[]): string {
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const escapeCsv = (value: string) => {
    const safe = value.replace(/"/g, '""');
    return `"${safe}"`;
  };
  const header = ['Date', 'Start Time', 'End Time', 'Hours', 'Subject Code', 'Subject Name', 'Type', 'Status', 'Extra Class', 'Note'];
  const rows = [...logs]
    .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : b.date.localeCompare(a.date)))
    .map((log) => {
      const subject = subjectMap.get(log.subjectId);
      const hrs = getDurationHours(log.startTime, log.endTime);
      return [
        log.date,
        log.startTime,
        log.endTime,
        formatCount(hrs),
        subject?.code ?? '',
        subject?.name ?? 'Removed Subject',
        subject?.type ?? '',
        log.status,
        log.isExtra ? 'Yes' : 'No',
        log.note,
      ]
        .map((c) => escapeCsv(String(c)))
        .join(',');
    });
  return [header.join(','), ...rows].join('\n');
}
