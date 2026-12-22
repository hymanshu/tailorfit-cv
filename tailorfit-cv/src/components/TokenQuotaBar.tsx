import { useState } from 'react';
import { AlertTriangle, SlidersHorizontal, RotateCcw } from 'lucide-react';
import type { CompressionMode } from '../shared/tokenReducer';
import type { DraftingMode } from '../types';

interface TokenQuotaBarProps {
  tokenQuota: number;
  tokensUsed: number;
  tokensSaved: number;
  compressionMode: CompressionMode;
  draftingMode?: DraftingMode;
  aiEnabled?: boolean;
  isSignedIn: boolean;
  onUpdateQuota: (newQuota: number) => void;
  onUpdateCompressionMode: (mode: CompressionMode) => void;
  onResetCounters: () => void;
}

export function TokenQuotaBar({
  tokenQuota,
  tokensUsed,
  tokensSaved,
  compressionMode,
  draftingMode = 'scripted',
  aiEnabled = true,
  isSignedIn,
  onUpdateQuota,
  onUpdateCompressionMode,
  onResetCounters,
}: TokenQuotaBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quotaDraft, setQuotaDraft] = useState(String(tokenQuota));
  const [confirmReset, setConfirmReset] = useState(false);

  const safeQuota = Math.max(1000, tokenQuota);
  const remaining = Math.max(0, safeQuota - tokensUsed);
  const pct = Math.min(100, (tokensUsed / safeQuota) * 100);
  const pctRounded = Math.round(pct);
  const isNinetyPlus = tokensUsed >= safeQuota * 0.9;
  const isApproaching = !isNinetyPlus && tokensUsed >= safeQuota * 0.75;

  const barColor = isNinetyPlus
    ? 'bg-gap'
    : isApproaching
      ? 'bg-partial'
      : 'bg-accent';

  function handleSaveQuota(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(quotaDraft.replace(/,/g, '').trim());
    if (!Number.isFinite(parsed) || parsed < 1000) return;
    onUpdateQuota(Math.min(50_000_000, Math.round(parsed)));
    setSettingsOpen(false);
  }

  if (!aiEnabled) {
    return (
      <div className="no-print mb-6">
        <div className="rounded-md border border-line bg-surface px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs tabular-nums">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <div>
                <span className="text-ink-soft">Mode </span>
                <span className="font-semibold text-ok">Free local engine (0 AI tokens)</span>
              </div>
              {tokensSaved > 0 && (
                <div>
                  <span className="text-ink-soft">AI tokens avoided </span>
                  <span className="font-semibold text-ok">{tokensSaved.toLocaleString()}</span>
                </div>
              )}
            </div>
            <span className="text-ink-soft">
              PDF, TXT &amp; Markdown parse locally · AI modes off
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="no-print mb-6 space-y-2.5">
      {isNinetyPlus && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-2 rounded-md border border-gap/30 bg-gap-tint px-4 py-2.5 text-sm text-gap sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-snug">
              <span className="font-semibold">
                {pctRounded >= 100 ? 'Token budget reached.' : `${pctRounded}% of your token budget used.`}
              </span>{' '}
              {remaining > 0
                ? `${remaining.toLocaleString()} tokens remaining in this tracking period.`
                : 'Reset the counter or raise your budget in Settings to keep tracking.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setQuotaDraft(String(safeQuota));
              setSettingsOpen(true);
            }}
            className="cursor-pointer self-start text-xs font-semibold underline underline-offset-2 whitespace-nowrap shrink-0 sm:self-center"
          >
            Adjust budget
          </button>
        </div>
      )}

      <div className="rounded-md border border-line bg-surface px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tabular-nums">
            <div>
              <span className="text-ink-soft">Tokens used </span>
              <span className={`font-semibold ${isNinetyPlus ? 'text-gap' : 'text-ink'}`}>
                {tokensUsed.toLocaleString()}
              </span>
              <span className="text-ink-soft"> / {safeQuota.toLocaleString()}</span>
            </div>
            <div>
              <span className="text-ink-soft">Remaining </span>
              <span className={`font-semibold ${isNinetyPlus ? 'text-gap' : 'text-ink'}`}>
                {remaining.toLocaleString()}
              </span>
            </div>
            {tokensSaved > 0 && (
              <div>
                <span className="text-ink-soft">Saved by scripts &amp; compression </span>
                <span className="font-semibold text-ok">
                  {tokensSaved.toLocaleString()}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-ink-soft whitespace-nowrap">
              Engine:{' '}
              <span className="font-medium text-ink">
                {draftingMode === 'ai'
                  ? 'Pure AI (4 calls)'
                  : draftingMode === 'hybrid'
                    ? 'Hybrid AI (1 call)'
                    : 'No AI (0 tokens)'}
              </span>
            </span>
            <span className="hidden sm:inline text-xs text-ink-soft whitespace-nowrap">
              Compression:{' '}
              <span className="font-medium text-ink capitalize">{compressionMode}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setQuotaDraft(String(safeQuota));
                setSettingsOpen((open) => !open);
                setConfirmReset(false);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Budget
            </button>
          </div>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-subtle" aria-hidden="true">
          <div
            className={`h-full transition-all duration-300 ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>

        {settingsOpen && (
          <div className="mt-3 border-t border-line pt-3">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <form onSubmit={handleSaveQuota} className="flex flex-wrap items-end gap-2.5">
                <div>
                  <label
                    htmlFor="token-quota-input"
                    className="mb-1 block text-xs font-medium text-ink-muted"
                  >
                    Token budget ({isSignedIn ? 'saved to your account' : 'saved in browser'})
                  </label>
                  <input
                    id="token-quota-input"
                    type="number"
                    min={1000}
                    max={50000000}
                    step={1000}
                    value={quotaDraft}
                    onChange={(e) => setQuotaDraft(e.target.value)}
                    className="w-40 rounded-md border border-line-strong bg-canvas/40 px-2.5 py-1.5 text-xs text-ink tabular-nums focus:border-accent focus:bg-surface focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="cursor-pointer rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover whitespace-nowrap shrink-0"
                >
                  Save budget
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-ink-muted">Prompt compression</span>
                <div
                  className="inline-flex rounded-md bg-subtle p-0.5"
                  role="group"
                  aria-label="Prompt compression level"
                >
                  {(['off', 'safe', 'aggressive'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onUpdateCompressionMode(mode)}
                      className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                        compressionMode === mode
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>

                {confirmReset ? (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-ink-muted">Reset count?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onResetCounters();
                        setConfirmReset(false);
                      }}
                      className="cursor-pointer font-semibold text-gap hover:underline"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="cursor-pointer text-ink-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset counter
                  </button>
                )}
              </div>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-ink-soft">
              Counts reflect actual API usage reported by the model when available (otherwise an estimate from character length). Safe compression trims whitespace and filler from model-facing inputs while protecting negations, numbers, URLs, and quoted text.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
