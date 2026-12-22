# Security Specification — Plaindraft Firestore Rules

## Data Invariants
1. Every document lives under `/users/{userId}` and belongs strictly to the authenticated Firebase user whose `request.auth.uid == userId`.
2. PII (`email`, `displayName`) and all private resume documents / tailored drafts are readable and writable only by the owner (`isOwner(userId)`). There are no public or cross-user reads or lists.
3. All document IDs (`userId`, `docId`, `draftId`) match `^[a-zA-Z0-9_\-]+$` and are at most 128 characters.
4. All writes require a signed-in user with `request.auth.token.email_verified == true`.
5. `ownerId` and `createdAt` are immutable after creation; `createdAt` on create and `updatedAt` on update must equal `request.time`.
6. Every string field enforces strict `.size()` bounds matching `firebase-blueprint.json`, and update operations restrict modified fields via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
7. Parent account document `/users/{userId}` must exist when creating documents or drafts under its subcollections (Master Gate).

## Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/documents/doc1`.
2. Authenticated user `bob` reading `/users/alice` (PII email leak).
3. Authenticated user `bob` listing `/users/alice/drafts`.
4. User `alice` creating `/users/alice` with `ownerId: "bob"` (identity spoofing).
5. User `alice` creating `/users/alice` with an extra shadow field `isAdmin: true`.
6. User `alice` updating `/users/alice` with `tokenQuota: -500` or `tokensUsed: "unlimited"`.
7. User `alice` updating `/users/alice` to mutate `createdAt` or `ownerId`.
8. User `alice` creating `/users/alice/documents/doc1` with `email_verified: false`.
9. User `alice` creating `/users/alice/documents/<200-char-invalid-id!>` (ID poisoning).
10. User `alice` creating `/users/alice/documents/doc1` with `docType: "admin-note"` (invalid enum).
11. User `alice` updating `/users/alice/documents/doc1` with a `contentText` exceeding 200,000 characters.
12. User `alice` creating `/users/alice/drafts/d1` with client-forged `createdAt` timestamp instead of server `request.time`.
