import type { User } from 'firebase/auth';
import {
  TIMETABLE_UPLOAD_LIMITS,
  type ExtractedTimetablePayload,
} from '../types/timetableUpload';

const EXTENSION_MIME_FALLBACK: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

export function resolveTimetableMimeType(file: File): string | null {
  const rawMime = file.type.toLowerCase().trim();
  if (rawMime === 'application/pdf' || rawMime === 'image/png' || rawMime === 'image/jpeg') {
    return rawMime;
  }
  const lowerName = file.name.toLowerCase();
  for (const [ext, mime] of Object.entries(EXTENSION_MIME_FALLBACK)) {
    if (lowerName.endsWith(ext)) {
      return mime;
    }
  }
  return null;
}

export function validateTimetableFile(file: File): string | null {
  const mime = resolveTimetableMimeType(file);
  if (!mime) {
    return 'Unsupported file format. Please select a PDF, JPG, JPEG, or PNG timetable.';
  }
  if (file.size === 0) {
    return 'The selected file is empty. Please choose a valid timetable file.';
  }
  if (file.size > TIMETABLE_UPLOAD_LIMITS.maxBytes) {
    return 'File is larger than 10 MB. Please compress or upload a smaller PDF or image.';
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64) {
        reject(new Error('Could not read the selected file.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function extractTimetableFromFile(
  file: File,
  user: User
): Promise<ExtractedTimetablePayload> {
  const validationError = validateTimetableFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const mimeType = resolveTimetableMimeType(file);
  if (!mimeType) {
    throw new Error('Unsupported file format.');
  }

  const dataBase64 = await fileToBase64(file);
  const idToken = await user.getIdToken();

  const response = await fetch('/api/extract-timetable', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      mimeType,
      dataBase64,
      fileName: file.name.slice(0, 120),
    }),
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Unexpected response from the server while scanning your timetable.');
  }

  if (!response.ok) {
    const errMsg =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : 'Could not extract timetable from this file. Please try again.';
    throw new Error(errMsg);
  }

  const data = payload as Partial<ExtractedTimetablePayload>;
  if (!Array.isArray(data.subjects) || data.subjects.length === 0) {
    throw new Error(
      'No subjects were found in this timetable. Please upload a clearer PDF, JPG, or PNG.'
    );
  }

  return {
    semesterName: typeof data.semesterName === 'string' ? data.semesterName : '',
    subjects: data.subjects,
    slots: Array.isArray(data.slots) ? data.slots : [],
  };
}
