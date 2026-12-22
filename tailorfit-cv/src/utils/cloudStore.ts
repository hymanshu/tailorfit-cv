import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { CompressionMode } from '../shared/tokenReducer';
import {
  DEFAULT_TOKEN_QUOTA,
  type ResumeSectionOrder,
  type TailoredDraft,
  type UserAccountState,
  type UserDocument,
} from '../types';
import { computeMatchMetrics } from './metrics';

function clampString(val: string | null | undefined, max: number): string {
  return (val ?? '').slice(0, max);
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val)));
}

function timestampToIso(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

export function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

/**
 * Strip `undefined` recursively before writing native maps to Firestore.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function ensureUserAccount(user: User): Promise<UserAccountState> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ownerId: String(data.ownerId || user.uid),
        email: String(data.email || user.email || ''),
        displayName: String(data.displayName || user.displayName || ''),
        tokenQuota: clampInt(Number(data.tokenQuota ?? DEFAULT_TOKEN_QUOTA), 1000, 50_000_000),
        tokensUsed: clampInt(Number(data.tokensUsed ?? 0), 0, 100_000_000),
        tokensSaved: clampInt(Number(data.tokensSaved ?? 0), 0, 100_000_000),
        compressionMode:
          data.compressionMode === 'off' || data.compressionMode === 'aggressive'
            ? data.compressionMode
            : 'safe',
        sectionOrder: data.sectionOrder === 'summary-first' ? 'summary-first' : 'skills-first',
      };
    }

    const fresh: UserAccountState = {
      ownerId: user.uid,
      email: clampString(user.email, 254),
      displayName: clampString(user.displayName || user.email?.split('@')[0] || 'User', 120),
      tokenQuota: DEFAULT_TOKEN_QUOTA,
      tokensUsed: 0,
      tokensSaved: 0,
      compressionMode: 'safe',
      sectionOrder: 'skills-first',
    };

    await setDoc(ref, {
      ...fresh,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return fresh;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAccountPreferences(
  uid: string,
  prefs: {
    tokenQuota?: number;
    compressionMode?: CompressionMode;
    sectionOrder?: ResumeSectionOrder;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (prefs.tokenQuota !== undefined) {
    payload.tokenQuota = clampInt(prefs.tokenQuota, 1000, 50_000_000);
  }
  if (prefs.compressionMode !== undefined) {
    payload.compressionMode = prefs.compressionMode;
  }
  if (prefs.sectionOrder !== undefined) {
    payload.sectionOrder = prefs.sectionOrder;
  }
  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordAccountTokenUsage(
  uid: string,
  usedDelta: number,
  savedDelta: number
): Promise<void> {
  const safeUsed = clampInt(usedDelta, 0, 10_000_000);
  const safeSaved = clampInt(savedDelta, 0, 10_000_000);
  if (safeUsed === 0 && safeSaved === 0) return;

  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      tokensUsed: increment(safeUsed),
      tokensSaved: increment(safeSaved),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetAccountTokenCounters(
  uid: string,
  tokenQuota?: number
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    tokensUsed: 0,
    tokensSaved: 0,
    updatedAt: serverTimestamp(),
  };
  if (tokenQuota !== undefined) {
    payload.tokenQuota = clampInt(tokenQuota, 1000, 50_000_000);
  }
  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserDocuments(uid: string): Promise<UserDocument[]> {
  const path = `users/${uid}/documents`;
  try {
    const q = query(
      collection(db, 'users', uid, 'documents'),
      where('ownerId', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const docs: UserDocument[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        docType: data.docType === 'master-resume' ? 'master-resume' : 'supporting',
        title: String(data.title || 'Untitled document'),
        contentText: String(data.contentText || ''),
        contentHtml: String(data.contentHtml || ''),
        sourceFilename: String(data.sourceFilename || ''),
        wordCount: clampInt(Number(data.wordCount ?? 0), 0, 100_000),
        includeInTailor: Boolean(data.includeInTailor),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
    return docs.sort((a, b) => {
      if (a.docType !== b.docType) {
        return a.docType === 'master-resume' ? -1 : 1;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertUserDocument(
  uid: string,
  document: UserDocument,
  existsAlready: boolean
): Promise<void> {
  const docId = sanitizeDocId(document.id);
  const path = `users/${uid}/documents/${docId}`;
  const ref = doc(db, 'users', uid, 'documents', docId);

  const bounded = {
    title: clampString(document.title.trim() || 'Untitled document', 160),
    contentText: clampString(document.contentText, 200_000),
    contentHtml: clampString(document.contentHtml, 300_000),
    sourceFilename: clampString(document.sourceFilename, 180),
    wordCount: clampInt(document.wordCount, 0, 100_000),
    includeInTailor: Boolean(document.includeInTailor),
  };

  try {
    if (existsAlready) {
      await updateDoc(ref, {
        ...bounded,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        docType: document.docType,
        ...bounded,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsAlready ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function toggleUserDocumentInclusion(
  uid: string,
  docId: string,
  includeInTailor: boolean
): Promise<void> {
  const safeId = sanitizeDocId(docId);
  const path = `users/${uid}/documents/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', safeId), {
      includeInTailor: Boolean(includeInTailor),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserDocument(uid: string, docId: string): Promise<void> {
  const safeId = sanitizeDocId(docId);
  const path = `users/${uid}/documents/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'documents', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserDrafts(uid: string): Promise<TailoredDraft[]> {
  const path = `users/${uid}/drafts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'drafts'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const drafts: TailoredDraft[] = snap.docs
      .map((d) => {
        const data = d.data();
        const rawDraft = data.draftData as TailoredDraft | undefined;
        if (!rawDraft || typeof rawDraft !== 'object') return null;
        return {
          ...rawDraft,
          id: d.id,
          updatedAt: timestampToIso(data.updatedAt),
        };
      })
      .filter((x): x is TailoredDraft => x !== null);
    return drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertUserDraft(
  uid: string,
  draft: TailoredDraft,
  existsAlready: boolean
): Promise<void> {
  const draftId = sanitizeDocId(draft.id);
  const path = `users/${uid}/drafts/${draftId}`;
  const ref = doc(db, 'users', uid, 'drafts', draftId);
  const metrics = computeMatchMetrics(draft);

  // Guard size so we stay comfortably inside Firestore's 1 MiB document limit
  const safeDraft = stripUndefined({
    ...draft,
    id: draftId,
    originalResumeText: clampString(draft.originalResumeText, 80_000),
    jobDescription: clampString(draft.jobDescription, 50_000),
    customRichHtml: draft.customRichHtml ? clampString(draft.customRichHtml, 150_000) : null,
    customRichText: draft.customRichText ? clampString(draft.customRichText, 80_000) : null,
  });

  const shared = {
    detectedJobTitle: clampString(draft.detectedJobTitle || 'Open Role', 200),
    detectedCompany: clampString(draft.detectedCompany || '', 200),
    wordingMatchBefore: clampInt(metrics.originalPhrasePct, 0, 100),
    wordingMatchAfter: clampInt(metrics.updatedPhrasePct, 0, 100),
    tokensConsumed: clampInt(draft.tokenUsage?.totalTokens ?? 0, 0, 10_000_000),
    draftData: safeDraft,
  };

  try {
    if (existsAlready) {
      await updateDoc(ref, {
        ...shared,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...shared,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsAlready ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteUserDraft(uid: string, draftId: string): Promise<void> {
  const safeId = sanitizeDocId(draftId);
  const path = `users/${uid}/drafts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'drafts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
