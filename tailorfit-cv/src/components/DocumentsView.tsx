import { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { TokenUsageSummary, UserDocType, UserDocument } from '../types';
import type { CompressedSourceVault } from '../shared/sourceVault';
import type { CompressionMode } from '../shared/tokenReducer';
import {
  countWords,
  plainTextToRichHtml,
  richHtmlToPlainText,
} from '../utils/export';
import { RichResumeEditor } from './RichResumeEditor';
import { getAuthHeaders } from '../utils/apiAuth';

interface DocumentsViewProps {
  documents: UserDocument[];
  masterResumeText: string;
  compressedVault: CompressedSourceVault | null;
  compressionMode: CompressionMode;
  aiEnabled?: boolean;
  isSignedIn: boolean;
  userEmail: string | null;
  onSignIn: () => void;
  onSaveDocument: (doc: UserDocument, existsAlready: boolean) => Promise<void> | void;
  onToggleInclude: (docId: string, include: boolean) => Promise<void> | void;
  onDeleteDocument: (docId: string) => Promise<void> | void;
  onTokenUsage: (usage: TokenUsageSummary) => void;
  onGoToEditor: () => void;
}

function makeDocId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function DocumentsView({
  documents,
  masterResumeText,
  compressedVault,
  compressionMode,
  aiEnabled = true,
  isSignedIn,
  userEmail,
  onSignIn,
  onSaveDocument,
  onToggleInclude,
  onDeleteDocument,
  onTokenUsage,
  onGoToEditor,
}: DocumentsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<{ mode: 'master' | 'supporting' | 'replace' }>({
    mode: 'supporting',
  });

  const masterDoc = documents.find((d) => d.docType === 'master-resume') ?? null;
  const supportingDocs = documents.filter((d) => d.docType === 'supporting');

  const [selectedDocId, setSelectedDocId] = useState<string | null>(() => {
    return masterDoc?.id ?? supportingDocs[0]?.id ?? null;
  });
  const [titleDraft, setTitleDraft] = useState('');
  const [editorSeedHtml, setEditorSeedHtml] = useState('');
  const [editorNonce, setEditorNonce] = useState(0);
  const [pendingHtml, setPendingHtml] = useState('');
  const [pendingText, setPendingText] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const selectedDoc = documents.find((d) => d.id === selectedDocId) ?? null;

  useEffect(() => {
    if (!selectedDocId && (masterDoc || supportingDocs[0])) {
      const next = masterDoc ?? supportingDocs[0];
      setSelectedDocId(next.id);
    }
  }, [masterDoc, selectedDocId, supportingDocs]);

  useEffect(() => {
    if (!selectedDoc) {
      setTitleDraft('');
      setEditorSeedHtml('');
      setPendingHtml('');
      setPendingText('');
      setIsDirty(false);
      return;
    }
    const html = selectedDoc.contentHtml || plainTextToRichHtml(selectedDoc.contentText);
    setTitleDraft(selectedDoc.title);
    setEditorSeedHtml(html);
    setPendingHtml(html);
    setPendingText(selectedDoc.contentText || richHtmlToPlainText(html));
    setEditorNonce((n) => n + 1);
    setIsDirty(false);
    setStatusNote(null);
  }, [selectedDoc?.id]);

  async function extractFileText(file: File): Promise<string> {
    const lower = file.name.toLowerCase();
    const isPlainText =
      file.type.startsWith('text/') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md');

    if (isPlainText) {
      const text = await file.text();
      if (!text.trim()) throw new Error('That file appears to be empty.');
      return text;
    }

    const supportedBinary = new Set(
      aiEnabled
        ? ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
        : ['application/pdf']
    );
    const mimeType =
      file.type || (lower.endsWith('.pdf') ? 'application/pdf' : '');
    if (!supportedBinary.has(mimeType)) {
      throw new Error(
        aiEnabled
          ? 'Upload a PDF, TXT, Markdown, or image file.'
          : 'Upload a text-based PDF, TXT, or Markdown file.'
      );
    }
    if (file.size > 8 * 1024 * 1024) {
      throw new Error('File is larger than 8 MB. Upload a smaller file.');
    }

    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIndex = result.indexOf(',');
        resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
      };
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });

    const authHeaders = await getAuthHeaders();
    const response = await fetch('/api/extract-document', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ data: base64, mimeType }),
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload?.error || 'Could not extract text from that file.');
    }
    if (payload?.tokenUsage) {
      onTokenUsage(payload.tokenUsage);
    }
    return String(payload.text || '');
  }

  function triggerUpload(mode: 'master' | 'supporting' | 'replace') {
    uploadTargetRef.current = { mode };
    setUploadError(null);
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setStatusNote(null);
    setIsExtracting(true);
    try {
      const text = await extractFileText(file);
      const html = plainTextToRichHtml(text);
      const mode = uploadTargetRef.current.mode;
      const now = new Date().toISOString();

      if (mode === 'replace' && selectedDoc) {
        const updated: UserDocument = {
          ...selectedDoc,
          contentText: text,
          contentHtml: html,
          sourceFilename: file.name,
          wordCount: countWords(text),
          updatedAt: now,
        };
        await onSaveDocument(updated, true);
        setEditorSeedHtml(html);
        setPendingHtml(html);
        setPendingText(text);
        setEditorNonce((n) => n + 1);
        setIsDirty(false);
        setStatusNote(`Replaced with ${file.name}.`);
      } else if (mode === 'master') {
        const exists = Boolean(masterDoc);
        const docObj: UserDocument = {
          id: masterDoc?.id ?? 'master-resume',
          docType: 'master-resume',
          title: masterDoc?.title || 'Master resume',
          contentText: text,
          contentHtml: html,
          sourceFilename: file.name,
          wordCount: countWords(text),
          includeInTailor: true,
          updatedAt: now,
        };
        await onSaveDocument(docObj, exists);
        setSelectedDocId(docObj.id);
        setEditorSeedHtml(html);
        setPendingHtml(html);
        setPendingText(text);
        setEditorNonce((n) => n + 1);
        setIsDirty(false);
        setStatusNote(`Saved master resume from ${file.name}.`);
      } else {
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Supporting document';
        const docObj: UserDocument = {
          id: makeDocId('sup'),
          docType: 'supporting',
          title: cleanTitle,
          contentText: text,
          contentHtml: html,
          sourceFilename: file.name,
          wordCount: countWords(text),
          includeInTailor: true,
          updatedAt: now,
        };
        await onSaveDocument(docObj, false);
        setSelectedDocId(docObj.id);
        setStatusNote(`Added "${cleanTitle}".`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not read that file.');
    } finally {
      setIsExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleCreateBlankDoc(docType: UserDocType) {
    setUploadError(null);
    const seedText = docType === 'master-resume' ? masterResumeText : '';
    const html = plainTextToRichHtml(seedText);
    const newDoc: UserDocument = {
      id: docType === 'master-resume' ? 'master-resume' : makeDocId('sup'),
      docType,
      title:
        docType === 'master-resume'
          ? 'Master resume'
          : `Supporting note ${supportingDocs.length + 1}`,
      contentText: seedText,
      contentHtml: html,
      sourceFilename: '',
      wordCount: countWords(seedText),
      includeInTailor: true,
      updatedAt: new Date().toISOString(),
    };
    const existsAlready =
      docType === 'master-resume' ? Boolean(masterDoc) : false;
    await onSaveDocument(newDoc, existsAlready);
    setSelectedDocId(newDoc.id);
    setStatusNote(
      docType === 'master-resume'
        ? 'Master resume ready to edit.'
        : 'Created supporting document.'
    );
  }

  async function handleSaveActiveEdits() {
    if (!selectedDoc) return;
    setIsSaving(true);
    setStatusNote(null);
    try {
      const updated: UserDocument = {
        ...selectedDoc,
        title: titleDraft.trim() || selectedDoc.title,
        contentHtml: pendingHtml,
        contentText: pendingText,
        wordCount: countWords(pendingText),
        updatedAt: new Date().toISOString(),
      };
      await onSaveDocument(updated, true);
      setIsDirty(false);
      setStatusNote(isSignedIn ? 'Saved to your account.' : 'Saved in this browser.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
      <input
        ref={fileInputRef}
        type="file"
        accept={
          aiEnabled
            ? '.pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/markdown'
            : '.pdf,.txt,.md,application/pdf,text/plain,text/markdown'
        }
        onChange={handleFileSelected}
        className="hidden"
        aria-label="Upload document"
      />

      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Documents
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            {isSignedIn
              ? `Saved privately in your account (${userEmail}). Edit any document live or upload a replacement.`
              : 'Currently stored locally in this browser. Sign in to keep your master resume and supporting docs in your own account.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isSignedIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="cursor-pointer rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle whitespace-nowrap shrink-0"
            >
              Sign in with Google
            </button>
          )}
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => triggerUpload('supporting')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isExtracting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Reading file...
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" />
                Upload supporting doc
              </>
            )}
          </button>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-gap/25 bg-gap-tint px-4 py-2.5 text-sm text-gap"
        >
          {uploadError}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[310px_1fr]">
        {/* Document list sidebar */}
        <aside className="paper-sheet rounded-lg p-4 space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                Master resume
              </h2>
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => triggerUpload('master')}
                className="cursor-pointer text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0"
              >
                {masterDoc ? 'Upload new' : 'Upload'}
              </button>
            </div>

            {masterDoc ? (
              <button
                type="button"
                onClick={() => setSelectedDocId(masterDoc.id)}
                className={`w-full cursor-pointer rounded-md border px-3 py-2.5 text-left transition-colors ${
                  selectedDocId === masterDoc.id
                    ? 'border-accent bg-accent-tint/70'
                    : 'border-line bg-surface hover:bg-subtle/60'
                }`}
              >
                <div className="flex items-start gap-2">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {masterDoc.title}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                      {masterDoc.wordCount.toLocaleString()} words
                    </p>
                  </div>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleCreateBlankDoc('master-resume')}
                className="w-full cursor-pointer rounded-md border border-dashed border-line-strong px-3 py-3 text-left text-xs text-ink-muted hover:bg-subtle/50"
              >
                {masterResumeText.trim()
                  ? 'Save current editor resume to Documents'
                  : 'Create blank master resume'}
              </button>
            )}
          </div>

          <div className="border-t border-line pt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                Supporting docs ({supportingDocs.length})
              </h2>
              <button
                type="button"
                onClick={() => void handleCreateBlankDoc('supporting')}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                New note
              </button>
            </div>

            {supportingDocs.length === 0 ? (
              <p className="py-2 text-xs leading-relaxed text-ink-soft">
                Add project write-ups, performance reviews, publications, or extra role notes. Only facts in your master resume and included supporting docs can be used.
              </p>
            ) : (
              <ul className="space-y-2">
                {supportingDocs.map((docItem) => (
                  <li
                    key={docItem.id}
                    className={`rounded-md border p-2.5 transition-colors ${
                      selectedDocId === docItem.id
                        ? 'border-accent bg-accent-tint/70'
                        : 'border-line bg-surface hover:bg-subtle/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(docItem.id)}
                      className="w-full cursor-pointer text-left"
                    >
                      <p className="truncate text-sm font-medium text-ink">
                        {docItem.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                        {docItem.wordCount.toLocaleString()} words
                        {docItem.sourceFilename ? ` · ${docItem.sourceFilename}` : ''}
                      </p>
                    </button>

                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-line/70 pt-2">
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted select-none">
                        <input
                          type="checkbox"
                          checked={docItem.includeInTailor}
                          onChange={(e) =>
                            void onToggleInclude(docItem.id, e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded border-line-strong accent-accent cursor-pointer"
                        />
                        Use when tailoring
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedDocId === docItem.id) {
                            setSelectedDocId(masterDoc?.id ?? null);
                          }
                          void onDeleteDocument(docItem.id);
                        }}
                        aria-label={`Delete ${docItem.title}`}
                        className="cursor-pointer rounded p-1 text-ink-soft hover:bg-subtle hover:text-gap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {compressedVault && compressedVault.originalTokens > 0 && (
            <div className="border-t border-line pt-3 text-xs leading-relaxed text-ink-soft tabular-nums">
              <span className="font-medium text-ok">Compressed cache active:</span>{' '}
              {(compressionMode === 'aggressive'
                ? compressedVault.compressedAggressiveTokens
                : compressedVault.compressedSafeTokens
              ).toLocaleString()}{' '}
              of {compressedVault.originalTokens.toLocaleString()} source tokens cached internally for{' '}
              {aiEnabled ? 'No AI & Hybrid' : 'local'} rewrites until you update or upload new docs.
            </div>
          )}

          <div className="border-t border-line pt-3">
            <button
              type="button"
              onClick={onGoToEditor}
              className="w-full cursor-pointer rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-subtle"
            >
              Back to editor
            </button>
          </div>
        </aside>

        {/* Live rich-text document editor */}
        <section className="min-w-0 space-y-3">
          {selectedDoc ? (
            <>
              <div className="paper-sheet flex flex-col justify-between gap-3 rounded-lg px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <label htmlFor="doc-title-input" className="sr-only">
                    Document title
                  </label>
                  <input
                    id="doc-title-input"
                    type="text"
                    value={titleDraft}
                    onChange={(e) => {
                      setTitleDraft(e.target.value);
                      setIsDirty(true);
                    }}
                    maxLength={160}
                    className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-base font-semibold text-ink focus:border-line-strong focus:bg-canvas/40 focus:outline-none"
                  />
                  <p className="px-1 text-xs text-ink-soft">
                    {selectedDoc.docType === 'master-resume'
                      ? 'Primary master resume'
                      : selectedDoc.includeInTailor
                        ? 'Supporting doc · included when tailoring'
                        : 'Supporting doc · not currently included'}
                    {statusNote ? ` · ${statusNote}` : isDirty ? ' · Unsaved changes' : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={() => triggerUpload('replace')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Replace file
                  </button>
                  <button
                    type="button"
                    disabled={isSaving || !isDirty}
                    onClick={() => void handleSaveActiveEdits()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5" />
                        Save changes
                      </>
                    )}
                  </button>
                </div>
              </div>

              <RichResumeEditor
                key={`${selectedDoc.id}-${editorNonce}`}
                initialHtml={editorSeedHtml}
                onChange={(html, plainText) => {
                  setPendingHtml(html);
                  setPendingText(plainText);
                  setIsDirty(true);
                  setStatusNote(null);
                }}
                onResetFromStructured={() => {
                  const base = selectedDoc.contentHtml || plainTextToRichHtml(selectedDoc.contentText);
                  setEditorSeedHtml(base);
                  setPendingHtml(base);
                  setPendingText(selectedDoc.contentText);
                  setEditorNonce((n) => n + 1);
                  setIsDirty(false);
                }}
              />
            </>
          ) : (
            <div className="paper-sheet rounded-lg p-10 text-center">
              <p className="text-sm text-ink-muted">
                Upload your master resume or add a supporting document to edit it here.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerUpload('master')}
                  className="cursor-pointer rounded-md bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Upload master resume
                </button>
                <button
                  type="button"
                  onClick={() => triggerUpload('supporting')}
                  className="cursor-pointer rounded-md border border-line-strong bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-subtle"
                >
                  Upload supporting doc
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
