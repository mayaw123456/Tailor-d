# Security Specification & Dirty Dozen Audit — tailor'd

## 1. Data Invariants
1. **Owner-Isolated Private Profiles**: A `/users/{userId}` document can only be read, created, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId`. No PII (`email`, `phone`, `address`) is stored in Firestore.
2. **Master-Gated Private Wardrobe**: Every `/users/{userId}/wardrobe/{itemId}` document requires its parent `/users/{userId}` document to exist (`exists(...)`), and enforces `ownerUid == request.auth.uid` and `ownerUid == userId`.
3. **Anonymous Community Integrity**: `/communitySignals/{signalId}` and `/communityNotes/{noteId}` enforce `visibility == 'anonymous-community'`, require `contributorUid == request.auth.uid` on creation, disallow spoofing another user's UID, and strictly bound all string lengths and array sizes.
4. **Shared Live Catalog Integrity**: `/catalogItems/{itemId}` enforces `visibility == 'public-catalog'`, validates strict schema keys/bounds, enforces `http(s)://` URLs for `retailerUrl`/`remoteImageUrl`, requires verified contributors (`contributorUid == request.auth.uid`) on creation, disallows arbitrary updates (`allow update: if false`), and limits deletes to the original contributor.
5. **Immutable Temporal Audit**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` must equal `request.time` on both create and update.
6. **Default-Deny Catch-All**: Any path outside the five declared collections is unconditionally denied.

## 2. Dirty Dozen Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated Profile Read**: Anonymous request `GET /users/userA` -> Denied (`request.auth == null`).
2. **Cross-User Profile Read**: `userB` requests `GET /users/userA` -> Denied (`uid != userId`).
3. **Shadow Field Injection on Profile**: `userA` creates `/users/userA` with extra `isAdmin: true` -> Denied (`hasOnly` check rejects).
4. **Oversized Measurement Spoof**: `userA` sets `waistIn: 9999` or `sportOrActivity` > 60 chars -> Denied (boundary validation).
5. **Orphaned Wardrobe Item**: `userA` creates `/users/userA/wardrobe/item1` before `/users/userA` exists -> Denied (Master Gate `exists()` check).
6. **Wardrobe Identity Spoof**: `userA` writes `/users/userA/wardrobe/item1` with `ownerUid: "userB"` -> Denied (`ownerUid == request.auth.uid`).
7. **Immutable Field Tamper on Wardrobe**: `userA` updates `createdAt` or `ownerUid` on `/users/userA/wardrobe/item1` -> Denied (`affectedKeys().hasOnly(...)` + immutability check).
8. **ID Poisoning**: Creating `/communityNotes/invalid id with spaces and 200 chars...` -> Denied (`isValidId` regex & length `<= 128`).
9. **Unverified Email Write**: User with `email_verified: false` writes `/communitySignals/sig1` -> Denied (`email_verified == true`).
10. **Array Overflow on Community Signal**: Writing `pairedKeys` with 25 items (`> 15`) -> Denied (`size() <= 15`).
11. **Catalog XSS URL / Price Poisoning**: Creating `/catalogItems/bad_item` with `retailerUrl: "javascript:alert(1)"` or `priceUsd: -50` -> Denied (URL regex & numeric range check).
12. **Client-Forged Timestamp**: Creating `/communityNotes/note1` or `/catalogItems/item1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> Denied (`createdAt == request.time`).
