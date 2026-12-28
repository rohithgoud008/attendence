# Security Specification — AttendLog

## Data Invariants

1. **Strict Private Ownership**: Every document lives under `/users/{userId}` and is readable and writable **only** by the verified authenticated user whose `request.auth.uid == userId` and `email_verified == true`.
2. **Identity Integrity**: Every document stores `ownerId` equal to `request.auth.uid` on creation and immutable across updates.
3. **Referential Consistency**: Every `TimetableSlot` and `AttendanceLog` must reference an existing `Subject` under `/users/{userId}/subjects/{subjectId}` on creation.
4. **Strict Schema Enforcement**: Only explicitly allowed keys may exist on any document (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update). No shadow fields, no arbitrary blobs.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update. `updatedAt` must equal `request.time` on both creation and update.
6. **Bounded Fields**: Every string, number, and array enforces strict size/range limits and regex patterns matching `firebase-blueprint.json`.
7. **PII Isolation**: `email` lives strictly inside the owner-only `/users/{userId}` document with no public read or list access.

## The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)

1. **Cross-Tenant Read**: User B reads `/users/userA/subjects/sub1` -> DENIED (`request.auth.uid != userId`).
2. **Cross-Tenant List**: User B queries `/users/userA/attendanceLogs` -> DENIED (`request.auth.uid != userId`).
3. **Owner Spoofing on Create**: User A creates `/users/userA/subjects/sub1` with `ownerId: "userB"` -> DENIED (`ownerId != request.auth.uid`).
4. **Owner Mutation on Update**: User A updates `/users/userA/subjects/sub1` changing `ownerId` to `"userB"` -> DENIED (action `affectedKeys()` excludes `ownerId` and immutability gate checks equality).
5. **Shadow Field Injection**: User A creates `/users/userA/subjects/sub1` adding `"isAdmin": true` -> DENIED (`hasOnly` rejects unknown keys).
6. **Unverified Email Write**: User A with `email_verified: false` writes `/users/userA` -> DENIED (`isVerified()` fails).
7. **Orphaned Timetable Slot**: User A creates a slot referencing `subjectId: "nonexistent"` -> DENIED (`exists(...)` fails).
8. **Invalid Target Percentage**: User A updates `targetPercent: 150` or `"75"` -> DENIED (`isValidUserProfile` rejects out-of-range/wrong type).
9. **ID Poisoning**: User A writes `/users/userA/subjects/` with a 300-character or special-character document ID -> DENIED (`isValidId()` fails).
10. **Client Timestamp Forgery**: User A creates an attendance log with `createdAt` set to a past date instead of `serverTimestamp()` -> DENIED (`createdAt == request.time` fails).
11. **Prior Count Inversion**: User A creates a subject with `priorAttended: 10, priorTotal: 5` -> DENIED (`priorAttended <= priorTotal` fails).
12. **Blanket User List Scraping**: Any signed-in user executes `list` on `/users` -> DENIED (no `allow list` on `/users`).
