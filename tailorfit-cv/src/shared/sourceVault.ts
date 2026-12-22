import type { OmittedItem, RequirementMapping } from '../types.ts';
import { parseResume, type ParsedResume } from './localEngine.ts';
import { estimateTokens, reduceTokenCount, type CompressionMode } from './tokenReducer.ts';

export interface SupportingDocSource {
  title: string;
  text: string;
}

export interface CompressedSupportingDoc {
  title: string;
  safeText: string;
  aggressiveText: string;
  originalTokens: number;
  safeTokens: number;
  aggressiveTokens: number;
}

export interface CompressedSourceVault {
  version: 1;
  signature: string;
  createdAt: string;
  parsedResume: ParsedResume;
  compressedMasterSafe: string;
  compressedMasterAggressive: string;
  supportingDocs: CompressedSupportingDoc[];
  originalTokens: number;
  compressedSafeTokens: number;
  compressedAggressiveTokens: number;
  savedSafeTokens: number;
  savedAggressiveTokens: number;
}

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Deterministic fingerprint of the user's current master resume + included supporting docs.
 * Whenever a user uploads or edits a master resume or any supporting document,
 * this signature changes and triggers an automatic refresh of the saved compressed vault.
 */
export function computeSourceSignature(
  resumeText: string,
  supportingDocs: SupportingDocSource[]
): string {
  const normalizedParts = [
    resumeText.trim(),
    ...supportingDocs.map((d) => `${d.title.trim()}\u0000${d.text.trim()}`),
  ];
  const joined = normalizedParts.join('\u0001');
  return `v1-${joined.length.toString(36)}-${fnv1aHash(joined)}`;
}

export function buildCompressedSourceVault(
  resumeText: string,
  supportingDocs: SupportingDocSource[]
): CompressedSourceVault {
  const trimmedResume = resumeText.trim();
  const signature = computeSourceSignature(trimmedResume, supportingDocs);
  const parsedResume = parseResume(trimmedResume);

  const safeMaster = reduceTokenCount(trimmedResume, 'safe', { allowAliases: false });
  const aggrMaster = reduceTokenCount(trimmedResume, 'aggressive', { allowAliases: false });

  const compressedSupporting: CompressedSupportingDoc[] = supportingDocs.map((doc) => {
    const cleanText = doc.text.trim();
    const safeDoc = reduceTokenCount(cleanText, 'safe', { allowAliases: false });
    const aggrDoc = reduceTokenCount(cleanText, 'aggressive', { allowAliases: false });
    return {
      title: doc.title.trim() || 'Supporting document',
      safeText: safeDoc.text,
      aggressiveText: aggrDoc.text,
      originalTokens: safeDoc.originalTokens,
      safeTokens: safeDoc.reducedTokens,
      aggressiveTokens: aggrDoc.reducedTokens,
    };
  });

  const originalTokens =
    safeMaster.originalTokens +
    compressedSupporting.reduce((acc, d) => acc + d.originalTokens, 0);
  const compressedSafeTokens =
    safeMaster.reducedTokens +
    compressedSupporting.reduce((acc, d) => acc + d.safeTokens, 0);
  const compressedAggressiveTokens =
    aggrMaster.reducedTokens +
    compressedSupporting.reduce((acc, d) => acc + d.aggressiveTokens, 0);

  return {
    version: 1,
    signature,
    createdAt: new Date().toISOString(),
    parsedResume,
    compressedMasterSafe: safeMaster.text,
    compressedMasterAggressive: aggrMaster.text,
    supportingDocs: compressedSupporting,
    originalTokens,
    compressedSafeTokens,
    compressedAggressiveTokens,
    savedSafeTokens: Math.max(0, originalTokens - compressedSafeTokens),
    savedAggressiveTokens: Math.max(0, originalTokens - compressedAggressiveTokens),
  };
}

export function isValidCompressedVault(raw: unknown, expectedSignature?: string): raw is CompressedSourceVault {
  if (!raw || typeof raw !== 'object') return false;
  const v = raw as Partial<CompressedSourceVault>;
  if (v.version !== 1) return false;
  if (typeof v.signature !== 'string' || !v.signature) return false;
  if (expectedSignature && v.signature !== expectedSignature) return false;
  if (!v.parsedResume || typeof v.parsedResume !== 'object') return false;
  if (typeof v.compressedMasterSafe !== 'string' || typeof v.compressedMasterAggressive !== 'string') {
    return false;
  }
  if (!Array.isArray(v.supportingDocs)) return false;
  return true;
}

function compressSnippet(text: string, mode: CompressionMode): string {
  const effectiveMode: 'safe' | 'aggressive' = mode === 'aggressive' ? 'aggressive' : 'safe';
  return reduceTokenCount(text.trim(), effectiveMode, { allowAliases: false }).text;
}

/**
 * Builds a compact, pre-compressed, requirement-focused source payload for Hybrid AI
 * using the cached vault + Step 2 evidence mappings.
 * Drops unrelated backlog bullets and unmatched supporting-doc walls before calling Gemini,
 * recording dropped items cleanly in preOmittedItems so Step 3 never pays tokens to read/echo them.
 */
export function buildFocusedHybridSource(params: {
  vault: CompressedSourceVault;
  mappings: RequirementMapping[];
  compressionMode: CompressionMode;
  forCoverLetter?: boolean;
}): {
  focusedText: string;
  preOmittedItems: OmittedItem[];
  savedTokensVsRaw: number;
} {
  const { vault, mappings, compressionMode, forCoverLetter = false } = params;
  const parsed = vault.parsedResume;
  const matchedMappings = mappings.filter((m) => m.matchType !== 'gap' && m.evidence.trim());
  const matchedEvidenceLower = matchedMappings.map((m) => m.evidence.trim().toLowerCase());
  const matchedReqLower = matchedMappings.map((m) => m.requirement.toLowerCase());

  const preOmittedItems: OmittedItem[] = [];
  const lines: string[] = [];

  if (parsed.candidate.name) lines.push(parsed.candidate.name);
  if (parsed.candidate.contactLine) lines.push(parsed.candidate.contactLine);

  if (parsed.summaryOriginal.trim()) {
    lines.push('', 'SUMMARY:', compressSnippet(parsed.summaryOriginal, compressionMode));
  }

  // Filter skills: keep all matched skills + top complementary skills
  const matchedSkills: string[] = [];
  const extraSkills: string[] = [];
  for (const sk of parsed.skills) {
    const skLow = sk.name.toLowerCase();
    const isMatched =
      matchedReqLower.some((r) => r.includes(skLow)) ||
      matchedEvidenceLower.some((e) => e.includes(skLow));
    if (isMatched) matchedSkills.push(sk.name);
    else extraSkills.push(sk.name);
  }
  const keptExtraCount = parsed.skills.length <= 8 ? extraSkills.length : 4;
  const keptSkills = [...matchedSkills, ...extraSkills.slice(0, keptExtraCount)];
  const droppedSkills = extraSkills.slice(keptExtraCount);
  if (droppedSkills.length > 0 && !forCoverLetter) {
    preOmittedItems.push({
      section: 'Skills',
      text: droppedSkills.join(', '),
      reason: 'Pruned from compressed vault before AI pass to keep skills focused and save tokens.',
    });
  }
  if (keptSkills.length > 0) {
    lines.push('', `SKILLS: ${keptSkills.join(', ')}`);
  }

  // Filter experience bullets: matched + small additional highlight budget
  if (parsed.experience.length > 0) {
    lines.push('', 'EXPERIENCE:');
    parsed.experience.forEach((exp, roleIdx) => {
      const roleHeader = [exp.role, exp.company, exp.location, exp.dates].filter(Boolean).join(' | ');
      const matchedBullets: string[] = [];
      const extraBullets: string[] = [];

      for (const b of exp.bullets) {
        const bLow = b.original.trim().toLowerCase();
        const isHit = matchedEvidenceLower.some(
          (ev) => ev === bLow || bLow.includes(ev) || ev.includes(bLow)
        );
        if (isHit) {
          matchedBullets.push(b.original);
        } else {
          extraBullets.push(b.original);
        }
      }

      const maxExtras = forCoverLetter ? (roleIdx === 0 ? 1 : 0) : roleIdx < 2 ? 2 : 1;
      const keptExtras =
        matchedBullets.length > 0
          ? extraBullets.slice(0, maxExtras)
          : extraBullets.slice(0, Math.max(1, maxExtras));
      const droppedExtras = extraBullets.slice(keptExtras.length);

      if (droppedExtras.length > 0 && !forCoverLetter) {
        const secLabel = `${exp.role}${exp.company ? ` — ${exp.company}` : ''}`;
        for (const d of droppedExtras) {
          preOmittedItems.push({
            section: secLabel,
            text: d,
            reason: 'Pruned unmatched backlog bullet from compressed vault before AI pass to reduce tokens.',
          });
        }
      }

      const roleKept = [...matchedBullets, ...keptExtras];
      if (roleKept.length > 0) {
        lines.push(roleHeader);
        for (const b of roleKept) {
          lines.push(`- ${compressSnippet(b, compressionMode)}`);
        }
      }
    });
  }

  if (!forCoverLetter) {
    if (parsed.education.length > 0) {
      lines.push('', 'EDUCATION:');
      for (const e of parsed.education) lines.push(e.line);
    }
    if (parsed.certifications.length > 0) {
      lines.push('', 'CERTIFICATIONS:', parsed.certifications.join('; '));
    }
    for (const sec of parsed.otherSections.slice(0, 3)) {
      if (!sec.items.length) continue;
      lines.push('', `${sec.heading.toUpperCase()}:`);
      for (const item of sec.items.slice(0, 5)) {
        lines.push(`- ${compressSnippet(item, compressionMode)}`);
      }
    }
  }

  // Supporting docs: extract ONLY compressed lines referenced by evidence or top lines (huge token saver)
  for (const doc of vault.supportingDocs) {
    const docCompressed = compressionMode === 'aggressive' ? doc.aggressiveText : doc.safeText;
    const docLines = docCompressed
      .split(/\r?\n|;\s+/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 10);

    const matchedDocEvidences = matchedMappings
      .filter((m) => m.placement.includes(doc.title) || m.evidence.includes(`[${doc.title}]`))
      .map((m) => m.evidence.replace(`[${doc.title}]`, '').trim());

    const keptDocLines: string[] = [];
    for (const ev of matchedDocEvidences) {
      keptDocLines.push(compressSnippet(ev, compressionMode));
    }
    if (keptDocLines.length === 0 && docLines.length > 0) {
      keptDocLines.push(...docLines.slice(0, 2));
    }
    if (keptDocLines.length > 0) {
      const uniqueDocLines = Array.from(new Set(keptDocLines));
      lines.push('', `SUPPORTING EXCERPTS (${doc.title}):`);
      for (const dl of uniqueDocLines) {
        lines.push(`- ${dl}`);
      }
    }
  }

  const focusedText = lines.join('\n').trim();
  const focusedTokens = estimateTokens(focusedText);
  const savedTokensVsRaw = Math.max(0, vault.originalTokens - focusedTokens);

  return {
    focusedText,
    preOmittedItems,
    savedTokensVsRaw,
  };
}
