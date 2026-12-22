import { Trash2, ArrowUpRight } from 'lucide-react';
import type { TailoredDraft } from '../types';
import { computeMatchMetrics } from '../utils/metrics';

interface SavedViewProps {
  drafts: TailoredDraft[];
  isSignedIn: boolean;
  onOpen: (draft: TailoredDraft) => void;
  onDelete: (id: string) => void;
  onGoToEditor: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function SavedView({
  drafts,
  isSignedIn,
  onOpen,
  onDelete,
  onGoToEditor,
}: SavedViewProps) {
  return (
    <div className="mx-auto max-w-[920px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Saved drafts
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          {isSignedIn
            ? 'Past tailored versions stored privately in your account.'
            : 'Past tailored versions stored locally in this browser.'}
        </p>
      </div>

      {drafts.length === 0 ? (
        <div className="paper-sheet rounded-lg p-10 text-center">
          <p className="text-sm text-ink-muted">
            You do not have any saved drafts yet.
          </p>
          <button
            type="button"
            onClick={onGoToEditor}
            className="mt-4 cursor-pointer rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
          >
            Go to editor
          </button>
        </div>
      ) : (
        <div className="paper-sheet divide-y divide-line rounded-lg">
          {drafts.map((draft) => {
            const mappings = draft.requirementMappings ?? [];
            const directCount = mappings.filter((m) => m.matchType === 'direct').length;
            const adjacentCount = mappings.filter((m) => m.matchType === 'adjacent').length;
            const gapCount = mappings.filter((m) => m.matchType === 'gap').length;
            const auditFindings = draft.audit?.findings.length ?? 0;
            const metrics = computeMatchMetrics(draft);

            return (
              <div
                key={draft.id}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-ink">
                    {draft.detectedJobTitle || 'Open Role'}
                    {draft.detectedCompany ? ` · ${draft.detectedCompany}` : ''}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft tabular-nums">
                    <span>{formatDate(draft.updatedAt || draft.createdAt)}</span>
                    {metrics.hasData && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-ink-muted">
                          Wording match {metrics.originalPhrasePct}% → {metrics.updatedPhrasePct}%
                        </span>
                      </>
                    )}
                    {mappings.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {directCount} direct · {adjacentCount} adjacent · {gapCount} gap{gapCount === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                    {draft.audit && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className={auditFindings > 0 ? 'text-gap' : 'text-ok'}>
                          {auditFindings === 0
                            ? 'Audit passed'
                            : `${auditFindings} audit flag${auditFindings === 1 ? '' : 's'}`}
                        </span>
                      </>
                    )}
                    {draft.tokenUsage?.totalTokens ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{draft.tokenUsage.totalTokens.toLocaleString()} tokens</span>
                      </>
                    ) : null}
                    {draft.coverLetter && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Includes cover letter</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpen(draft)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle whitespace-nowrap shrink-0"
                  >
                    Open
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(draft.id)}
                    aria-label={`Delete draft for ${draft.detectedJobTitle}`}
                    className="inline-flex cursor-pointer items-center justify-center rounded-md border border-transparent p-2 text-ink-soft transition-colors hover:border-line hover:bg-subtle hover:text-gap"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
