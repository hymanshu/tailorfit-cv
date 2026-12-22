import { useMemo, useRef, useState } from 'react';
import { Upload, Loader2, ArrowRight, RotateCcw, FolderOpen } from 'lucide-react';
import type {
  CoverLetterLength,
  DraftingMode,
  TokenUsageSummary,
  UserDocument,
} from '../types';
import type { CompressedSourceVault } from '../shared/sourceVault';
import { reduceTokenCount, type CompressionMode } from '../shared/tokenReducer';
import { countWords } from '../utils/export';
import { getAuthHeaders } from '../utils/apiAuth';

interface EditorViewProps {
  resumeText: string;
  supportingDocs: UserDocument[];
  compressedVault: CompressedSourceVault | null;
  jobDescription: string;
  jobTitle: string;
  company: string;
  includeCoverLetter: boolean;
  coverLetterLength: CoverLetterLength;
  personalNote: string;
  compressionMode: CompressionMode;
  draftingMode: DraftingMode;
  aiEnabled?: boolean;
  isSignedIn: boolean;
  isSubmitting: boolean;
  progressMessage: string | null;
  progressStep: number | null;
  error: string | null;
  onResumeChange: (value: string, filename?: string) => void;
  onToggleSupportingDoc: (docId: string, include: boolean) => void;
  onOpenDocuments: () => void;
  onOpenHowItWorks: () => void;
  onJobDescriptionChange: (value: string) => void;
  onJobTitleChange: (value: string) => void;
  onCompanyChange: (value: string) => void;
  onIncludeCoverLetterChange: (value: boolean) => void;
  onCoverLetterLengthChange: (value: CoverLetterLength) => void;
  onPersonalNoteChange: (value: string) => void;
  onDraftingModeChange: (mode: DraftingMode) => void;
  onTokenUsage: (usage: TokenUsageSummary) => void;
  onSubmit: () => void;
  onClearJob: () => void;
}

export function EditorView({
  resumeText,
  supportingDocs,
  compressedVault,
  jobDescription,
  jobTitle,
  company,
  includeCoverLetter,
  coverLetterLength,
  personalNote,
  compressionMode,
  draftingMode,
  aiEnabled = true,
  isSignedIn,
  isSubmitting,
  progressMessage,
  progressStep,
  error,
  onResumeChange,
  onToggleSupportingDoc,
  onOpenDocuments,
  onOpenHowItWorks,
  onJobDescriptionChange,
  onJobTitleChange,
  onCompanyChange,
  onIncludeCoverLetterChange,
  onCoverLetterLengthChange,
  onPersonalNoteChange,
  onDraftingModeChange,
  onTokenUsage,
  onSubmit,
  onClearJob,
}: EditorViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);

  const resumeWords = countWords(resumeText);
  const jdWords = countWords(jobDescription);
  const includedSupporting = supportingDocs.filter((d) => d.includeInTailor);
  const canSubmit =
    resumeText.trim().length >= 40 &&
    jobDescription.trim().length >= 40 &&
    !isSubmitting &&
    !isExtracting;

  const compressionPreview = useMemo(() => {
    if (compressionMode === 'off') return null;
    const combined = [
      resumeText,
      ...includedSupporting.map((d) => d.contentText),
      jobDescription,
    ]
      .filter((s) => s.trim().length > 0)
      .join('\n');
    if (combined.length < 120) return null;
    return reduceTokenCount(combined, compressionMode, { allowAliases: false });
  }, [resumeText, includedSupporting, jobDescription, compressionMode]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    const lower = file.name.toLowerCase();
    const isPlainText =
      file.type.startsWith('text/') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md');

    if (isPlainText) {
      try {
        const text = await file.text();
        if (!text.trim()) {
          setUploadError('That file appears to be empty.');
          return;
        }
        onResumeChange(text, file.name);
        setUploadedName(file.name);
      } catch {
        setUploadError('Could not read that text file.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
      return;
    }

    const supportedBinary = new Set(
      aiEnabled
        ? ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
        : ['application/pdf']
    );
    const mimeType =
      file.type || (lower.endsWith('.pdf') ? 'application/pdf' : '');

    if (!supportedBinary.has(mimeType)) {
      setUploadError(
        aiEnabled
          ? 'Please upload a PDF, TXT, Markdown, or image file (or paste your text directly).'
          : 'Please upload a text-based PDF, TXT, or Markdown file (or paste your text directly).'
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setUploadError(
        'File is larger than 8 MB. Please upload a smaller file or paste your text.'
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsExtracting(true);
    try {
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

      onResumeChange(payload.text, file.name);
      setUploadedName(file.name);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Could not read that file.'
      );
    } finally {
      setIsExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[1.85rem] sm:leading-[1.2]">
          Tailor your resume to a job description without inventing facts.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Use your master resume and any saved supporting documents. Every edit stays anchored to what you actually wrote, and missing requirements are flagged as gaps.
        </p>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2">
        {/* Left Sheet: Master Resume + Supporting docs */}
        <section className="paper-sheet flex flex-col rounded-lg p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Master resume</h2>
              <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                {resumeWords === 0
                  ? isSignedIn
                    ? 'Saved in your account once you type or upload'
                    : 'Saved in this browser once you type or upload'
                  : `${resumeWords.toLocaleString()} words · ${
                      isSignedIn ? 'synced to your account' : 'saved in this browser'
                    }`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenDocuments}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-subtle hover:text-ink whitespace-nowrap shrink-0"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Edit in Docs
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={
                  aiEnabled
                    ? '.pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/markdown'
                    : '.pdf,.txt,.md,application/pdf,text/plain,text/markdown'
                }
                onChange={handleFileSelect}
                className="hidden"
                aria-label="Upload resume file"
              />
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Reading file...
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Upload
                  </>
                )}
              </button>
            </div>
          </div>

          {uploadedName && !uploadError && (
            <p className="mb-2 text-xs text-ink-muted">
              Loaded from {uploadedName}. Review the text below before continuing.
            </p>
          )}

          {uploadError && (
            <p
              role="alert"
              className="mb-3 rounded-md bg-gap-tint px-3 py-2 text-xs text-gap"
            >
              {uploadError}
            </p>
          )}

          <textarea
            value={resumeText}
            onChange={(e) => {
              onResumeChange(e.target.value);
              if (uploadedName) setUploadedName(null);
            }}
            placeholder={`Paste your master resume here.\n\nInclude your name, contact info, work history, dates, bullets, skills, education, and certifications.`}
            spellCheck={true}
            className="min-h-[300px] w-full flex-1 resize-y rounded-md border border-line bg-canvas/50 p-3.5 text-sm leading-relaxed text-ink placeholder:text-ink-soft/75 focus:border-accent focus:bg-surface focus:outline-none"
          />

          {/* Supporting documents selector */}
          <div className="mt-4 border-t border-line pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink">
                Supporting documents ({includedSupporting.length} included)
              </h3>
              <button
                type="button"
                onClick={onOpenDocuments}
                className="cursor-pointer text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0"
              >
                {supportingDocs.length > 0 ? 'Manage docs' : 'Add supporting doc'}
              </button>
            </div>

            {supportingDocs.length === 0 ? (
              <p className="mt-1 text-xs text-ink-soft">
                Optional: upload project write-ups, reviews, or notes in Docs to give extra verified context.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {supportingDocs.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 text-xs">
                    <label className="flex min-w-0 cursor-pointer items-center gap-2 text-ink select-none">
                      <input
                        type="checkbox"
                        checked={d.includeInTailor}
                        onChange={(e) => onToggleSupportingDoc(d.id, e.target.checked)}
                        className="h-3.5 w-3.5 shrink-0 rounded border-line-strong accent-accent cursor-pointer"
                      />
                      <span className="truncate">{d.title}</span>
                    </label>
                    <span className="text-ink-soft tabular-nums shrink-0">
                      {d.wordCount.toLocaleString()} w
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {compressedVault && compressedVault.originalTokens > 0 && (
              <p className="mt-2.5 text-xs text-ok tabular-nums">
                Compressed cache saved internally:{' '}
                {(compressionMode === 'aggressive'
                  ? compressedVault.compressedAggressiveTokens
                  : compressedVault.compressedSafeTokens
                ).toLocaleString()}{' '}
                tokens (down from {compressedVault.originalTokens.toLocaleString()}) — reused across future{' '}
                {aiEnabled ? 'No AI & Hybrid' : 'local'} rewrites until updated.
              </p>
            )}
          </div>
        </section>

        {/* Right Sheet: Job Description + Cover Letter option */}
        <section className="paper-sheet flex flex-col rounded-lg p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Job description</h2>
              <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                {jdWords === 0
                  ? 'Paste the full posting so requirements are extracted verbatim'
                  : `${jdWords.toLocaleString()} words`}
              </p>
            </div>
            {(jobDescription || jobTitle || company) && (
              <button
                type="button"
                onClick={onClearJob}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                Clear job
              </button>
            )}
          </div>

          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="job-title"
                className="mb-1 block text-xs font-medium text-ink-muted"
              >
                Job title (optional)
              </label>
              <input
                id="job-title"
                type="text"
                value={jobTitle}
                onChange={(e) => onJobTitleChange(e.target.value)}
                placeholder="e.g. Technical Writer"
                className="w-full rounded-md border border-line bg-canvas/50 px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="company-name"
                className="mb-1 block text-xs font-medium text-ink-muted"
              >
                Company (optional)
              </label>
              <input
                id="company-name"
                type="text"
                value={company}
                onChange={(e) => onCompanyChange(e.target.value)}
                placeholder="e.g. Northwind Freight"
                className="w-full rounded-md border border-line bg-canvas/50 px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>
          </div>

          <textarea
            value={jobDescription}
            onChange={(e) => onJobDescriptionChange(e.target.value)}
            placeholder="Paste the job posting, responsibilities, and qualifications here."
            className="min-h-[200px] w-full flex-1 resize-y rounded-md border border-line bg-canvas/50 p-3.5 text-sm leading-relaxed text-ink placeholder:text-ink-soft/75 focus:border-accent focus:bg-surface focus:outline-none"
          />

          <div className="mt-4 border-t border-line pt-4">
            <label className="flex cursor-pointer items-start gap-2.5 select-none">
              <input
                type="checkbox"
                checked={includeCoverLetter}
                onChange={(e) => onIncludeCoverLetterChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-line-strong accent-accent cursor-pointer"
              />
              <div>
                <span className="block text-sm font-medium text-ink">
                  Also draft a cover letter
                </span>
                <span className="block text-xs text-ink-soft">
                  Convincing, evidence-backed bullet points mapping JD requirements to your experience.
                </span>
              </div>
            </label>

            {includeCoverLetter && (
              <div className="mt-3.5 space-y-3 pl-6">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-medium text-ink-muted">Length</span>
                  <div
                    className="inline-flex rounded-md bg-subtle p-0.5"
                    role="group"
                    aria-label="Cover letter length"
                  >
                    <button
                      type="button"
                      onClick={() => onCoverLetterLengthChange('short')}
                      className={`cursor-pointer rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        coverLetterLength === 'short'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Short (~220 words)
                    </button>
                    <button
                      type="button"
                      onClick={() => onCoverLetterLengthChange('standard')}
                      className={`cursor-pointer rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        coverLetterLength === 'standard'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Standard (~340 words)
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="personal-note"
                    className="mb-1 block text-xs font-medium text-ink-muted"
                  >
                    Anything personal to include? (optional)
                  </label>
                  <input
                    id="personal-note"
                    type="text"
                    value={personalNote}
                    onChange={(e) => onPersonalNoteChange(e.target.value)}
                    placeholder="e.g. Referred by Sam Patel, or relocating to Seattle in June"
                    className="w-full rounded-md border border-line bg-canvas/50 px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus:border-accent focus:bg-surface focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-md border border-gap/25 bg-gap-tint px-4 py-3 text-sm text-gap"
        >
          {error}
        </div>
      )}

      <div className="mt-5 flex flex-col items-start justify-between gap-4 border-t border-line pt-5 sm:flex-row sm:items-center">
        <div className="max-w-2xl space-y-2.5">
          {isSubmitting && progressMessage ? (
            <div className="space-y-1.5" aria-live="polite">
              <p className="text-sm font-medium text-ink tabular-nums">
                {progressMessage}
              </p>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {[1, 2, 3, 4].map((n) => (
                  <span
                    key={n}
                    className={`h-1 w-10 rounded-full transition-colors ${
                      progressStep !== null && n <= progressStep
                        ? 'bg-accent'
                        : 'bg-line-strong'
                    }`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              {aiEnabled ? (
                <>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-medium text-ink-muted">Drafting engine</span>
                    <div
                      className="inline-flex flex-wrap rounded-md bg-subtle p-0.5"
                      role="group"
                      aria-label="Drafting engine"
                    >
                      <button
                        type="button"
                        onClick={() => onDraftingModeChange('scripted')}
                        className={`cursor-pointer rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          draftingMode === 'scripted'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        No AI (0 tokens)
                      </button>
                      <button
                        type="button"
                        onClick={() => onDraftingModeChange('hybrid')}
                        className={`cursor-pointer rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          draftingMode === 'hybrid'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Hybrid AI (1 call)
                      </button>
                      <button
                        type="button"
                        onClick={() => onDraftingModeChange('ai')}
                        className={`cursor-pointer rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          draftingMode === 'ai'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Pure AI (4 calls)
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-ink-muted">
                    {draftingMode === 'scripted'
                      ? 'Internal scripts extract requirements, map resume evidence, tighten & categorize bullets, draft the cover letter, and audit facts using 0 AI tokens.'
                      : draftingMode === 'hybrid'
                        ? 'Runs requirement extraction, mapping, and fact audit via internal scripts (0 tokens) and uses 1 compressed AI call only to polish resume & letter phrasing.'
                        : 'Runs all 4 pipeline steps with AI (extract, map, rewrite & cover letter, and independent AI fact audit). Best when you have ample API quota.'}
                  </p>

                  {draftingMode !== 'scripted' && compressionPreview && compressionPreview.savedTokens > 0 && (
                    <p className="text-xs text-ink-soft tabular-nums">
                      Token reducer preview ({compressionMode}): saves ~
                      {compressionPreview.savedTokens.toLocaleString()} tokens (
                      {compressionPreview.savedPct}%) per compressed input pass while keeping numbers, negations, and quotes intact.
                    </p>
                  )}
                </>
              ) : (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-ink">
                    Drafting engine: Free local mode (0 AI tokens)
                  </p>
                  <p className="text-xs text-ink-muted">
                    Runs all 4 steps locally—extracting requirements, mapping evidence, categorizing bullets, drafting cover letters, and auditing facts without using API quota.{' '}
                    <button
                      type="button"
                      onClick={onOpenHowItWorks}
                      className="cursor-pointer font-medium text-accent hover:underline"
                    >
                      Want AI mode? Remix with your own key
                    </button>
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {progressStep ? `Step ${progressStep} of 4...` : 'Starting...'}
            </>
          ) : (
            <>
              {includeCoverLetter ? 'Tailor resume & letter' : 'Tailor resume'}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
