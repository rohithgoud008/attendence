import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB decoded
const MAX_JSON_BODY = '16mb';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

const ALLOWED_SUBJECT_TYPES = new Set(['lecture', 'lab', 'tutorial']);

const LIMITS = {
  semesterNameMax: 80,
  subjectNameMax: 80,
  subjectCodeMax: 24,
  professorMax: 80,
  roomMax: 40,
  labelMax: 40,
  maxSubjects: 40,
  maxSlots: 80,
};

const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

// Load public Firebase config so we can verify Firebase ID tokens against this project
interface FirebaseClientConfig {
  projectId: string;
}

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseProjectId = '';
try {
  const raw = fs.readFileSync(firebaseConfigPath, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<FirebaseClientConfig>;
  if (typeof parsed.projectId === 'string' && parsed.projectId.length > 0) {
    firebaseProjectId = parsed.projectId;
  }
} catch {
  console.warn('Could not read firebase-applet-config.json; token audience check unavailable.');
}

// Cache Google's public x509 certs for verifying Firebase Auth ID tokens
let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase token signing certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedCerts = { certs, expiresAt: now + ttlMs };
  return certs;
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

interface VerifiedFirebaseUser {
  uid: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(authHeader: string | undefined): Promise<VerifiedFirebaseUser> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing authorization token.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authorization token format.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported authorization token algorithm.');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Authorization token key is unrecognized.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = base64UrlDecode(signatureB64);
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Authorization token signature verification failed.');
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email_verified?: boolean;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Authorization token has expired.');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Authorization token issued-at time is invalid.');
  }
  if (firebaseProjectId) {
    if (payload.aud !== firebaseProjectId) {
      throw new Error('Authorization token audience mismatch.');
    }
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
      throw new Error('Authorization token issuer mismatch.');
    }
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Authorization token subject is missing.');
  }

  return {
    uid: payload.sub,
    emailVerified: payload.email_verified === true,
  };
}

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'application/pdf') {
    return (
      buf.length >= 5 &&
      buf[0] === 0x25 && // %
      buf[1] === 0x50 && // P
      buf[2] === 0x44 && // D
      buf[3] === 0x46 && // F
      buf[4] === 0x2d // -
    );
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  return false;
}

function clampString(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeTime(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (TIME_PATTERN.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function isValidTimePair(start: string, end: string): boolean {
  return TIME_PATTERN.test(start) && TIME_PATTERN.test(end) && start < end;
}

function buildGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const TIMETABLE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    isTimetable: {
      type: 'boolean',
      description: 'True if the document/image is a readable class or college timetable, otherwise false.',
    },
    errorMessage: {
      type: 'string',
      description: 'Short user-friendly explanation if isTimetable is false; empty string if true.',
    },
    semesterName: {
      type: 'string',
      description:
        'Optional section, semester, class, or room header found on the timetable (e.g. "CSE-A · Sem 4 · Room B-204"). Empty if none.',
    },
    subjects: {
      type: 'array',
      description: 'Unique list of all academic subjects, labs, and recurring classes found in the timetable.',
      items: {
        type: 'object',
        properties: {
          tempId: {
            type: 'string',
            description: 'Short unique ASCII identifier for linking slots (e.g. "s1", "s2").',
          },
          name: {
            type: 'string',
            description: 'Full subject name (expand abbreviations using any legend/table on the sheet).',
          },
          code: {
            type: 'string',
            description: 'Subject code or short abbreviation if shown, otherwise empty string.',
          },
          type: {
            type: 'string',
            enum: ['lecture', 'lab', 'tutorial'],
            description: 'Classify as "lab" for laboratories/practicals, "tutorial" for tutorials/mentoring/library/sports, else "lecture".',
          },
          professor: {
            type: 'string',
            description: 'Faculty/professor name(s) if listed for the student section, else empty string.',
          },
          room: {
            type: 'string',
            description: 'Default room or lab number if listed, else empty string.',
          },
        },
        required: ['tempId', 'name', 'code', 'type', 'professor', 'room'],
      },
    },
    slots: {
      type: 'array',
      description: 'All individual weekly class sessions shown in the timetable grid.',
      items: {
        type: 'object',
        properties: {
          subjectTempId: {
            type: 'string',
            description: 'Must match one of the subjects[].tempId values.',
          },
          dayOfWeek: {
            type: 'integer',
            description: 'Day index: 0=Sunday, 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday.',
          },
          periodLabel: {
            type: 'string',
            description: 'Period number(s) or label from the sheet, e.g. "Period 1", "Periods I-II", or "Lab 1".',
          },
          startTime: {
            type: 'string',
            description: '24-hour start time in HH:MM format (e.g. "09:00", "13:55").',
          },
          endTime: {
            type: 'string',
            description: '24-hour end time in HH:MM format (e.g. "10:00", "15:55").',
          },
          room: {
            type: 'string',
            description: 'Room/lab shown inside that cell if any, else empty string.',
          },
        },
        required: ['subjectTempId', 'dayOfWeek', 'periodLabel', 'startTime', 'endTime', 'room'],
      },
    },
  },
  required: ['isTimetable', 'errorMessage', 'semesterName', 'subjects', 'slots'],
};

const EXTRACTION_SYSTEM_INSTRUCTION = `You are a precise academic timetable OCR parser.
Analyze the uploaded college/school timetable (PDF or image) and extract:
1. A deduplicated list of subjects (expanding abbreviations whenever a subject/faculty table or legend is present).
2. Every weekly class session with its day of week (0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat), period label/number, 24-hour start/end time (HH:MM), and room if shown.

Rules:
- Skip break, recess, tea break, and lunch cells — do NOT include them as subjects or slots.
- For merged multi-period blocks (such as a 2-period or 3-period Lab spanning 09:00 to 11:00 or 09:00 to 12:10), emit one slot covering the full startTime to endTime and set periodLabel accordingly (e.g. "Periods I–III").
- Convert all afternoon PM times correctly to 24-hour format (e.g. 01:55 PM -> "13:55", 02:55 PM -> "14:55", 03:55 PM -> "15:55").
- Never guess or invent subjects that do not appear in the uploaded document.
- If the image/PDF is blurry, unreadable, blank, or not a class timetable at all, set isTimetable=false, leave subjects and slots empty, and write a brief helpful errorMessage.
- Keep all names concise (under 80 chars), codes under 24 chars, rooms/labels under 40 chars.`;

interface RawExtractedSubject {
  tempId?: unknown;
  name?: unknown;
  code?: unknown;
  type?: unknown;
  professor?: unknown;
  room?: unknown;
}

interface RawExtractedSlot {
  subjectTempId?: unknown;
  dayOfWeek?: unknown;
  periodLabel?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  room?: unknown;
}

interface RawExtractionResult {
  isTimetable?: unknown;
  errorMessage?: unknown;
  semesterName?: unknown;
  subjects?: RawExtractedSubject[];
  slots?: RawExtractedSlot[];
}

function sanitizeExtraction(raw: RawExtractionResult) {
  const isTimetable = raw.isTimetable === true;
  if (!isTimetable) {
    return {
      isTimetable: false,
      errorMessage:
        clampString(raw.errorMessage, 220) ||
        'We could not find a readable class timetable in this file. Please upload a clearer PDF, JPG, or PNG.',
      semesterName: '',
      subjects: [],
      slots: [],
    };
  }

  const subjects: {
    tempId: string;
    name: string;
    code: string;
    type: 'lecture' | 'lab' | 'tutorial';
    professor: string;
    room: string;
  }[] = [];
  const tempIdMap = new Map<string, string>();
  const rawSubjects = Array.isArray(raw.subjects) ? raw.subjects.slice(0, LIMITS.maxSubjects) : [];

  for (let i = 0; i < rawSubjects.length; i += 1) {
    const item = rawSubjects[i];
    const name = clampString(item?.name, LIMITS.subjectNameMax);
    if (!name) continue;
    const rawTempId = clampString(item?.tempId, 40) || `s${i + 1}`;
    const safeTempId = `s${subjects.length + 1}`;
    const rawType = typeof item?.type === 'string' ? item.type.toLowerCase().trim() : 'lecture';
    const type = (ALLOWED_SUBJECT_TYPES.has(rawType) ? rawType : 'lecture') as
      | 'lecture'
      | 'lab'
      | 'tutorial';

    tempIdMap.set(rawTempId, safeTempId);
    subjects.push({
      tempId: safeTempId,
      name,
      code: clampString(item?.code, LIMITS.subjectCodeMax),
      type,
      professor: clampString(item?.professor, LIMITS.professorMax),
      room: clampString(item?.room, LIMITS.roomMax),
    });
  }

  const validTempIds = new Set(subjects.map((s) => s.tempId));
  const rawSlots = Array.isArray(raw.slots) ? raw.slots.slice(0, LIMITS.maxSlots) : [];
  const slots: {
    tempId: string;
    subjectTempId: string;
    dayOfWeek: number;
    periodLabel: string;
    startTime: string;
    endTime: string;
    room: string;
  }[] = [];

  for (let i = 0; i < rawSlots.length; i += 1) {
    const item = rawSlots[i];
    const mappedSubId = tempIdMap.get(clampString(item?.subjectTempId, 40)) ?? '';
    if (!mappedSubId || !validTempIds.has(mappedSubId)) continue;
    const dayNum = Number(item?.dayOfWeek);
    if (!Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6) continue;
    const startTime = normalizeTime(item?.startTime);
    const endTime = normalizeTime(item?.endTime);
    if (!isValidTimePair(startTime, endTime)) continue;

    slots.push({
      tempId: `slot${slots.length + 1}`,
      subjectTempId: mappedSubId,
      dayOfWeek: dayNum,
      periodLabel: clampString(item?.periodLabel, LIMITS.labelMax),
      startTime,
      endTime,
      room: clampString(item?.room, LIMITS.roomMax),
    });
  }

  if (subjects.length === 0) {
    return {
      isTimetable: false,
      errorMessage:
        'No subjects were detected in the uploaded file. Please try a sharper image or PDF showing subject names and class times.',
      semesterName: '',
      subjects: [],
      slots: [],
    };
  }

  return {
    isTimetable: true,
    errorMessage: '',
    semesterName: clampString(raw.semesterName, LIMITS.semesterNameMax),
    subjects,
    slots,
  };
}

// Simple per-user sliding-window rate limiter to protect OCR endpoint
const rateBucket = new Map<string, number[]>();
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 8;

function isRateLimited(uid: string): boolean {
  const now = Date.now();
  const timestamps = (rateBucket.get(uid) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateBucket.set(uid, timestamps);
    return true;
  }
  timestamps.push(now);
  rateBucket.set(uid, timestamps);
  return false;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: MAX_JSON_BODY }));

  // Lightweight health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Protected AI/OCR timetable extraction endpoint
  app.post('/api/extract-timetable', async (req, res) => {
    let user: VerifiedFirebaseUser;
    try {
      user = await verifyFirebaseIdToken(req.headers.authorization);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unauthorized';
      res.status(401).json({ error: `Please sign in to upload a timetable. (${message})` });
      return;
    }

    if (!user.emailVerified) {
      res.status(403).json({ error: 'Please sign in with a verified account before uploading.' });
      return;
    }

    if (isRateLimited(user.uid)) {
      res.status(429).json({
        error: 'Too many upload attempts in a minute. Please wait a moment and try again.',
      });
      return;
    }

    const body = req.body as {
      mimeType?: unknown;
      dataBase64?: unknown;
      fileName?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid upload request payload.' });
      return;
    }

    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: 'Unsupported file format. Please upload a PDF, JPG, JPEG, or PNG timetable.',
      });
      return;
    }

    const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
    if (!dataBase64 || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
      res.status(400).json({ error: 'The uploaded file data is missing or corrupted.' });
      return;
    }

    const decoded = Buffer.from(dataBase64, 'base64');
    if (decoded.length === 0 || decoded.length > MAX_FILE_BYTES) {
      res.status(400).json({
        error: 'File must be between 1 byte and 10 MB. Please upload a smaller PDF or image.',
      });
      return;
    }

    if (!hasValidMagicBytes(decoded, mimeType)) {
      res.status(400).json({
        error: 'The file contents do not match a valid PDF, JPEG, or PNG file.',
      });
      return;
    }

    const ai = buildGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Timetable scanning is temporarily unavailable because the AI service is not configured.',
      });
      return;
    }

    const contentBlock =
      mimeType === 'application/pdf'
        ? { type: 'document' as const, mime_type: 'application/pdf', data: dataBase64 }
        : {
            type: 'image' as const,
            mime_type: mimeType as 'image/jpeg' | 'image/png',
            data: dataBase64,
          };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
        input: [
          contentBlock,
          {
            type: 'text',
            text: 'Extract the complete class timetable from this file into the requested JSON schema. Include every unique subject and every weekly class slot with period labels and 24-hour HH:MM timings.',
          },
        ],
        generation_config: {
          thinking_level: 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TIMETABLE_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(422).json({
          error: 'Could not read any timetable data from this file. Please upload a clearer image or PDF.',
        });
        return;
      }

      let parsed: RawExtractionResult;
      try {
        parsed = JSON.parse(rawText) as RawExtractionResult;
      } catch {
        res.status(422).json({
          error: 'The uploaded timetable could not be parsed cleanly. Please try a clearer image or PDF.',
        });
        return;
      }

      const result = sanitizeExtraction(parsed);
      if (!result.isTimetable) {
        res.status(422).json({ error: result.errorMessage });
        return;
      }

      res.json({
        semesterName: result.semesterName,
        subjects: result.subjects,
        slots: result.slots,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const lower = rawMsg.toLowerCase();
      console.error('Timetable extraction error:', rawMsg);

      if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key')) {
        res.status(502).json({
          error: 'The AI service rejected the API key. Please check your GEMINI_API_KEY secret.',
        });
        return;
      }
      if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
        res.status(429).json({
          error: 'Timetable scanning quota is temporarily reached. Please try again shortly.',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to scan the timetable right now. Please try again with a clear PDF, JPG, or PNG.',
      });
    }
  });

  // Handle oversized JSON body gracefully
  app.use(
    (
      err: { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err && (err.status === 413 || err.type === 'entity.too.large')) {
        res.status(413).json({
          error: 'Uploaded file is too large. Please upload a PDF or image under 10 MB.',
        });
        return;
      }
      next(err);
    }
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AttendLog server listening on http://localhost:${PORT}`);
  });
}

void createServer();
