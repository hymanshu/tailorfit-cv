import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { MatchMetrics } from '../utils/metrics';

interface MatchMetricsStripProps {
  metrics: MatchMetrics;
}

function formatDelta(pts: number): string {
  if (pts > 0) return `+${pts} pts`;
  if (pts < 0) return `${pts} pts`;
  return 'No change';
}

function DeltaText({ pts }: { pts: number }) {
  return (
    <span
      className={`text-xs font-medium tabular-nums whitespace-nowrap ${
        pts > 0 ? 'text-ok' : pts < 0 ? 'text-gap' : 'text-ink-soft'
      }`}
    >
      {formatDelta(pts)}
    </span>
  );
}

function ComparisonBars({
  beforePct,
  afterPct,
}: {
  beforePct: number;
  afterPct: number;
}) {
  return (
    <div className="mt-2.5 space-y-1.5" aria-hidden="true">
      <div className="flex items-center gap-2">
        <span className="w-12 text-[11px] text-ink-soft">Original</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle">
          <div
            className="h-full rounded-full bg-ink-soft/45 transition-all duration-200"
            style={{ width: `${Math.min(100, Math.max(0, beforePct))}%` }}
          />
        </div>
        <span className="w-8 text-right font-mono text-[11px] text-ink-soft tabular-nums">
          {beforePct}%
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="w-12 text-[11px] font-medium text-ink">Updated</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle">
          <div
            className="h-full rounded-full bg-accent transition-all duration-200"
            style={{ width: `${Math.min(100, Math.max(0, afterPct))}%` }}
          />
        </div>
        <span className="w-8 text-right font-mono text-[11px] font-medium text-ink tabular-nums">
          {afterPct}%
        </span>
      </div>
    </div>
  );
}

export function MatchMetricsStrip({ metrics }: MatchMetricsStripProps) {
  const [showDetails, setShowDetails] = useState(false);

  if (!metrics.hasData) return null;

  const showRequiredColumn = metrics.requiredTotal > 0;
  const colsClass = showRequiredColumn
    ? 'sm:grid-cols-2 lg:grid-cols-4'
    : 'sm:grid-cols-2 lg:grid-cols-3';

  return (
    <section
      aria-label="Before and after job description match"
      className="no-print paper-sheet mt-5 rounded-lg"
    >
      <div className={`grid grid-cols-1 divide-y divide-line sm:divide-y-0 ${colsClass} lg:divide-x`}>
        {/* Metric 1: Requirement wording match */}
        <div className="p-4 sm:p-5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Posting wording match
            </span>
            <DeltaText pts={metrics.phraseDeltaPts} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-medium text-ink-soft">
              {metrics.originalPhrasePct}%
            </span>
            <span className="text-sm text-ink-soft" aria-hidden="true">→</span>
            <span className="text-2xl font-medium text-ink">
              {metrics.updatedPhrasePct}%
            </span>
          </div>
          <ComparisonBars
            beforePct={metrics.originalPhrasePct}
            afterPct={metrics.updatedPhrasePct}
          />
          <p className="mt-2 text-[11px] text-ink-soft tabular-nums">
            {metrics.originalPhraseMatched} of {metrics.totalRequirements} →{' '}
            {metrics.updatedPhraseMatched} of {metrics.totalRequirements} requirements named
          </p>
        </div>

        {/* Metric 2: Posting term overlap */}
        <div className="p-4 sm:p-5 sm:border-l sm:border-line lg:border-l-0">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Key terms matched
            </span>
            <DeltaText pts={metrics.termsDeltaPts} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-medium text-ink-soft">
              {metrics.originalTermsPct}%
            </span>
            <span className="text-sm text-ink-soft" aria-hidden="true">→</span>
            <span className="text-2xl font-medium text-ink">
              {metrics.updatedTermsPct}%
            </span>
          </div>
          <ComparisonBars
            beforePct={metrics.originalTermsPct}
            afterPct={metrics.updatedTermsPct}
          />
          <p className="mt-2 text-[11px] text-ink-soft tabular-nums">
            {metrics.originalTermsMatched} of {metrics.totalTerms} →{' '}
            {metrics.updatedTermsMatched} of {metrics.totalTerms} distinct JD terms
          </p>
        </div>

        {/* Metric 3: Required qualifications only */}
        {showRequiredColumn && (
          <div className="p-4 sm:p-5 sm:border-t sm:border-line lg:border-t-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">
                Required items named
              </span>
              <DeltaText pts={metrics.requiredDeltaPts} />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-xl font-medium text-ink-soft">
                {metrics.originalRequiredPct}%
              </span>
              <span className="text-sm text-ink-soft" aria-hidden="true">→</span>
              <span className="text-2xl font-medium text-ink">
                {metrics.updatedRequiredPct}%
              </span>
            </div>
            <ComparisonBars
              beforePct={metrics.originalRequiredPct}
              afterPct={metrics.updatedRequiredPct}
            />
            <p className="mt-2 text-[11px] text-ink-soft tabular-nums">
              {metrics.originalRequiredMatched} of {metrics.requiredTotal} →{' '}
              {metrics.updatedRequiredMatched} of {metrics.requiredTotal} required rows
            </p>
          </div>
        )}

        {/* Metric 4: Honest underlying experience fit */}
        <div
          className={`p-4 sm:p-5 ${
            showRequiredColumn
              ? 'sm:border-t sm:border-l sm:border-line lg:border-t-0 lg:border-l-0'
              : 'lg:border-l-0'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Real experience fit
            </span>
            <span className="text-[11px] text-ink-soft whitespace-nowrap">Unchanged</span>
          </div>
          <div className="mt-2 space-y-1 text-sm text-ink tabular-nums">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-ink-muted">Direct matches</span>
              <span className="font-mono text-xs font-medium text-ok">
                {metrics.directCount}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-ink-muted">Adjacent matches</span>
              <span className="font-mono text-xs font-medium text-partial">
                {metrics.adjacentCount}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-ink-muted">Gaps left out</span>
              <span className="font-mono text-xs font-medium text-gap">
                {metrics.gapCount}
              </span>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-snug text-ink-soft">
            Wording rises where your resume already fits. Missing skills are never added.
          </p>
        </div>
      </div>

      {/* Expandable transparent explanation */}
      <div className="border-t border-line px-4 py-2 sm:px-5">
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
        >
          {showDetails ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
          {showDetails ? 'Hide breakdown' : 'How these numbers are calculated'}
        </button>

        {showDetails && (
          <div className="mt-3 pb-2 space-y-3 text-xs leading-relaxed text-ink-muted">
            <p>
              Percentages compare exact requirement phrasing and key terms from Step 1 against the plain text of your original resume and your current updated resume (updating live when you revert bullets or edit in Edit live mode). Real experience fit stays unchanged because missing requirements are never invented.
            </p>
            {metrics.newlyMatchedPhrases.length > 0 ? (
              <div>
                <p className="font-medium text-ink">
                  Posting phrasing newly surfaced ({metrics.newlyMatchedPhrases.length}):
                </p>
                <p className="mt-1 text-ink-muted">
                  {metrics.newlyMatchedPhrases.map((p) => `“${p}”`).join(', ')}
                </p>
              </div>
            ) : (
              <p className="text-ink-soft">
                No new exact requirement phrases were added beyond what your original resume already named.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
