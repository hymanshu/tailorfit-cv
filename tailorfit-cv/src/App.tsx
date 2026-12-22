import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase';
import { Header } from './components/Header';
import { EditorView } from './components/EditorView';
import { ReviewView } from './components/ReviewView';
import { SavedView } from './components/SavedView';
import { DocumentsView } from './components/DocumentsView';
import { HowItWorksView } from './components/HowItWorksView';
import { TokenQuotaBar } from './components/TokenQuotaBar';
import type { CompressionMode } from './shared/tokenReducer';
import {
  buildCompressedSourceVault,
  computeSourceSignature,
  type CompressedSourceVault,
} from './shared/sourceVault';
import {
  DEFAULT_TOKEN_QUOTA,
  type ActiveNav,
  type CoverLetterLength,
  type DraftingMode,
  type ReviewTab,
  type TailoredDraft,
  type TokenUsageSummary,
  type UserDocument,
} from './types';
import {
  countWords,
  formatResumeAsText,
  plainTextToRichHtml,
} from './utils/export';
import {
  loadCompressedVault,
  loadDraftingMode,
  loadLocalDocuments,
  loadLocalTokenState,
  loadMasterResume,
  loadSavedDrafts,
  saveCompressedVault,
  saveDraftingMode,
  saveDrafts,
  saveLocalDocuments,
  saveLocalTokenState,
  saveMasterResume,
} from './utils/storage';
import {
  deleteUserDocument,
  deleteUserDraft,
  ensureUserAccount,
  loadUserDocuments,
  loadUserDrafts,
  recordAccountTokenUsage,
  resetAccountTokenCounters,
  toggleUserDocumentInclusion,
  updateAccountPreferences,
  upsertUserDocument,
  upsertUserDraft,
} from './utils/cloudStore';
import { getAuthHeaders } from './utils/apiAuth';

function makeId(): string {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showOpenTabHint, setShowOpenTabHint] = useState(false);

  const [activeNav, setActiveNav] = useState<ActiveNav>('editor');
  const [resumeText, setResumeText] = useState<string>(() => loadMasterResume());
  const [documents, setDocuments] = useState<UserDocument[]>(() => loadLocalDocuments());
  const [jobDescription, setJobDescription] = useState<string>('');
  const [jobTitle, setJobTitle] = useState<string>('');
  const [company, setCompany] = useState<string>('');
  const [includeCoverLetter, setIncludeCoverLetter] = useState<boolean>(false);
  const [coverLetterLength, setCoverLetterLength] = useState<CoverLetterLength>('short');
  const [personalNote, setPersonalNote] = useState<string>('');

  const initialTokens = useMemo(() => loadLocalTokenState(), []);
  const [tokenQuota, setTokenQuota] = useState<number>(initialTokens.tokenQuota);
  const [tokensUsed, setTokensUsed] = useState<number>(initialTokens.tokensUsed);
  const [tokensSaved, setTokensSaved] = useState<number>(initialTokens.tokensSaved);
  const [compressionMode, setCompressionMode] = useState<CompressionMode>(
    initialTokens.compressionMode
  );
  const [draftingMode, setDraftingMode] = useState<DraftingMode>(() => loadDraftingMode());
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [ownerLocked, setOwnerLocked] = useState<boolean>(false);
  const showAiModes = aiEnabled === true;
  const [compressedVault, setCompressedVault] = useState<CompressedSourceVault | null>(() =>
    loadCompressedVault('local')
  );

  const [savedDrafts, setSavedDrafts] = useState<TailoredDraft[]>(() => loadSavedDrafts());
  const [activeDraft, setActiveDraft] = useState<TailoredDraft | null>(null);
  const [reviewTab, setReviewTab] = useState<ReviewTab>('resume');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [progressStep, setProgressStep] = useState<number | null>(null);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [isGeneratingLetter, setIsGeneratingLetter] = useState<boolean>(false);
  const [isRunningAudit, setIsRunningAudit] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [letterError, setLetterError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const draftSaveTimerRef = useRef<number | null>(null);
  const masterSaveTimerRef = useRef<number | null>(null);
  const savedDraftIdsRef = useRef<Set<string>>(new Set(savedDrafts.map((d) => d.id)));
  const docIdsRef = useRef<Set<string>>(new Set(documents.map((d) => d.id)));

  useEffect(() => {
    savedDraftIdsRef.current = new Set(savedDrafts.map((d) => d.id));
  }, [savedDrafts]);

  useEffect(() => {
    docIdsRef.current = new Set(documents.map((d) => d.id));
  }, [documents]);

  // Auth readiness gate and account data loading
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code;
      if (code && code !== 'auth/no-auth-event') {
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? `Google Sign-In is blocked because "${window.location.hostname}" is not in Firebase Authorized domains.`
            : `Could not complete Google Sign-In (${code}).`
        );
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (!nextUser) {
        // Return cleanly to local browser cache
        const localTokens = loadLocalTokenState();
        setTokenQuota(localTokens.tokenQuota);
        setTokensUsed(localTokens.tokensUsed);
        setTokensSaved(localTokens.tokensSaved);
        setCompressionMode(localTokens.compressionMode);
        setDocuments(loadLocalDocuments());
        setSavedDrafts(loadSavedDrafts());
        setResumeText(loadMasterResume());
        setCompressedVault(loadCompressedVault('local'));
        setAuthReady(true);
        return;
      }

      try {
        const [account, cloudDocs, cloudDrafts] = await Promise.all([
          ensureUserAccount(nextUser),
          loadUserDocuments(nextUser.uid),
          loadUserDrafts(nextUser.uid),
        ]);
        setTokenQuota(account.tokenQuota || DEFAULT_TOKEN_QUOTA);
        setTokensUsed(account.tokensUsed);
        setTokensSaved(account.tokensSaved);
        setCompressionMode(account.compressionMode);
        setDocuments(cloudDocs);
        setSavedDrafts(cloudDrafts);
        docIdsRef.current = new Set(cloudDocs.map((d) => d.id));
        savedDraftIdsRef.current = new Set(cloudDrafts.map((d) => d.id));

        const master = cloudDocs.find((d) => d.docType === 'master-resume');
        if (master?.contentText) {
          setResumeText(master.contentText);
        }
        setCompressedVault(loadCompressedVault(nextUser.uid));
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? 'Could not load your saved account data. Please try refreshing.'
            : 'Could not load your account.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Local persistence fallback when signed out
  useEffect(() => {
    if (!user) saveMasterResume(resumeText);
  }, [resumeText, user]);

  useEffect(() => {
    if (!user) saveDrafts(savedDrafts);
  }, [savedDrafts, user]);

  useEffect(() => {
    if (!user) saveLocalDocuments(documents);
  }, [documents, user]);

  useEffect(() => {
    if (!user) {
      saveLocalTokenState({ tokenQuota, tokensUsed, tokensSaved, compressionMode });
    }
  }, [tokenQuota, tokensUsed, tokensSaved, compressionMode, user]);

  useEffect(() => {
    saveDraftingMode(draftingMode);
  }, [draftingMode]);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    (async () => {
      try {
        const authHeaders = await getAuthHeaders();
        const res = await fetch('/api/capabilities', { headers: authHeaders });
        const data = res.ok
          ? ((await res.json()) as {
              aiEnabled?: boolean;
              ownerOnly?: boolean;
            })
          : null;
        if (!active) return;
        const enabled = Boolean(data?.aiEnabled);
        setAiEnabled(enabled);
        setOwnerLocked(Boolean(data?.ownerOnly));
        if (!enabled) {
          setDraftingMode('scripted');
        }
      } catch {
        if (!active) return;
        setAiEnabled(false);
        setDraftingMode('scripted');
      }
    })();
    return () => {
      active = false;
    };
  }, [authReady, user?.uid, user?.email]);

  useEffect(() => {
    return () => {
      if (draftSaveTimerRef.current !== null) window.clearTimeout(draftSaveTimerRef.current);
      if (masterSaveTimerRef.current !== null) window.clearTimeout(masterSaveTimerRef.current);
    };
  }, []);

  const supportingDocs = useMemo(
    () => documents.filter((d) => d.docType === 'supporting'),
    [documents]
  );

  const includedSupportingPayload = useMemo(
    () =>
      supportingDocs
        .filter((d) => d.includeInTailor && d.contentText.trim().length >= 10)
        .map((d) => ({ title: d.title, text: d.contentText })),
    [supportingDocs]
  );

  const vaultScope = user?.uid ?? 'local';
  const currentSourceSignature = useMemo(
    () => computeSourceSignature(resumeText, includedSupportingPayload),
    [resumeText, includedSupportingPayload]
  );

  // Automatically compress & cache master resume + supporting docs until changed/re-uploaded
  useEffect(() => {
    if (!authReady) return;
    if (resumeText.trim().length < 40) {
      setCompressedVault(null);
      saveCompressedVault(vaultScope, null);
      return;
    }
    if (compressedVault?.signature === currentSourceSignature) {
      return;
    }
    const timer = window.setTimeout(() => {
      const built = buildCompressedSourceVault(resumeText, includedSupportingPayload);
      setCompressedVault(built);
      saveCompressedVault(vaultScope, built);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    authReady,
    compressedVault?.signature,
    currentSourceSignature,
    includedSupportingPayload,
    resumeText,
    vaultScope,
  ]);

  const activeVault =
    compressedVault?.signature === currentSourceSignature ? compressedVault : null;

  const ensureVaultForSources = useCallback(
    (
      sourceResumeText: string,
      supportingList: Array<{ title: string; text: string }>
    ): CompressedSourceVault => {
      const sig = computeSourceSignature(sourceResumeText, supportingList);
      if (compressedVault?.signature === sig) {
        return compressedVault;
      }
      const built = buildCompressedSourceVault(sourceResumeText, supportingList);
      if (sig === currentSourceSignature) {
        setCompressedVault(built);
        saveCompressedVault(vaultScope, built);
      }
      return built;
    },
    [compressedVault, currentSourceSignature, vaultScope]
  );

  const recordTokenUsage = useCallback(
    (usage: TokenUsageSummary) => {
      const usedDelta = Math.max(0, Math.round(usage.totalTokens || 0));
      const savedDelta = Math.max(0, Math.round(usage.compressedSavedTokens || 0));
      if (usedDelta === 0 && savedDelta === 0) return;

      setTokensUsed((prev) => prev + usedDelta);
      setTokensSaved((prev) => prev + savedDelta);
      if (user) {
        void recordAccountTokenUsage(user.uid, usedDelta, savedDelta);
      }
    },
    [user]
  );

  async function handleSignIn() {
    if (isSigningIn) return;
    setAuthError(null);
    setShowOpenTabHint(false);
    setIsSigningIn(true);
    const startedAt = Date.now();
    const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const elapsedMs = Date.now() - startedAt;

      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Sign-in is blocked because "${hostname}" is not listed in Firebase Authentication → Settings → Authorized domains. Add "${hostname}" there (or re-run Firebase setup in AI Studio) and try again.`
        );
        return;
      }

      if (code === 'auth/popup-blocked') {
        if (!isInIframe) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch {
            // fall through to message
          }
        }
        setShowOpenTabHint(isInIframe);
        setAuthError(
          isInIframe
            ? 'The browser blocked the sign-in popup inside the preview frame. Open this app in a new tab or allow popups for this site.'
            : 'The browser blocked the sign-in popup. Allow popups for this site and try again.'
        );
        return;
      }

      if (code === 'auth/popup-closed-by-user') {
        if (elapsedMs < 2500) {
          setShowOpenTabHint(isInIframe);
          setAuthError(
            `The sign-in popup closed automatically—usually because "${hostname}" is not in Firebase Authorized domains yet, or because embedded iframe privacy rules blocked it.`
          );
        }
        return;
      }

      if (code === 'auth/cancelled-popup-request') {
        return;
      }

      setShowOpenTabHint(isInIframe);
      setAuthError(
        `Could not sign in with Google (${code || 'unknown error'}).${
          isInIframe ? ' Try opening this app in a new tab.' : ''
        }`
      );
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleSignOut() {
    setAuthError(null);
    try {
      await signOut(auth);
      setActiveDraft(null);
    } catch {
      setAuthError('Could not sign out right now. Please try again.');
    }
  }

  function handleUpdateQuota(newQuota: number) {
    setTokenQuota(newQuota);
    if (user) {
      void updateAccountPreferences(user.uid, { tokenQuota: newQuota });
    }
  }

  function handleUpdateCompressionMode(mode: CompressionMode) {
    setCompressionMode(mode);
    if (user) {
      void updateAccountPreferences(user.uid, { compressionMode: mode });
    }
  }

  function handleResetCounters() {
    setTokensUsed(0);
    setTokensSaved(0);
    if (user) {
      void resetAccountTokenCounters(user.uid, tokenQuota);
    }
  }

  function upsertSavedDraftState(draft: TailoredDraft, persistImmediate = true) {
    const alreadyExists = savedDraftIdsRef.current.has(draft.id);
    setSavedDrafts((prev) => {
      const idx = prev.findIndex((item) => item.id === draft.id);
      if (idx === -1) return [draft, ...prev];
      const next = [...prev];
      next[idx] = draft;
      return next;
    });

    if (!user) return;
    const uid = user.uid;
    if (draftSaveTimerRef.current !== null) {
      window.clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }

    if (persistImmediate) {
      savedDraftIdsRef.current.add(draft.id);
      void upsertUserDraft(uid, draft, alreadyExists);
    } else {
      draftSaveTimerRef.current = window.setTimeout(() => {
        const existsNow = savedDraftIdsRef.current.has(draft.id);
        savedDraftIdsRef.current.add(draft.id);
        void upsertUserDraft(uid, draft, existsNow);
        draftSaveTimerRef.current = null;
      }, 1200);
    }
  }

  async function handleSaveDocument(docObj: UserDocument, existsAlready: boolean) {
    setDocuments((prev) => {
      const idx = prev.findIndex((d) => d.id === docObj.id);
      if (idx === -1) return [docObj, ...prev];
      const next = [...prev];
      next[idx] = docObj;
      return next;
    });
    if (docObj.docType === 'master-resume') {
      setResumeText(docObj.contentText);
    }
    if (user) {
      const actuallyExists = existsAlready || docIdsRef.current.has(docObj.id);
      docIdsRef.current.add(docObj.id);
      await upsertUserDocument(user.uid, docObj, actuallyExists);
    }
  }

  async function handleToggleDocumentInclude(docId: string, include: boolean) {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, includeInTailor: include } : d))
    );
    if (user) {
      await toggleUserDocumentInclusion(user.uid, docId, include);
    }
  }

  async function handleDeleteDocument(docId: string) {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    docIdsRef.current.delete(docId);
    if (user) {
      await deleteUserDocument(user.uid, docId);
    }
  }

  function handleResumeEditorChange(value: string, filename?: string) {
    setResumeText(value);
    const existingMaster = documents.find((d) => d.docType === 'master-resume');
    const now = new Date().toISOString();
    const updatedMaster: UserDocument = {
      id: existingMaster?.id ?? 'master-resume',
      docType: 'master-resume',
      title: existingMaster?.title || 'Master resume',
      contentText: value,
      contentHtml: plainTextToRichHtml(value),
      sourceFilename: filename ?? existingMaster?.sourceFilename ?? '',
      wordCount: countWords(value),
      includeInTailor: true,
      updatedAt: now,
    };

    setDocuments((prev) => {
      const idx = prev.findIndex((d) => d.id === updatedMaster.id);
      if (idx === -1) return [updatedMaster, ...prev];
      const next = [...prev];
      next[idx] = updatedMaster;
      return next;
    });

    if (user) {
      const uid = user.uid;
      if (masterSaveTimerRef.current !== null) {
        window.clearTimeout(masterSaveTimerRef.current);
      }
      masterSaveTimerRef.current = window.setTimeout(() => {
        const existsAlready = docIdsRef.current.has(updatedMaster.id);
        docIdsRef.current.add(updatedMaster.id);
        void upsertUserDocument(uid, updatedMaster, existsAlready);
        masterSaveTimerRef.current = null;
      }, 1400);
    }
  }

  async function runTailor(options?: {
    resumeOverride?: string;
    existingDraftId?: string;
  }) {
    const sourceResume = (options?.resumeOverride ?? resumeText).trim();
    const sourceJd = jobDescription.trim();
    if (!sourceResume || !sourceJd) return;

    const effectiveMode: DraftingMode = showAiModes ? draftingMode : 'scripted';

    setError(null);
    setLetterError(null);
    setAuditError(null);
    setIsSubmitting(true);
    setProgressStep(1);
    setProgressMessage(
      effectiveMode === 'ai'
        ? 'Step 1 of 4: Extracting verbatim requirements from the job posting (AI)...'
        : effectiveMode === 'scripted'
          ? 'Step 1 of 4: Extracting verbatim requirements locally (0 AI tokens)...'
          : 'Step 1 of 4: Extracting verbatim requirements locally...'
    );

    const readyVault =
      effectiveMode !== 'ai'
        ? ensureVaultForSources(sourceResume, includedSupportingPayload)
        : null;

    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetch('/api/tailor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...authHeaders,
        },
        body: JSON.stringify({
          resumeText: sourceResume,
          supportingDocs: includedSupportingPayload,
          jobDescription: sourceJd,
          jobTitle,
          company,
          includeCoverLetter,
          coverLetterLength,
          personalNote,
          compressionMode,
          draftingMode: effectiveMode,
          compressedVault: readyVault ?? undefined,
          vaultSignature: readyVault?.signature,
        }),
      });

      const contentType = response.headers.get('content-type') || '';

      if (!response.ok && !contentType.includes('text/event-stream')) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(errPayload?.error || 'Could not tailor your resume. Please try again.');
      }

      if (contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let receivedDraft: Record<string, unknown> | null = null;
        let receivedUsage: TokenUsageSummary | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() ?? '';

          for (const chunk of chunks) {
            let eventName = 'message';
            let dataStr = '';
            for (const line of chunk.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataStr += line.slice(5).trim();
              }
            }
            if (!dataStr) continue;
            const parsed = JSON.parse(dataStr);

            if (eventName === 'progress') {
              setProgressStep(typeof parsed.step === 'number' ? parsed.step : null);
              setProgressMessage(typeof parsed.message === 'string' ? parsed.message : null);
            } else if (eventName === 'error') {
              throw new Error(parsed.error || 'Could not finish tailoring your resume.');
            } else if (eventName === 'done') {
              receivedDraft = parsed.draft;
              receivedUsage = parsed.tokenUsage ?? null;
            }
          }
        }

        if (!receivedDraft) {
          throw new Error('The request ended before finishing all four steps. Please try again.');
        }

        if (receivedUsage) {
          recordTokenUsage(receivedUsage);
        }

        const now = new Date().toISOString();
        const created: TailoredDraft = {
          ...(receivedDraft as unknown as Omit<
            TailoredDraft,
            'id' | 'createdAt' | 'updatedAt' | 'originalResumeText' | 'jobDescription'
          >),
          id: options?.existingDraftId ?? makeId(),
          createdAt: now,
          updatedAt: now,
          originalResumeText: sourceResume,
          jobDescription: sourceJd,
        };

        setActiveDraft(created);
        upsertSavedDraftState(created, true);
        setReviewTab('resume');
        setActiveNav('editor');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        const payload = await response.json();
        if (payload?.tokenUsage) {
          recordTokenUsage(payload.tokenUsage);
        }
        const now = new Date().toISOString();
        const created: TailoredDraft = {
          ...payload.draft,
          id: options?.existingDraftId ?? makeId(),
          createdAt: now,
          updatedAt: now,
          originalResumeText: sourceResume,
          jobDescription: sourceJd,
        };
        setActiveDraft(created);
        upsertSavedDraftState(created, true);
        setReviewTab('resume');
        setActiveNav('editor');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
      setProgressStep(null);
      setProgressMessage(null);
    }
  }

  async function handleRerunAudit() {
    if (!activeDraft) return;
    setAuditError(null);
    setIsRunningAudit(true);

    const effectiveMode: DraftingMode = showAiModes ? draftingMode : 'scripted';
    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          masterResume: activeDraft.originalResumeText,
          supportingDocs: includedSupportingPayload,
          tailoredResume: formatResumeAsText(activeDraft),
          compressionMode,
          draftingMode: effectiveMode,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Could not run the audit check.');
      }
      if (payload?.tokenUsage) {
        recordTokenUsage(payload.tokenUsage);
      }

      const updated: TailoredDraft = {
        ...activeDraft,
        updatedAt: new Date().toISOString(),
        audit: payload.audit,
      };
      setActiveDraft(updated);
      upsertSavedDraftState(updated, true);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Could not run the audit check.');
    } finally {
      setIsRunningAudit(false);
    }
  }

  async function handleGenerateCoverLetter(options: {
    length: CoverLetterLength;
    personalNote: string;
    tweakInstruction?: string;
    previousLetter?: string;
    modeOverride?: DraftingMode;
  }) {
    if (!activeDraft) return;
    setLetterError(null);
    setIsGeneratingLetter(true);

    const requestedMode = options.modeOverride ?? draftingMode;
    const effectiveMode: DraftingMode = showAiModes ? requestedMode : 'scripted';
    const readyVault =
      effectiveMode !== 'ai'
        ? ensureVaultForSources(activeDraft.originalResumeText, includedSupportingPayload)
        : null;

    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetch('/api/cover-letter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          resumeText: activeDraft.originalResumeText,
          supportingDocs: includedSupportingPayload,
          jobDescription: activeDraft.jobDescription,
          jobTitle: activeDraft.detectedJobTitle,
          company: activeDraft.detectedCompany,
          length: options.length,
          personalNote: options.personalNote,
          tweakInstruction: options.tweakInstruction,
          previousLetter: options.previousLetter,
          compressionMode,
          draftingMode: effectiveMode,
          compressedVault: readyVault ?? undefined,
          vaultSignature: readyVault?.signature,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Could not write the cover letter. Please try again.');
      }
      if (payload?.tokenUsage) {
        recordTokenUsage(payload.tokenUsage);
      }

      const updated: TailoredDraft = {
        ...activeDraft,
        updatedAt: new Date().toISOString(),
        coverLetter: payload.coverLetter,
      };
      setActiveDraft(updated);
      upsertSavedDraftState(updated, true);
    } catch (err) {
      setLetterError(err instanceof Error ? err.message : 'Could not write the cover letter.');
    } finally {
      setIsGeneratingLetter(false);
    }
  }

  function handleUpdateDraft(updated: TailoredDraft) {
    const stamped: TailoredDraft = {
      ...updated,
      updatedAt: new Date().toISOString(),
    };
    setActiveDraft(stamped);
    // Debounce Firestore writes so live editing never hits the database per keystroke
    upsertSavedDraftState(stamped, false);
  }

  function handleAddFactAndRerun(factLine: string) {
    if (!activeDraft) return;
    const baseResume = resumeText.trim() || activeDraft.originalResumeText.trim();
    const updatedResume = `${baseResume}\n\nAdditional note:\n- ${factLine}`;
    handleResumeEditorChange(updatedResume);
    void runTailor({
      resumeOverride: updatedResume,
      existingDraftId: activeDraft.id,
    });
  }

  function handleNewDraft() {
    setActiveDraft(null);
    setJobDescription('');
    setJobTitle('');
    setCompany('');
    setPersonalNote('');
    setError(null);
    setLetterError(null);
    setAuditError(null);
    setActiveNav('editor');
  }

  function handleOpenSaved(draft: TailoredDraft) {
    setActiveDraft(draft);
    setJobDescription(draft.jobDescription);
    setJobTitle(draft.detectedJobTitle);
    setCompany(draft.detectedCompany);
    setResumeText(draft.originalResumeText);
    setReviewTab('resume');
    setActiveNav('editor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleDeleteSaved(id: string) {
    setSavedDrafts((prev) => prev.filter((item) => item.id !== id));
    savedDraftIdsRef.current.delete(id);
    if (activeDraft?.id === id) {
      setActiveDraft(null);
    }
    if (user) {
      void deleteUserDraft(user.uid, id);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Header
        activeNav={activeNav}
        savedCount={savedDrafts.length}
        docsCount={documents.length}
        hasActiveDraft={Boolean(activeDraft)}
        userEmail={user?.email ?? null}
        authReady={authReady}
        isSigningIn={isSigningIn}
        onNavigate={(nav) => {
          setActiveNav(nav);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onNewDraft={handleNewDraft}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      <main className="pb-16">
        {authError && (
          <div className="mx-auto max-w-[1240px] px-4 pt-4 sm:px-6 lg:px-8">
            <div
              role="alert"
              className="flex flex-col justify-between gap-2 rounded-md border border-gap/25 bg-gap-tint px-4 py-2.5 text-sm text-gap sm:flex-row sm:items-center"
            >
              <span>{authError}</span>
              {showOpenTabHint && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 self-start text-xs font-semibold underline underline-offset-2 sm:self-center"
                >
                  Open in new tab
                </a>
              )}
            </div>
          </div>
        )}

        {(activeNav === 'editor' || activeNav === 'documents' || activeNav === 'saved') && (
          <div className="mx-auto max-w-[1240px] px-4 pt-5 sm:px-6 lg:px-8">
            <TokenQuotaBar
              tokenQuota={tokenQuota}
              tokensUsed={tokensUsed}
              tokensSaved={tokensSaved}
              compressionMode={compressionMode}
              draftingMode={showAiModes ? draftingMode : 'scripted'}
              aiEnabled={showAiModes}
              isSignedIn={Boolean(user)}
              onUpdateQuota={handleUpdateQuota}
              onUpdateCompressionMode={handleUpdateCompressionMode}
              onResetCounters={handleResetCounters}
            />
          </div>
        )}

        {activeNav === 'documents' && (
          <DocumentsView
            documents={documents}
            masterResumeText={resumeText}
            compressedVault={activeVault}
            compressionMode={compressionMode}
            aiEnabled={showAiModes}
            isSignedIn={Boolean(user)}
            userEmail={user?.email ?? null}
            onSignIn={() => void handleSignIn()}
            onSaveDocument={handleSaveDocument}
            onToggleInclude={handleToggleDocumentInclude}
            onDeleteDocument={handleDeleteDocument}
            onTokenUsage={recordTokenUsage}
            onGoToEditor={() => setActiveNav('editor')}
          />
        )}

        {activeNav === 'saved' && (
          <SavedView
            drafts={savedDrafts}
            isSignedIn={Boolean(user)}
            onOpen={handleOpenSaved}
            onDelete={handleDeleteSaved}
            onGoToEditor={() => setActiveNav('editor')}
          />
        )}

        {activeNav === 'how-it-works' && (
          <HowItWorksView
            aiEnabled={showAiModes}
            ownerLocked={ownerLocked}
            onGoToEditor={() => setActiveNav('editor')}
          />
        )}

        {activeNav === 'editor' && !activeDraft && (
          <EditorView
            resumeText={resumeText}
            supportingDocs={supportingDocs}
            compressedVault={activeVault}
            jobDescription={jobDescription}
            jobTitle={jobTitle}
            company={company}
            includeCoverLetter={includeCoverLetter}
            coverLetterLength={coverLetterLength}
            personalNote={personalNote}
            compressionMode={compressionMode}
            draftingMode={showAiModes ? draftingMode : 'scripted'}
            aiEnabled={showAiModes}
            isSignedIn={Boolean(user)}
            isSubmitting={isSubmitting}
            progressMessage={progressMessage}
            progressStep={progressStep}
            error={error}
            onResumeChange={handleResumeEditorChange}
            onToggleSupportingDoc={(docId, include) =>
              void handleToggleDocumentInclude(docId, include)
            }
            onOpenDocuments={() => setActiveNav('documents')}
            onOpenHowItWorks={() => {
              setActiveNav('how-it-works');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onJobDescriptionChange={setJobDescription}
            onJobTitleChange={setJobTitle}
            onCompanyChange={setCompany}
            onIncludeCoverLetterChange={setIncludeCoverLetter}
            onCoverLetterLengthChange={setCoverLetterLength}
            onPersonalNoteChange={setPersonalNote}
            onDraftingModeChange={setDraftingMode}
            onTokenUsage={recordTokenUsage}
            onSubmit={() => void runTailor()}
            onClearJob={() => {
              setJobDescription('');
              setJobTitle('');
              setCompany('');
              setPersonalNote('');
              setError(null);
            }}
          />
        )}

        {activeNav === 'editor' && activeDraft && (
          <ReviewView
            draft={activeDraft}
            activeTab={reviewTab}
            draftingMode={showAiModes ? draftingMode : 'scripted'}
            aiEnabled={showAiModes}
            isGeneratingLetter={isGeneratingLetter}
            isRetryingWithNote={isSubmitting}
            isRunningAudit={isRunningAudit}
            letterError={letterError}
            auditError={auditError}
            onTabChange={setReviewTab}
            onBackToEditor={() => setActiveDraft(null)}
            onUpdateDraft={handleUpdateDraft}
            onDraftingModeChange={setDraftingMode}
            onGenerateCoverLetter={(opts) => void handleGenerateCoverLetter(opts)}
            onAddFactAndRerun={handleAddFactAndRerun}
            onRerunAudit={() => void handleRerunAudit()}
          />
        )}
      </main>
    </div>
  );
}
