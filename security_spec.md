# Security Specification — Online Sugoroku Rooms

## 1. Data Invariants
1. **Room Identity**: Room IDs must match `^[A-Z0-9]{6}$`. Only verified signed-in users (`request.auth.token.email_verified == true`) can create, join, read, or mutate rooms.
2. **No PII Storage**: Neither `rooms/{roomId}`, `members/{memberUid}`, nor `scores/{scoreId}` stores email addresses, phone numbers, or other PII. Only Firebase UID and chosen public in-game nicknames are stored.
3. **Host Authority & Immutability**: `roomId`, `hostId`, and `createdAt` are immutable after creation. Once `status == 'finished'`, the room enters a terminal locked state preventing any subsequent updates.
4. **Master Gate Membership**: Subcollection access (`members`, `scores`) derives membership directly from `rooms/{roomId}` (`hostId`) and `rooms/{roomId}/members/{request.auth.uid}`. Joining requires atomically incrementing `rooms/{roomId}.memberCount` via `getAfter()`/`existsAfter()`.
5. **Bounded Arrays & Strict Schemas**: `players` is bounded to `<= 4` items, `diceValues` to `<= 4` items, every string has explicit `.size()` bounds, and timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Room Create**: `request.auth == null` → `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `request.auth.token.email_verified == false` → `PERMISSION_DENIED`.
3. **Poisoned Room ID**: `roomId = "A".repeat(1500)` → `PERMISSION_DENIED` (`isValidRoomId`).
4. **Forged Host Identity**: `create` with `hostId: "someone-else"` != `request.auth.uid` → `PERMISSION_DENIED`.
5. **Shadow Ghost Field**: `create` or `update` adding `{ isAdmin: true }` → `PERMISSION_DENIED` (`hasOnly`).
6. **Client Timestamp Forgery**: `createdAt: "2020-01-01T00:00:00Z"` != `request.time` → `PERMISSION_DENIED`.
7. **Over-Limit Room Capacity**: Joining when `memberCount == 4` or `players.size() == 5` → `PERMISSION_DENIED`.
8. **Orphan Member Write (Bypass Atomicity)**: Creating `members/{uid}` without incrementing parent `rooms/{roomId}.memberCount` in the same batch → `PERMISSION_DENIED` (`getAfter`).
9. **Turn Hijack by Non-Active Player**: Non-host, non-active user updating `phase`/`players` → `PERMISSION_DENIED`.
10. **Terminal State Re-Open**: Updating a room where `existing().status == 'finished'` back to `'playing'` → `PERMISSION_DENIED`.
11. **Score Forgery for Another Player**: Creating `scores/{scoreId}` with `uid != request.auth.uid` or out-of-range `score: 999999` → `PERMISSION_DENIED`.
12. **Blanket Room Scraping (`list`)**: Listing `/rooms` without filtering `hostId == request.auth.uid` → `PERMISSION_DENIED`.

## 3. Verification Note
Rules are validated statically with ESLint (`@firebase/eslint-plugin-security-rules`) and deployed via `DeployRules` RPC. Keep this spec aligned whenever `firebase-blueprint.json` changes.
