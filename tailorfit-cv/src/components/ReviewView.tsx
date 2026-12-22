import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  CoverLetterLength,
  DraftingMode,
  ReviewTab,
  TailoredBullet,
  TailoredDraft,
} from '../types';
import {
  countWords,
  downloadTextFile,
  formatResumeAsMarkdown,
  formatResumeAsRichHtml,
  formatResumeAsText,
  getActiveBulletText,
  getActiveSummary,
  getCombinedEducationAndCertifications,
  getNonCertificationSections,
  getSectionOrder,
  groupBulletsByCategory,
  slugifyFilename,
  stripLeadingBullet,
} from '../utils/export';
import { RichResumeEditor } from './RichResumeEditor';
import { MatchMetricsStrip } from './MatchMetricsStrip';
import { computeMatchMetrics } from '../utils/metrics';
import { downloadCoverLetterPdf, downloadResumePdf } from '../utils/pdf';
import { formatCoverLetterScannable } from '../shared/localEngine';

interface ReviewViewProps {
  draft: TailoredDraft;
  activeTab: ReviewTab;
  draftingMode: DraftingMode;
  aiEnabled?: boolean;
  isGeneratingLetter: boolean;
  isRetryingWithNote: boolean;
  isRunningAudit: boolean;
  letterError: string | null;
  auditError: string | null;
  onTabChange: (tab: ReviewTab) => void;
  onBackToEditor: () => void;
  onUpdateDraft: (updated: TailoredDraft) => void;
  onDraftingModeChange: (mode: DraftingMode) => void;
  onGenerateCoverLetter: (options: {
    length: CoverLetterLength;
    personalNote: string;
    tweakInstruction?: string;
    previousLetter?: string;
    modeOverride?: DraftingMode;
  }) => void;
  onAddFactAndRerun: (factLine: string) => void;
  onRerunAudit: () => void;
}

type SelectedRef =
  | { kind: 'summary' }
  | { kind: 'bullet'; expId: string; bulletId: string };

type RequirementsSubView = 'extract' | 'map';

export function ReviewView({
  draft,
  activeTab,
  draftingMode,
  aiEnabled = true,
  isGeneratingLetter,
  isRetryingWithNote,
  isRunningAudit,
  letterError,
  auditError,
  onTabChange,
  onBackToEditor,
  onUpdateDraft,
  onDraftingModeChange,
  onGenerateCoverLetter,
  onAddFactAndRerun,
  onRerunAudit,
}: ReviewViewProps) {
  const [selected, setSelected] = useState<SelectedRef | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [reqSubView, setReqSubView] = useState<RequirementsSubView>('map');
  const [matchFilter, setMatchFilter] = useState<'all' | 'direct' | 'adjacent' | 'gap'>('all');
  const [resumeMode, setResumeMode] = useState<'structured' | 'live'>(() =>
    draft.customRichHtml ? 'live' : 'structured'
  );
  const [richResetNonce, setRichResetNonce] = useState(0);
  const [richSeedHtml, setRichSeedHtml] = useState<string>(() =>
    draft.customRichHtml || formatResumeAsRichHtml(draft)
  );

  // Gap quick-add state
  const [extraFact, setExtraFact] = useState('');

  // Cover letter compose/rewrite state
  const [letterLength, setLetterLength] = useState<CoverLetterLength>(
    draft.coverLetter?.length ?? 'short'
  );
  const [letterNote, setLetterNote] = useState(
    draft.coverLetter?.personalNote ?? ''
  );
  const [tweakText, setTweakText] = useState('');
  const [letterViewMode, setLetterViewMode] = useState<'preview' | 'edit'>('preview');
  const [groupBullets, setGroupBullets] = useState(true);

  const hasCategoriesInDraft = useMemo(() => {
    return draft.experience.some((exp) =>
      exp.bullets.some((b) => b.category && b.category.trim().length > 0)
    );
  }, [draft.experience]);

  const scannableLetterText = useMemo(
    () => formatCoverLetterScannable(draft.coverLetter?.text || ''),
    [draft.coverLetter?.text]
  );

  const needsBulletFormat = Boolean(
    draft.coverLetter &&
      draft.coverLetter.text.replace(/\r\n/g, '\n').trim() !== scannableLetterText.trim()
  );

  const extractedReqs = draft.extractedRequirements ?? [];
  const mappings = draft.requirementMappings ?? [];
  const auditFindings = draft.audit?.findings ?? [];
  const highAuditCount = auditFindings.filter((f) => f.severity === 'high').length;

  const stats = useMemo(() => {
    const direct = mappings.filter((m) => m.matchType === 'direct').length;
    const adjacent = mappings.filter((m) => m.matchType === 'adjacent').length;
    const gap = mappings.filter((m) => m.matchType === 'gap').length;

    let totalChanged = draft.summary.changed ? 1 : 0;
    let activeEdits = draft.summary.changed && !draft.summary.useOriginal ? 1 : 0;

    for (const exp of draft.experience) {
      for (const b of exp.bullets) {
        if (b.changed) {
          totalChanged++;
          if (!b.useOriginal) activeEdits++;
        }
      }
    }

    return {
      totalMapped: mappings.length,
      direct,
      adjacent,
      gap,
      totalChanged,
      activeEdits,
      auditCount: auditFindings.length,
    };
  }, [draft, mappings, auditFindings.length]);

  const metrics = useMemo(() => computeMatchMetrics(draft), [draft]);

  const filteredMappings = useMemo(() => {
    if (matchFilter === 'all') return mappings;
    return mappings.filter((m) => m.matchType === matchFilter);
  }, [mappings, matchFilter]);

  const changedItems = useMemo(() => {
    const items: Array<{
      key: string;
      sectionLabel: string;
      original: string;
      tailored: string;
      reason: string;
      sourceQuote: string;
      useOriginal: boolean;
      ref: SelectedRef;
    }> = [];

    if (draft.summary.changed) {
      items.push({
        key: 'summary',
        sectionLabel: 'Summary',
        original: draft.summary.original || '(Added summary from master resume lines)',
        tailored: draft.summary.tailored,
        reason: draft.summary.reason,
        sourceQuote: draft.summary.sourceQuote,
        useOriginal: Boolean(draft.summary.useOriginal),
        ref: { kind: 'summary' },
      });
    }

    for (const exp of draft.experience) {
      const label = [exp.role, exp.company].filter(Boolean).join(' · ');
      for (const b of exp.bullets) {
        if (!b.changed) continue;
        items.push({
          key: `${exp.id}:${b.id}`,
          sectionLabel: label || 'Experience',
          original: b.original,
          tailored: b.tailored,
          reason: b.reason,
          sourceQuote: b.sourceQuote,
          useOriginal: Boolean(b.useOriginal),
          ref: { kind: 'bullet', expId: exp.id, bulletId: b.id },
        });
      }
    }

    return items;
  }, [draft]);

  const selectedData = useMemo(() => {
    if (!selected) return null;
    if (selected.kind === 'summary') {
      return {
        label: 'Summary',
        original: draft.summary.original,
        tailored: draft.summary.tailored,
        sourceQuote: draft.summary.sourceQuote,
        reason: draft.summary.reason,
        changed: draft.summary.changed,
        useOriginal: Boolean(draft.summary.useOriginal),
        activeText: getActiveSummary(draft),
      };
    }
    const exp = draft.experience.find((e) => e.id === selected.expId);
    const bullet = exp?.bullets.find((b) => b.id === selected.bulletId);
    if (!exp || !bullet) return null;
    return {
      label: [exp.role, exp.company].filter(Boolean).join(' · ') || 'Experience',
      original: bullet.original,
      tailored: bullet.tailored,
      sourceQuote: bullet.sourceQuote,
      reason: bullet.reason,
      changed: bullet.changed,
      useOriginal: Boolean(bullet.useOriginal),
      activeText: getActiveBulletText(bullet),
      jdRequirement: bullet.jdRequirement,
      category: bullet.category,
    };
  }, [draft, selected]);

  function flashCopy(key: string) {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      flashCopy(key);
    } catch {
      // Clipboard blocked
    }
  }

  function handleCopyRequirementsMarkdown() {
    if (reqSubView === 'extract') {
      const header = '| Requirement | Type | Times it appears | Source sentence |\n| --- | --- | --- | --- |';
      const rows = extractedReqs.map(
        (r) =>
          `| ${r.requirement.replace(/\|/g, '\\|')} | ${r.type} | ${r.count} | ${r.sourceSentence.replace(/\|/g, '\\|')} |`
      );
      void copyText('req-md', [header, ...rows].join('\n'));
    } else {
      const header = '| Requirement | Evidence | Match type | Where it goes |\n| --- | --- | --- | --- |';
      const rows = mappings.map(
        (m) =>
          `| ${m.requirement.replace(/\|/g, '\\|')} | ${(m.evidence || 'none').replace(/\|/g, '\\|')} | ${m.matchType} | ${m.placement.replace(/\|/g, '\\|')} |`
      );
      void copyText('req-md', [header, ...rows].join('\n'));
    }
  }

  function handleCopyAuditMarkdown() {
    if (!draft.audit) return;
    if (draft.audit.findings.length === 0) {
      const lines = [
        'No unsupported claims found.',
        '',
        'Five changes examined most closely:',
        ...draft.audit.examinedChanges.map((c) => `- ${c}`),
      ];
      void copyText('audit-md', lines.join('\n'));
      return;
    }
    const header = '| Tailored text | Closest master text | Problem | Severity |\n| --- | --- | --- | --- |';
    const rows = draft.audit.findings.map(
      (f) =>
        `| ${f.tailoredText.replace(/\|/g, '\\|')} | ${f.closestMasterText.replace(/\|/g, '\\|')} | ${f.problem} | ${f.severity} |`
    );
    void copyText('audit-md', [header, ...rows].join('\n'));
  }

  function handleDownload(format: 'txt' | 'md') {
    const base = slugifyFilename(
      `${draft.candidate.name || 'resume'}-${draft.detectedCompany || draft.detectedJobTitle}`
    );
    if (activeTab === 'letter' && draft.coverLetter) {
      downloadTextFile(`${base}-cover-letter.txt`, draft.coverLetter.text);
    } else if (format === 'md') {
      downloadTextFile(`${base}-resume.md`, formatResumeAsMarkdown(draft), 'text/markdown;charset=utf-8');
    } else {
      downloadTextFile(`${base}-resume.txt`, formatResumeAsText(draft));
    }
    setDownloadMenuOpen(false);
  }

  function toggleUseOriginal(ref: SelectedRef, useOriginal: boolean) {
    if (ref.kind === 'summary') {
      onUpdateDraft({
        ...draft,
        summary: { ...draft.summary, useOriginal },
      });
      return;
    }
    onUpdateDraft({
      ...draft,
      experience: draft.experience.map((exp) =>
        exp.id !== ref.expId
          ? exp
          : {
              ...exp,
              bullets: exp.bullets.map((b) =>
                b.id !== ref.bulletId ? b : { ...b, useOriginal }
              ),
            }
      ),
    });
  }

  function updateActiveText(ref: SelectedRef, value: string) {
    if (ref.kind === 'summary') {
      onUpdateDraft({
        ...draft,
        summary: draft.summary.useOriginal
          ? { ...draft.summary, original: value }
          : { ...draft.summary, tailored: value },
      });
      return;
    }
    onUpdateDraft({
      ...draft,
      experience: draft.experience.map((exp) =>
        exp.id !== ref.expId
          ? exp
          : {
              ...exp,
              bullets: exp.bullets.map((b: TailoredBullet) =>
                b.id !== ref.bulletId
                  ? b
                  : b.useOriginal
                    ? { ...b, original: value }
                    : { ...b, tailored: value }
              ),
            }
      ),
    });
  }

  function setAllEdits(useOriginal: boolean) {
    onUpdateDraft({
      ...draft,
      summary: { ...draft.summary, useOriginal },
      experience: draft.experience.map((exp) => ({
        ...exp,
        bullets: exp.bullets.map((b) => ({ ...b, useOriginal })),
      })),
    });
  }

  function updateCoverLetterText(text: string) {
    if (!draft.coverLetter) return;
    onUpdateDraft({
      ...draft,
      coverLetter: { ...draft.coverLetter, text },
    });
  }

  function handleAddFactSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = extraFact.trim();
    if (!cleaned) return;
    setExtraFact('');
    onAddFactAndRerun(cleaned);
  }

  const groupedSkills = useMemo(() => {
    const map = new Map<string, typeof draft.skills>();
    for (const s of draft.skills) {
      const cat = s.category.trim() || 'Skills';
      const list = map.get(cat) ?? [];
      list.push(s);
      map.set(cat, list);
    }
    return Array.from(map.entries());
  }, [draft.skills]);

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Top toolbar (hidden on print) */}
      <div className="no-print mb-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onBackToEditor}
              className="mb-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to inputs
            </button>
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]">
              {draft.detectedJobTitle || 'Open Role'}
              {draft.detectedCompany ? (
                <span className="font-normal text-ink-muted"> · {draft.detectedCompany}</span>
              ) : null}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft tabular-nums">
              {stats.totalMapped > 0 && (
                <span>
                  {stats.direct} direct · {stats.adjacent} adjacent · {stats.gap} gap{stats.gap === 1 ? '' : 's'}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {stats.activeEdits} of {stats.totalChanged} edits active
              </span>
              {draft.audit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={stats.auditCount > 0 ? 'text-gap' : 'text-ok'}>
                    {stats.auditCount === 0
                      ? 'Audit passed'
                      : `${stats.auditCount} audit flag${stats.auditCount === 1 ? '' : 's'}${highAuditCount > 0 ? ` (${highAuditCount} high)` : ''}`}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {draft.draftingMode === 'ai'
                  ? 'Pure AI (4 calls)'
                  : draft.draftingMode === 'hybrid'
                    ? 'Hybrid AI polish'
                    : 'No AI · 0 tokens'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                activeTab === 'letter' && draft.coverLetter
                  ? void copyText('letter', draft.coverLetter.text)
                  : void copyText('resume', formatResumeAsText(draft))
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle whitespace-nowrap shrink-0"
            >
              {(copiedKey === 'resume' && activeTab !== 'letter') ||
              (copiedKey === 'letter' && activeTab === 'letter') ? (
                <>
                  <Check className="h-3.5 w-3.5 text-accent" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  {activeTab === 'letter' ? 'Copy letter' : 'Copy text'}
                </>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setDownloadMenuOpen((open) => !open)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
              {downloadMenuOpen && (
                <div className="absolute right-0 z-20 mt-1.5 w-48 rounded-md border border-line bg-surface py-1 shadow-sm">
                  {activeTab === 'letter' && draft.coverLetter ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          downloadCoverLetterPdf(draft);
                          setDownloadMenuOpen(false);
                        }}
                        className="block w-full cursor-pointer px-3 py-2 text-left text-xs font-medium text-ink hover:bg-subtle"
                      >
                        Cover letter (.pdf)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload('txt')}
                        className="block w-full cursor-pointer px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                      >
                        Cover letter (.txt)
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          downloadResumePdf(draft);
                          setDownloadMenuOpen(false);
                        }}
                        className="block w-full cursor-pointer px-3 py-2 text-left text-xs font-medium text-ink hover:bg-subtle"
                      >
                        Resume (.pdf)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload('txt')}
                        className="block w-full cursor-pointer px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                      >
                        Plain text (.txt)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload('md')}
                        className="block w-full cursor-pointer px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                      >
                        Markdown (.md)
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setDownloadMenuOpen(false);
                if (activeTab === 'letter' && draft.coverLetter) {
                  downloadCoverLetterPdf(draft);
                } else {
                  downloadResumePdf(draft);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>

            <button
              type="button"
              onClick={() => {
                setDownloadMenuOpen(false);
                window.print();
              }}
              aria-label="Print resume"
              title="Print via browser dialog"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>

        {/* Before & After match metrics (live, deterministic) */}
        <MatchMetricsStrip metrics={metrics} />

        {/* Interactive segmented tab strip */}
        <div
          className="mt-5 flex items-center gap-1 overflow-x-auto border-b border-line"
          role="tablist"
          aria-label="Draft views"
        >
          {(
            [
              { id: 'resume', label: 'Resume' },
              {
                id: 'requirements',
                label:
                  extractedReqs.length > 0
                    ? `Requirements (${extractedReqs.length})`
                    : 'Requirements',
              },
              { id: 'changes', label: `Changes (${stats.totalChanged})` },
              {
                id: 'audit',
                label:
                  draft.audit && stats.auditCount > 0
                    ? `Audit (${stats.auditCount})`
                    : 'Audit',
              },
              {
                id: 'letter',
                label: draft.coverLetter ? 'Cover letter' : 'Write cover letter',
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              onClick={() => {
                onTabChange(tab.id);
                setDownloadMenuOpen(false);
              }}
              className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === tab.id
                  ? 'border-accent text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: RESUME */}
      {activeTab === 'resume' && (
        <div className="space-y-4">
          {/* Mode toggle bar (hidden on print) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-md bg-subtle p-0.5" role="group" aria-label="Resume view mode">
                <button
                  type="button"
                  onClick={() => setResumeMode('structured')}
                  className={`cursor-pointer rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    resumeMode === 'structured'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Source review
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const seed = draft.customRichHtml || formatResumeAsRichHtml(draft);
                    setRichSeedHtml(seed);
                    setRichResetNonce((n) => n + 1);
                    setResumeMode('live');
                  }}
                  className={`cursor-pointer rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    resumeMode === 'live'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Edit live
                </button>
              </div>

              {resumeMode === 'structured' && (
                <div className="inline-flex rounded-md bg-subtle p-0.5" role="group" aria-label="Top section order">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDraft({
                        ...draft,
                        sectionOrder: 'skills-first',
                      })
                    }
                    className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      getSectionOrder(draft) === 'skills-first'
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Skills first
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDraft({
                        ...draft,
                        sectionOrder: 'summary-first',
                      })
                    }
                    className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      getSectionOrder(draft) === 'summary-first'
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Summary first
                  </button>
                </div>
              )}
            </div>

            {resumeMode === 'structured' && draft.customRichHtml && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span>Live edits saved. Copy, Download, and Audit use your live version.</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDraft({
                      ...draft,
                      customRichHtml: null,
                      customRichText: null,
                    })
                  }
                  className="cursor-pointer font-medium text-ink underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Discard live edits
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1fr_340px]">
          {resumeMode === 'live' ? (
            <RichResumeEditor
              key={`${draft.id}-${richResetNonce}`}
              initialHtml={richSeedHtml}
              onChange={(html, plainText) => {
                onUpdateDraft({
                  ...draft,
                  customRichHtml: html,
                  customRichText: plainText,
                });
              }}
              onResetFromStructured={() => {
                const fresh = formatResumeAsRichHtml(draft);
                setRichSeedHtml(fresh);
                setRichResetNonce((n) => n + 1);
                onUpdateDraft({
                  ...draft,
                  customRichHtml: null,
                  customRichText: null,
                });
              }}
            />
          ) : (
          <article className="paper-sheet print-sheet rounded-lg p-7 sm:p-10 lg:p-12">
            <header className="border-b border-ink/20 pb-4">
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                {draft.candidate.name || 'Your Name'}
              </h2>
              {draft.candidate.contactLine && (
                <p className="mt-1.5 text-sm text-ink-muted">
                  {draft.candidate.contactLine}
                </p>
              )}
            </header>

            {(() => {
              const skillsNode = groupedSkills.length > 0 && (
                <section key="skills" className="mt-6 print-break-inside-avoid">
                  <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                    Skills
                  </h3>
                  <div className="mt-2 space-y-1.5 text-[14px] leading-relaxed text-ink">
                    {groupedSkills.length === 1 ? (
                      <p>
                        {groupedSkills[0][1].map((s, idx) => (
                          <span key={`${s.name}-${idx}`}>
                            {idx > 0 ? ', ' : ''}
                            <span className={s.matchedJd ? 'font-medium' : ''}>{s.name}</span>
                          </span>
                        ))}
                      </p>
                    ) : (
                      groupedSkills.map(([category, items]) => (
                        <p key={category}>
                          <span className="font-semibold text-ink">{category}: </span>
                          {items.map((s, idx) => (
                            <span key={`${s.name}-${idx}`}>
                              {idx > 0 ? ', ' : ''}
                              <span className={s.matchedJd ? 'font-medium' : ''}>{s.name}</span>
                            </span>
                          ))}
                        </p>
                      ))
                    )}
                  </div>
                </section>
              );

              const summaryNode = getActiveSummary(draft).trim() && (
                <section key="summary" className="mt-6 print-break-inside-avoid">
                  <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                    Professional Summary
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSelected({ kind: 'summary' })}
                    className={`mt-2 block w-full cursor-pointer rounded-sm px-2 py-1 text-left text-[14.5px] leading-[1.6] text-ink transition-colors print:bg-transparent print:p-0 ${
                      selected?.kind === 'summary'
                        ? 'bg-accent-tint'
                        : draft.summary.changed && !draft.summary.useOriginal
                          ? 'bg-accent-tint/55 hover:bg-accent-tint'
                          : 'hover:bg-subtle/70'
                    }`}
                  >
                    {getActiveSummary(draft)}
                  </button>
                </section>
              );

              return getSectionOrder(draft) === 'skills-first'
                ? [skillsNode, summaryNode]
                : [summaryNode, skillsNode];
            })()}

            {draft.experience.length > 0 && (
              <section className="mt-7">
                <div className="flex items-center justify-between border-b border-line pb-1.5">
                  <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                    Professional Experience
                  </h3>
                  {hasCategoriesInDraft && (
                    <button
                      type="button"
                      onClick={() => setGroupBullets(!groupBullets)}
                      className="no-print cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-subtle hover:text-ink transition-colors"
                      title="Toggle between grouped category clusters and a flat list"
                    >
                      {groupBullets ? 'Grouped by category' : 'Show flat list'}
                    </button>
                  )}
                </div>
                <div className="mt-3.5 space-y-6">
                  {draft.experience.map((exp) => {
                    const groups = groupBullets
                      ? groupBulletsByCategory(exp.bullets)
                      : [{ category: '', bullets: exp.bullets }];

                    return (
                      <div key={exp.id} className="print-break-inside-avoid">
                        <div className="flex flex-col justify-between gap-0.5 sm:flex-row sm:items-baseline">
                          <h4 className="text-[15px] font-semibold text-ink">
                            {exp.role}
                            {exp.company ? (
                              <span className="font-normal text-ink-muted"> — {exp.company}</span>
                            ) : null}
                          </h4>
                          <span className="text-xs text-ink-soft tabular-nums whitespace-nowrap shrink-0">
                            {[exp.location, exp.dates].filter(Boolean).join(' · ')}
                          </span>
                        </div>

                        {groups.map((grp, gIdx) => (
                          <div key={gIdx} className={gIdx > 0 ? 'mt-3.5' : 'mt-2'}>
                            {grp.category && groups.length > 1 && (
                              <div className="mb-1.5 flex items-center gap-2">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                                  {grp.category}
                                </span>
                                <span className="h-[1px] flex-1 bg-line/60" />
                              </div>
                            )}

                            <ul className="space-y-2 print:space-y-1.5">
                              {grp.bullets.map((bullet) => {
                                const isSelected =
                                  selected?.kind === 'bullet' &&
                                  selected.expId === exp.id &&
                                  selected.bulletId === bullet.id;
                                const isEditedActive = bullet.changed && !bullet.useOriginal;
                                return (
                                  <li
                                    key={bullet.id}
                                    className="flex items-start gap-2.5 text-[14px] leading-[1.55] text-ink"
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="flex h-[1.55em] w-2 shrink-0 items-center justify-center pt-[2px] print:pt-0"
                                    >
                                      <span className="h-[4px] w-[4px] rounded-full bg-ink/65" />
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelected({
                                          kind: 'bullet',
                                          expId: exp.id,
                                          bulletId: bullet.id,
                                        })
                                      }
                                      className={`block min-w-0 flex-1 cursor-pointer rounded-sm px-2 py-0.5 text-left transition-colors print:bg-transparent print:p-0 ${
                                        isSelected
                                          ? 'bg-accent-tint'
                                          : isEditedActive
                                            ? 'bg-accent-tint/55 hover:bg-accent-tint'
                                            : 'hover:bg-subtle/70'
                                      }`}
                                    >
                                      {getActiveBulletText(bullet)}
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {(() => {
              const edAndCerts = getCombinedEducationAndCertifications(draft);
              if (edAndCerts.length === 0) return null;
              return (
                <section className="mt-7 print-break-inside-avoid">
                  <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                    Education &amp; Certifications
                  </h3>
                  <ul className="mt-2 space-y-1 text-[14px] leading-relaxed text-ink">
                    {edAndCerts.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                </section>
              );
            })()}

            {getNonCertificationSections(draft).map((sec, idx) => (
              <section key={`${sec.heading}-${idx}`} className="mt-7 print-break-inside-avoid">
                <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                  {sec.heading}
                </h3>
                <ul className="mt-2.5 space-y-1.5 text-[14px] leading-[1.55] text-ink">
                  {sec.items.map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-[1.55em] w-2 shrink-0 items-center justify-center"
                      >
                        <span className="h-[4px] w-[4px] rounded-full bg-ink/65" />
                      </span>
                      <span className="min-w-0 flex-1">{stripLeadingBullet(item)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </article>
          )}

          {/* Right Rail: Source Check & Audit summary */}
          <aside className="no-print lg:sticky lg:top-20 space-y-5">
            {draft.audit && stats.auditCount > 0 && (
              <div className="rounded-md border border-gap/25 bg-gap-tint p-3.5">
                <p className="text-xs font-medium text-gap">
                  Audit flagged {stats.auditCount} {stats.auditCount === 1 ? 'item' : 'items'} to double-check
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Review the Audit tab before sending this resume.
                </p>
                <button
                  type="button"
                  onClick={() => onTabChange('audit')}
                  className="mt-2 cursor-pointer text-xs font-medium text-gap underline underline-offset-2"
                >
                  Open audit table
                </button>
              </div>
            )}

            {resumeMode === 'structured' && selected && selectedData ? (
              <div>
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
                  <h3 className="text-sm font-semibold text-ink">Source check</h3>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="cursor-pointer text-xs text-ink-muted hover:text-ink"
                  >
                    Done
                  </button>
                </div>

                <div className="mt-4 space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-medium text-ink-soft">{selectedData.label}</p>
                    {selectedData.category && (
                      <span className="rounded bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                        {selectedData.category}
                      </span>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="inline-edit-box"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      {selectedData.useOriginal
                        ? 'Current line (using your original)'
                        : 'Current line (edit freely)'}
                    </label>
                    <textarea
                      id="inline-edit-box"
                      rows={4}
                      value={selectedData.activeText}
                      onChange={(e) => updateActiveText(selected, e.target.value)}
                      className="w-full rounded-md border border-line bg-surface p-3 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
                    />
                  </div>

                  {selectedData.changed && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleUseOriginal(selected, false)}
                        className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          !selectedData.useOriginal
                            ? 'bg-accent text-white'
                            : 'border border-line-strong bg-surface text-ink hover:bg-subtle'
                        }`}
                      >
                        Keep rewrite
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleUseOriginal(selected, true)}
                        className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          selectedData.useOriginal
                            ? 'bg-ink text-white'
                            : 'border border-line-strong bg-surface text-ink hover:bg-subtle'
                        }`}
                      >
                        Use original
                      </button>
                    </div>
                  )}

                  {selectedData.reason && (
                    <div className="border-t border-line pt-3">
                      <p className="text-xs font-medium text-ink-muted">Changed</p>
                      <p className="mt-1 text-sm leading-relaxed text-ink">
                        {selectedData.reason}
                      </p>
                    </div>
                  )}

                  <div className="border-t border-line pt-3">
                    <p className="text-xs font-medium text-ink-muted">
                      Original from master resume
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                      {selectedData.sourceQuote || selectedData.original || 'Same as original text.'}
                    </p>
                  </div>
                </div>
              </div>
            ) : resumeMode === 'live' ? (
              <div className="space-y-4">
                <div className="pb-3 border-b border-line">
                  <h3 className="text-sm font-semibold text-ink">Live editing</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Click anywhere on the sheet to type, format headings, adjust bullets, or reorder lines. Changes save automatically and are used when you copy, download, or print.
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    disabled={isRunningAudit}
                    onClick={onRerunAudit}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-50"
                  >
                    {isRunningAudit ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Checking against master...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Re-run audit on live draft
                      </>
                    )}
                  </button>
                  {auditError && (
                    <p role="alert" className="mt-2 rounded bg-gap-tint px-2.5 py-1.5 text-xs text-gap">
                      {auditError}
                    </p>
                  )}
                </div>

                <div className="border-t border-line pt-4">
                  <p className="text-xs leading-relaxed text-ink-soft">
                    Want to verify a specific bullet against your original wording? Switch back to{' '}
                    <button
                      type="button"
                      onClick={() => setResumeMode('structured')}
                      className="cursor-pointer font-medium text-ink underline underline-offset-2"
                    >
                      Source review
                    </button>
                    .
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <div className="pb-3 border-b border-line">
                  <h3 className="text-sm font-semibold text-ink">Check any line</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Lightly shaded lines were rewritten. Click any summary or bullet on the page to compare it against your master resume or edit it directly.
                  </p>
                </div>

                {mappings.length > 0 && (
                  <div className="mt-5">
                    <div className="flex items-baseline justify-between">
                      <h4 className="text-xs font-semibold text-ink">Mapped requirements</h4>
                      <button
                        type="button"
                        onClick={() => onTabChange('requirements')}
                        className="cursor-pointer text-xs text-accent hover:underline"
                      >
                        Full tables
                      </button>
                    </div>
                    <ul className="mt-2.5 divide-y divide-line">
                      {mappings.slice(0, 12).map((m) => (
                        <li key={m.id} className="py-2">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs leading-snug text-ink">
                              {m.requirement}
                            </span>
                            <span
                              className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                                m.matchType === 'direct'
                                  ? 'text-ok'
                                  : m.matchType === 'adjacent'
                                    ? 'text-partial'
                                    : 'text-gap'
                              }`}
                            >
                              {m.matchType === 'direct'
                                ? 'Direct'
                                : m.matchType === 'adjacent'
                                  ? 'Adjacent'
                                  : 'Gap'}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {draft.unplacedNotes.trim() && (
                  <div className="mt-5 border-t border-line pt-4">
                    <h4 className="text-xs font-semibold text-ink">Left out of layout</h4>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {draft.unplacedNotes}
                    </p>
                  </div>
                )}
              </div>
            )}
          </aside>
          </div>
        </div>
      )}

      {/* TAB 2: REQUIREMENTS (PROMPT 1 EXTRACT + PROMPT 2 MAPPING TABLES) */}
      {activeTab === 'requirements' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex rounded-md bg-subtle p-0.5" role="group" aria-label="Requirements table view">
              <button
                type="button"
                onClick={() => setReqSubView('map')}
                className={`cursor-pointer rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  reqSubView === 'map'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                2. Resume mapping ({mappings.length})
              </button>
              <button
                type="button"
                onClick={() => setReqSubView('extract')}
                className={`cursor-pointer rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  reqSubView === 'extract'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                1. Posting requirements ({extractedReqs.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {reqSubView === 'map' && (
                <div className="flex items-center gap-1 text-xs" role="group" aria-label="Filter by match type">
                  {(['all', 'direct', 'adjacent', 'gap'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setMatchFilter(f)}
                      className={`cursor-pointer rounded px-2.5 py-1 font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                        matchFilter === f
                          ? 'bg-ink text-white'
                          : 'text-ink-muted hover:bg-subtle hover:text-ink'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleCopyRequirementsMarkdown}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle whitespace-nowrap shrink-0"
              >
                {copiedKey === 'req-md' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-accent" />
                    Copied table
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Markdown
                  </>
                )}
              </button>
            </div>
          </div>

          {reqSubView === 'extract' ? (
            <div className="paper-sheet overflow-x-auto rounded-lg">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs font-medium text-ink-soft">
                    <th className="px-4 py-3 w-[28%]">Requirement (verbatim)</th>
                    <th className="px-4 py-3 w-[14%]">Type</th>
                    <th className="px-4 py-3 w-[10%] text-right">Appears</th>
                    <th className="px-4 py-3 w-[48%]">Sentence from posting</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {extractedReqs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-ink-muted">
                        No extracted requirements table saved on this draft.
                      </td>
                    </tr>
                  ) : (
                    extractedReqs.map((r) => (
                      <tr key={r.id} className="align-top">
                        <td className="px-4 py-3.5 font-medium text-ink">
                          “{r.requirement}”
                        </td>
                        <td className="px-4 py-3.5 text-xs text-ink-muted capitalize whitespace-nowrap">
                          {r.type}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs text-ink tabular-nums">
                          {r.count}×
                        </td>
                        <td className="px-4 py-3.5 text-xs leading-relaxed text-ink-muted">
                          “{r.sourceSentence}”
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="paper-sheet overflow-x-auto rounded-lg">
                <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs font-medium text-ink-soft">
                      <th className="px-4 py-3 w-[24%]">Requirement</th>
                      <th className="px-4 py-3 w-[38%]">Evidence (quoted from resume)</th>
                      <th className="px-4 py-3 w-[14%]">Match type</th>
                      <th className="px-4 py-3 w-[24%]">Where it goes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredMappings.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-sm text-ink-muted">
                          No rows match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredMappings.map((m) => (
                        <tr key={m.id} className="align-top">
                          <td className="px-4 py-3.5 font-medium text-ink">
                            {m.requirement}
                          </td>
                          <td className="px-4 py-3.5 text-xs leading-relaxed text-ink-muted">
                            {m.evidence ? (
                              <span>“{m.evidence}”</span>
                            ) : (
                              <span className="text-ink-soft">None in master resume</span>
                            )}
                            {m.matchNote && (
                              <p className="mt-1 text-[11px] text-ink-soft">{m.matchNote}</p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap">
                            <span
                              className={
                                m.matchType === 'direct'
                                  ? 'text-ok'
                                  : m.matchType === 'adjacent'
                                    ? 'text-partial'
                                    : 'text-gap'
                              }
                            >
                              {m.matchType === 'direct'
                                ? 'Direct'
                                : m.matchType === 'adjacent'
                                  ? 'Adjacent'
                                  : 'Gap'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-ink-muted">
                            {m.placement}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <form onSubmit={handleAddFactSubmit} className="paper-sheet rounded-lg p-5 sm:p-6">
                <label htmlFor="add-real-fact" className="block text-sm font-medium text-ink">
                  Leave something out by accident? Add a real line from your background.
                </label>
                <p className="mt-0.5 text-xs text-ink-soft">
                  Gaps are never invented. If you actually have that experience, add it below and re-run all four steps.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="add-real-fact"
                    type="text"
                    value={extraFact}
                    onChange={(e) => setExtraFact(e.target.value)}
                    placeholder="e.g. Built monthly inventory reports in PostgreSQL at Harbor Logistics (2022–2024)"
                    className="flex-1 rounded-md border border-line bg-canvas/40 px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus:border-accent focus:bg-surface focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!extraFact.trim() || isRetryingWithNote}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isRetryingWithNote ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Re-running...
                      </>
                    ) : (
                      'Add and re-run'
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CHANGES (PROMPT 3: ORIGINAL / REWRITE / CHANGED) */}
      {activeTab === 'changes' && (
        <div className="max-w-[1060px]">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">
              Every rewritten line compared against your original wording. Numbers, dates, tools, titles, and seniority words stay exact.
            </p>
            {changedItems.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllEdits(false)}
                  className="cursor-pointer rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle whitespace-nowrap shrink-0"
                >
                  Keep all rewrites
                </button>
                <button
                  type="button"
                  onClick={() => setAllEdits(true)}
                  className="cursor-pointer rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle whitespace-nowrap shrink-0"
                >
                  Revert all to original
                </button>
              </div>
            )}
          </div>

          {changedItems.length === 0 ? (
            <div className="paper-sheet rounded-lg p-8 text-center text-sm text-ink-muted">
              Your original wording already fit this posting well, so no bullets needed rewriting.
            </div>
          ) : (
            <div className="paper-sheet divide-y divide-line rounded-lg">
              {changedItems.map((item) => (
                <div key={item.key} className="p-5 sm:p-6">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-medium text-ink-soft">
                      {item.sectionLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleUseOriginal(item.ref, !item.useOriginal)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-subtle whitespace-nowrap shrink-0"
                    >
                      {item.useOriginal ? (
                        'Use rewrite'
                      ) : (
                        <>
                          <RotateCcw className="h-3 w-3" />
                          Revert to original
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-3 text-sm leading-relaxed">
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-[96px_1fr]">
                      <span className="text-[11px] font-medium text-ink-soft pt-0.5">
                        ORIGINAL {item.useOriginal ? '· active' : ''}
                      </span>
                      <p className={item.useOriginal ? 'text-ink font-medium' : 'text-ink-muted'}>
                        {item.original}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-[96px_1fr]">
                      <span className="text-[11px] font-medium text-accent pt-0.5">
                        REWRITE {!item.useOriginal ? '· active' : ''}
                      </span>
                      <p className={!item.useOriginal ? 'text-ink' : 'text-ink-soft line-through'}>
                        {item.tailored}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-[96px_1fr]">
                      <span className="text-[11px] font-medium text-ink-soft pt-0.5">
                        CHANGED
                      </span>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {item.reason}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {draft.omittedItems && draft.omittedItems.length > 0 && (
            <div className="paper-sheet mt-6 rounded-lg p-5 sm:p-6">
              <h3 className="text-sm font-semibold text-ink">
                Trimmed from master resume ({draft.omittedItems.length})
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Left out to keep this draft focused on the job description and within 2–3 pages. Nothing was deleted from your master resume.
              </p>
              <ul className="mt-4 divide-y divide-line">
                {draft.omittedItems.map((item, idx) => (
                  <li key={idx} className="py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-ink-soft">{item.section}</span>
                      <span className="text-[11px] text-ink-soft">{item.reason}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                      {stripLeadingBullet(item.text)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AUDIT (PROMPT 4 SELF-CHECK TABLE) */}
      {activeTab === 'audit' && (
        <div className="max-w-[1060px] space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-2xl text-sm text-ink-muted">
              Checks every number, percentage, duration, tool, employer, title, date range, degree, and seniority word in the active tailored draft against your master resume.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              {draft.audit && (
                <button
                  type="button"
                  onClick={handleCopyAuditMarkdown}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'audit-md' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-accent" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Markdown
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                disabled={isRunningAudit}
                onClick={onRerunAudit}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isRunningAudit ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Auditing...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Re-run audit
                  </>
                )}
              </button>
            </div>
          </div>

          {auditError && (
            <p role="alert" className="rounded-md bg-gap-tint px-4 py-3 text-sm text-gap">
              {auditError}
            </p>
          )}

          {!draft.audit ? (
            <div className="paper-sheet rounded-lg p-8 text-center">
              <p className="text-sm text-ink-muted">
                No audit report yet for this draft. Run the audit to check every claim against your master resume.
              </p>
            </div>
          ) : draft.audit.findings.length === 0 ? (
            <div className="paper-sheet rounded-lg p-6 sm:p-8">
              <h2 className="text-base font-semibold text-ok">
                No unsupported claims found
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Every number, tool, title, date, degree, and seniority word checked out against your master resume.
              </p>

              {draft.audit.examinedChanges.length > 0 && (
                <div className="mt-5 border-t border-line pt-4">
                  <h3 className="text-xs font-semibold text-ink">
                    Changes examined most closely
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-sm leading-relaxed text-ink-muted">
                    {draft.audit.examinedChanges.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="flex h-[1.6em] w-2 shrink-0 items-center justify-center"
                        >
                          <span className="h-[4px] w-[4px] rounded-full bg-ink-soft" />
                        </span>
                        <span className="min-w-0 flex-1">{stripLeadingBullet(item)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="paper-sheet overflow-x-auto rounded-lg">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs font-medium text-ink-soft">
                    <th className="px-4 py-3 w-[32%]">Tailored text</th>
                    <th className="px-4 py-3 w-[30%]">Closest master text</th>
                    <th className="px-4 py-3 w-[18%]">Problem</th>
                    <th className="px-4 py-3 w-[10%]">Severity</th>
                    <th className="px-4 py-3 w-[10%]">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {draft.audit.findings.map((f) => (
                    <tr key={f.id} className="align-top">
                      <td className="px-4 py-3.5 text-xs leading-relaxed text-ink">
                        “{f.tailoredText}”
                      </td>
                      <td className="px-4 py-3.5 text-xs leading-relaxed text-ink-muted">
                        {f.closestMasterText === 'none'
                          ? 'none'
                          : `“${f.closestMasterText}”`}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-ink whitespace-nowrap">
                        {f.problem}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap">
                        <span className={f.severity === 'high' ? 'text-gap' : 'text-partial'}>
                          {f.severity === 'high' ? 'High' : 'Low'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs leading-relaxed text-ink-muted">
                        {f.note}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: COVER LETTER */}
      {activeTab === 'letter' && (
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1fr_320px]">
          {draft.coverLetter ? (
            <div className="paper-sheet print-sheet rounded-lg p-7 sm:p-10">
              <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <span className="text-xs text-ink-soft tabular-nums">
                  {countWords(draft.coverLetter.text)} words ·{' '}
                  {letterViewMode === 'preview' ? 'scannable formatted view' : 'editing directly'}
                </span>
                <div className="flex items-center gap-2">
                  {needsBulletFormat && (
                    <button
                      type="button"
                      onClick={() => updateCoverLetterText(scannableLetterText)}
                      className="cursor-pointer rounded border border-line-strong bg-subtle px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface transition-colors"
                    >
                      Format as bullets
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLetterViewMode(letterViewMode === 'preview' ? 'edit' : 'preview')}
                    className="cursor-pointer rounded border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-subtle transition-colors"
                  >
                    {letterViewMode === 'preview' ? 'Edit text' : 'Formatted view'}
                  </button>
                </div>
              </div>

              {letterViewMode === 'edit' ? (
                <textarea
                  value={draft.coverLetter.text}
                  onChange={(e) => updateCoverLetterText(e.target.value)}
                  rows={16}
                  aria-label="Cover letter text"
                  className="no-print w-full resize-y bg-transparent text-[15px] leading-[1.7] text-ink focus:outline-none"
                />
              ) : (
                <div className="no-print space-y-4 text-[15px] leading-[1.7] text-ink">
                  {scannableLetterText.split(/\n{2,}/).map((block, bIdx) => {
                    const lines = block.split('\n');
                    const hasBullets = lines.some((l) => /^[•◦▪‣▸►*–-]\s+/.test(l.trim()));
                    if (hasBullets) {
                      return (
                        <ul key={bIdx} className="my-3 space-y-3 pl-1">
                          {lines.map((l, lIdx) => {
                            const trimmed = l.trim();
                            if (!trimmed) return null;
                            const isB = /^[•◦▪‣▸►*–-]\s+/.test(trimmed);
                            if (isB) {
                              const bulletContent = stripLeadingBullet(trimmed).replace(
                                /\*\*([^*]+)\*\*/g,
                                '$1'
                              );
                              const topicMatch = bulletContent.match(/^([^:]{2,48}):\s+(.+)$/);
                              return (
                                <li key={lIdx} className="flex items-start gap-2.5">
                                  <span
                                    aria-hidden="true"
                                    className="flex h-[1.7em] w-2 shrink-0 items-center justify-center pt-[1px]"
                                  >
                                    <span className="h-[4.5px] w-[4.5px] rounded-full bg-ink/75" />
                                  </span>
                                  <span className="min-w-0 flex-1 leading-[1.65]">
                                    {topicMatch ? (
                                      <>
                                        <strong className="font-semibold text-ink">
                                          {topicMatch[1]}:
                                        </strong>{' '}
                                        {topicMatch[2]}
                                      </>
                                    ) : (
                                      bulletContent
                                    )}
                                  </span>
                                </li>
                              );
                            }
                            return (
                              <li key={lIdx} className="list-none">
                                <p className="leading-[1.7]">{trimmed}</p>
                              </li>
                            );
                          })}
                        </ul>
                      );
                    }
                    return (
                      <p key={bIdx} className="whitespace-pre-wrap leading-[1.7]">
                        {block}
                      </p>
                    );
                  })}
                </div>
              )}

              <div className="hidden print-only whitespace-pre-wrap text-[14px] leading-[1.65] text-ink">
                {scannableLetterText}
              </div>
            </div>
          ) : (
            <div className="paper-sheet rounded-lg p-7 sm:p-9">
              <h2 className="text-xl font-semibold tracking-tight text-ink">
                Write a cover letter for this role
              </h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-ink-muted">
                Connects key requirements from the job description to concrete justifications from your resume using short paragraphs and scannable bullet points.
              </p>

              <div className="mt-6 space-y-4">
                {aiEnabled ? (
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-ink-muted">Drafting mode</span>
                    <div className="inline-flex flex-wrap rounded-md bg-subtle p-0.5" role="group" aria-label="Cover letter drafting engine">
                      <button
                        type="button"
                        onClick={() => onDraftingModeChange('scripted')}
                        className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
                        className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          draftingMode === 'hybrid'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Hybrid AI
                      </button>
                      <button
                        type="button"
                        onClick={() => onDraftingModeChange('ai')}
                        className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          draftingMode === 'ai'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Pure AI
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">
                    Runs in <span className="font-medium text-ink">Free local mode (0 AI tokens)</span>. Remix this app in AI Studio with your own API key to enable AI modes.
                  </p>
                )}

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-ink-muted">Length</span>
                  <div className="inline-flex rounded-md bg-subtle p-0.5" role="group">
                    <button
                      type="button"
                      onClick={() => setLetterLength('short')}
                      className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        letterLength === 'short'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Short (~220 words)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLetterLength('standard')}
                      className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        letterLength === 'standard'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Standard (~340 words)
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="tab-letter-note" className="mb-1 block text-xs font-medium text-ink-muted">
                    Anything personal to include? (optional)
                  </label>
                  <input
                    id="tab-letter-note"
                    type="text"
                    value={letterNote}
                    onChange={(e) => setLetterNote(e.target.value)}
                    placeholder="e.g. Referred by Jordan Lee, or available starting next month"
                    className="w-full max-w-lg rounded-md border border-line bg-canvas/40 px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus:border-accent focus:bg-surface focus:outline-none"
                  />
                </div>

                {letterError && (
                  <p role="alert" className="rounded-md bg-gap-tint px-3 py-2 text-xs text-gap">
                    {letterError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={isGeneratingLetter}
                  onClick={() =>
                    onGenerateCoverLetter({
                      length: letterLength,
                      personalNote: letterNote,
                      modeOverride: draftingMode,
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                >
                  {isGeneratingLetter ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Writing letter...
                    </>
                  ) : draftingMode === 'scripted' ? (
                    'Write cover letter (0 tokens)'
                  ) : draftingMode === 'hybrid' ? (
                    'Write cover letter (Hybrid AI)'
                  ) : (
                    'Write cover letter (Pure AI)'
                  )}
                </button>
              </div>
            </div>
          )}

          <aside className="no-print space-y-6">
            {draft.coverLetter && (
              <>
                <div>
                  <h3 className="border-b border-line pb-2 text-sm font-semibold text-ink">
                    Facts pulled from your resume
                  </h3>
                  <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
                    {draft.coverLetter.groundedPoints.length > 0 ? (
                      draft.coverLetter.groundedPoints.map((pt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className="flex h-[1.6em] w-2 shrink-0 items-center justify-center"
                          >
                            <span className="h-[3.5px] w-[3.5px] rounded-full bg-ink-soft" />
                          </span>
                          <span className="min-w-0 flex-1">{stripLeadingBullet(pt)}</span>
                        </li>
                      ))
                    ) : (
                      <li>Strictly based on your master resume and job description.</li>
                    )}
                  </ul>
                </div>

                <div className="border-t border-line pt-5 space-y-3">
                  <h3 className="text-sm font-semibold text-ink">Rewrite this letter</h3>

                  {aiEnabled && (
                    <div className="inline-flex flex-wrap rounded-md bg-subtle p-0.5" role="group" aria-label="Rewrite mode">
                      <button
                        type="button"
                        onClick={() => onDraftingModeChange('scripted')}
                        className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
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
                        className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                          draftingMode === 'hybrid'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Hybrid AI
                      </button>
                      <button
                        type="button"
                        onClick={() => onDraftingModeChange('ai')}
                        className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                          draftingMode === 'ai'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Pure AI
                      </button>
                    </div>
                  )}

                  <div className="inline-flex rounded-md bg-subtle p-0.5" role="group">
                    <button
                      type="button"
                      onClick={() => setLetterLength('short')}
                      className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        letterLength === 'short'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Short (~220 words)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLetterLength('standard')}
                      className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        letterLength === 'standard'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Standard (~340 words)
                    </button>
                  </div>

                  <div>
                    <label htmlFor="tweak-input" className="mb-1 block text-xs text-ink-muted">
                      What should change? (optional)
                    </label>
                    <textarea
                      id="tweak-input"
                      rows={3}
                      value={tweakText}
                      onChange={(e) => setTweakText(e.target.value)}
                      placeholder="e.g. Make it shorter, or emphasize PostgreSQL & API work"
                      className="w-full rounded-md border border-line bg-surface p-2.5 text-xs leading-relaxed text-ink placeholder:text-ink-soft/75 focus:border-accent focus:outline-none"
                    />
                  </div>

                  {letterError && (
                    <p role="alert" className="rounded-md bg-gap-tint px-3 py-2 text-xs text-gap">
                      {letterError}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={isGeneratingLetter}
                    onClick={() =>
                      onGenerateCoverLetter({
                        length: letterLength,
                        personalNote: letterNote,
                        tweakInstruction: tweakText,
                        previousLetter: draft.coverLetter?.text,
                        modeOverride: draftingMode,
                      })
                    }
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-50"
                  >
                    {isGeneratingLetter ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Rewriting...
                      </>
                    ) : draftingMode === 'scripted' ? (
                      'Rewrite with No AI (0 tokens)'
                    ) : draftingMode === 'hybrid' ? (
                      'Rewrite with Hybrid AI'
                    ) : (
                      'Rewrite with Pure AI'
                    )}
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
