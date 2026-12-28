import type { SubjectType } from './attendance';

export interface ExtractedSubject {
  tempId: string;
  name: string;
  code: string;
  type: SubjectType;
  professor: string;
  room: string;
}

export interface ExtractedSlot {
  tempId: string;
  subjectTempId: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  periodLabel: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  room: string;
}

export interface ExtractedTimetablePayload {
  semesterName: string;
  subjects: ExtractedSubject[];
  slots: ExtractedSlot[];
}

export type TimetableImportMode = 'merge' | 'replace';

export const TIMETABLE_UPLOAD_LIMITS = {
  maxBytes: 10 * 1024 * 1024, // 10 MB
  acceptedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png'] as const,
  acceptedExtensions: ['.pdf', '.jpg', '.jpeg', '.png'] as const,
  acceptAttr: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
};
