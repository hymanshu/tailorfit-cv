import type { TailoredDraft } from '../types';
import { formatResumeAsText } from './export';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'our',
  'are', 'was', 'were', 'will', 'can', 'has', 'have', 'had', 'not', 'but',
  'all', 'any', 'both', 'each', 'more', 'most', 'other', 'some', 'such',
  'than', 'too', 'very', 'ability', 'experience', 'years', 'year', 'strong',
  'working', 'work', 'using', 'used', 'including', 'skills', 'skill',
  'knowledge', 'understanding', 'minimum', 'plus', 'preferred', 'required',
  'must', 'should', 'would', 'good', 'great', 'high', 'well', 'also', 'able',
  'team', 'teams', 'across', 'within', 'over', 'under', 'about', 'through',
  'their', 'them', 'they', 'who', 'what', 'when', 'where', 'which', 'while',
]);

export interface RequirementMatchDetail {
  id: string;
  requirement: string;
  type: string;
  inOriginal: boolean;
  inUpdated: boolean;
}

export interface MatchMetrics {
  hasData: boolean;
  /** Exact/verbatim requirement phrase coverage */
  totalRequirements: number;
  originalPhraseMatched: number;
  updatedPhraseMatched: number;
  originalPhrasePct: number;
  updatedPhrasePct: number;
  phraseDeltaPts: number;

  /** Required-only subset wording coverage */
  requiredTotal: number;
  originalRequiredMatched: number;
  updatedRequiredMatched: number;
  originalRequiredPct: number;
  updatedRequiredPct: number;
  requiredDeltaPts: number;

  /** Distinct keyword/term overlap across extracted requirements */
  totalTerms: number;
  originalTermsMatched: number;
  updatedTermsMatched: number;
  originalTermsPct: number;
  updatedTermsPct: number;
  termsDeltaPts: number;

  /** Honest underlying mapping counts (Step 2) */
  directCount: number;
  adjacentCount: number;
  gapCount: number;

  /** Newly surfaced exact requirement phrases after tailoring */
  newlyMatchedPhrases: string[];
  /** Individual check list */
  details: RequirementMatchDetail[];
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^a-z0-9+#.\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTerm(normalizedHaystack: string, rawTerm: string): boolean {
  const needle = normalizeText(rawTerm);
  if (!needle) return false;
  // Allow alphanumeric boundaries while preserving symbols like c++, c#, node.js
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:$|[^a-z0-9])`, 'i');
  return pattern.test(normalizedHaystack);
}

function extractSignificantTerms(phrases: string[]): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];

  for (const phrase of phrases) {
    const tokens = normalizeText(phrase).split(' ');
    for (const token of tokens) {
      const cleaned = token.replace(/^[.\-]+|[.\-]+$/g, '');
      if (!cleaned) continue;
      const isShortTech = ['ai', 'bi', 'ci', 'cd', 'js', 'ts', 'go', 'ui', 'ux', 'qa', 'hr', 'pr', 'c#', 'r'].includes(cleaned);
      if ((cleaned.length < 3 && !isShortTech) || STOP_WORDS.has(cleaned)) continue;
      if (/^\d+$/.test(cleaned)) continue;
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        terms.push(cleaned);
      }
    }
  }

  return terms;
}

function matchesRequirementPhrase(normalizedHaystack: string, requirement: string): boolean {
  const normReq = normalizeText(requirement);
  if (!normReq) return false;

  // 1. Direct phrase match (ideal for tools, concise skills, exact posting phrases)
  if (containsTerm(normalizedHaystack, normReq)) {
    return true;
  }

  // 2. For longer multi-word requirement sentences (4+ significant words),
  // count as matched only when at least 75% of its significant terms appear in the resume.
  const sigTerms = extractSignificantTerms([normReq]);
  if (sigTerms.length >= 3) {
    const hits = sigTerms.filter((t) => containsTerm(normalizedHaystack, t)).length;
    return hits / sigTerms.length >= 0.75;
  }

  return false;
}

function toPct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function computeMatchMetrics(draft: TailoredDraft): MatchMetrics {
  const extracted = draft.extractedRequirements ?? [];
  const mappings = draft.requirementMappings ?? [];

  const sourceList =
    extracted.length > 0
      ? extracted.map((r) => ({ id: r.id, requirement: r.requirement, type: r.type }))
      : mappings.map((m) => ({ id: m.id, requirement: m.requirement, type: 'required' }));

  const directCount = mappings.filter((m) => m.matchType === 'direct').length;
  const adjacentCount = mappings.filter((m) => m.matchType === 'adjacent').length;
  const gapCount = mappings.filter((m) => m.matchType === 'gap').length;

  if (sourceList.length === 0) {
    return {
      hasData: false,
      totalRequirements: 0,
      originalPhraseMatched: 0,
      updatedPhraseMatched: 0,
      originalPhrasePct: 0,
      updatedPhrasePct: 0,
      phraseDeltaPts: 0,
      requiredTotal: 0,
      originalRequiredMatched: 0,
      updatedRequiredMatched: 0,
      originalRequiredPct: 0,
      updatedRequiredPct: 0,
      requiredDeltaPts: 0,
      totalTerms: 0,
      originalTermsMatched: 0,
      updatedTermsMatched: 0,
      originalTermsPct: 0,
      updatedTermsPct: 0,
      termsDeltaPts: 0,
      directCount,
      adjacentCount,
      gapCount,
      newlyMatchedPhrases: [],
      details: [],
    };
  }

  const origNorm = normalizeText(draft.originalResumeText || '');
  const updatedNorm = normalizeText(formatResumeAsText(draft));

  const details: RequirementMatchDetail[] = sourceList.map((item) => ({
    id: item.id,
    requirement: item.requirement,
    type: item.type,
    inOriginal: matchesRequirementPhrase(origNorm, item.requirement),
    inUpdated: matchesRequirementPhrase(updatedNorm, item.requirement),
  }));

  const totalRequirements = details.length;
  const originalPhraseMatched = details.filter((d) => d.inOriginal).length;
  const updatedPhraseMatched = details.filter((d) => d.inUpdated).length;
  const originalPhrasePct = toPct(originalPhraseMatched, totalRequirements);
  const updatedPhrasePct = toPct(updatedPhraseMatched, totalRequirements);

  const reqOnly = details.filter((d) => d.type === 'required');
  const requiredTotal = reqOnly.length;
  const originalRequiredMatched = reqOnly.filter((d) => d.inOriginal).length;
  const updatedRequiredMatched = reqOnly.filter((d) => d.inUpdated).length;
  const originalRequiredPct = toPct(originalRequiredMatched, requiredTotal);
  const updatedRequiredPct = toPct(updatedRequiredMatched, requiredTotal);

  const allTerms = extractSignificantTerms(sourceList.map((s) => s.requirement));
  const totalTerms = allTerms.length;
  const originalTermsMatched = allTerms.filter((t) => containsTerm(origNorm, t)).length;
  const updatedTermsMatched = allTerms.filter((t) => containsTerm(updatedNorm, t)).length;
  const originalTermsPct = toPct(originalTermsMatched, totalTerms);
  const updatedTermsPct = toPct(updatedTermsMatched, totalTerms);

  const newlyMatchedPhrases = details
    .filter((d) => !d.inOriginal && d.inUpdated)
    .map((d) => d.requirement);

  return {
    hasData: true,
    totalRequirements,
    originalPhraseMatched,
    updatedPhraseMatched,
    originalPhrasePct,
    updatedPhrasePct,
    phraseDeltaPts: updatedPhrasePct - originalPhrasePct,
    requiredTotal,
    originalRequiredMatched,
    updatedRequiredMatched,
    originalRequiredPct,
    updatedRequiredPct,
    requiredDeltaPts: updatedRequiredPct - originalRequiredPct,
    totalTerms,
    originalTermsMatched,
    updatedTermsMatched,
    originalTermsPct,
    updatedTermsPct,
    termsDeltaPts: updatedTermsPct - originalTermsPct,
    directCount,
    adjacentCount,
    gapCount,
    newlyMatchedPhrases,
    details,
  };
}
