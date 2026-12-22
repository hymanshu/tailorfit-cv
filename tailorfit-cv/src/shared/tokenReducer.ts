/**
 * Deterministic token-count reducer ported directly from:
 * hymanshu/tw-tools/reduce-token-count/index.html
 *
 * Runs locally with zero API calls and protects negations, modals, conditions,
 * numbers, URLs, quoted strings, and hyphenated technical terms verbatim.
 */

export type CompressionMode = 'off' | 'safe' | 'aggressive';

export interface TokenReductionResult {
  text: string;
  originalTokens: number;
  reducedTokens: number;
  savedTokens: number;
  savedPct: number;
  detectedType: 'prose' | 'code' | 'json';
  diagnostics: string;
  applied: boolean;
}

const PROTECTED_WORDS = new Set([
  'not', 'no', 'never', 'neither', 'nor', 'none', 'nothing', 'nowhere',
  'cannot', "can't", "won't", "don't", "doesn't", "didn't", "isn't",
  "aren't", "wasn't", "weren't", "haven't", "hasn't", "hadn't",
  "wouldn't", "couldn't", "shouldn't", "mustn't", 'forbid', 'forbidden',
  'prohibit', 'prohibited', 'deny', 'denied',
  'if', 'else', 'elif', 'then', 'unless', 'until', 'only', 'except',
  'without', 'must', 'shall', 'should', 'need', 'required', 'mandatory',
  'strictly', 'exact', 'always', 'all', 'any', 'each', 'every',
  'before', 'after',
]);

const SHORTHAND_RULES: Array<[RegExp, string]> = [
  [/\bin the event that\b/gi, 'if'],
  [/\bdue to the fact that\b/gi, 'because'],
  [/\bfor the reason that\b/gi, 'because'],
  [/\bis able to\b/gi, 'can'],
  [/\bare able to\b/gi, 'can'],
  [/\bprior to\b/gi, 'before'],
  [/\bsubsequent to\b/gi, 'after'],
  [/\bin addition to\b/gi, 'plus'],
  [/\bwith respect to\b/gi, 're:'],
  [/\bwith regard to\b/gi, 're:'],
  [/\bin terms of\b/gi, 're:'],
  [/\bbased on the\b/gi, 'by'],
  [/\bbased on\b/gi, 'by'],
  [/\bassigned to its\b/gi, 'on'],
  [/\bfor more information, see\b/gi, 'ref:'],
  [/\bfor example\b/gi, 'e.g.'],
  [/\bthat is to say\b/gi, 'i.e.'],
  [/\bas soon as possible\b/gi, 'ASAP'],
  [/\bin order to\b/gi, 'to'],
  [/\bplease note that\b/gi, ''],
  [/\bit is important to (?:note|remember|understand) that\b/gi, ''],
  [/\bmake sure (?:that |to )?\b/gi, ''],
  [/\byou (?:will )?need to\b/gi, ''],
  [/\bfeel free to\b/gi, ''],
  [/\bas mentioned (?:above|earlier|previously)\b/gi, ''],
  [/\bat the end of the day\b/gi, ''],
  [/\bkindly\b/gi, ''],
  [/\bbasically\b/gi, ''],
  [/\bactually\b/gi, ''],
];

const SAFE_DROPPABLE_WORDS = new Set([
  'a', 'an', 'the', 'that', 'which', 'really', 'very', 'quite',
  'just', 'simply', 'merely', 'honestly', 'literally', 'please', 'currently',
]);

const AGGRESSIVE_DROPPABLE_WORDS = new Set([
  ...SAFE_DROPPABLE_WORDS,
  'of', 'to', 'in', 'on', 'for', 'with', 'by', 'as', 'at', 'from',
  'into', 'upon', 'about', 'through', 'during', 'between',
  'and', 'or', 'but', 'so', 'than', 'such',
  'this', 'these', 'those', 'their', 'its', 'our', 'your', 'his', 'her',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had',
  'whose', 'whom', 'who', 'where', 'when', 'while', 'how',
]);

const CODE_KEYWORDS = new Set([
  'function', 'return', 'const', 'let', 'var', 'if', 'else', 'elif',
  'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'class',
  'def', 'async', 'await', 'import', 'from', 'export', 'default', 'try',
  'catch', 'finally', 'throw', 'raise', 'true', 'false', 'null', 'none',
  'undefined', 'new', 'this', 'self', 'super', 'public', 'private',
  'protected', 'static', 'void', 'int', 'float', 'string', 'boolean',
  'append', 'push', 'length', 'filter', 'map', 'reduce', 'forEach',
  'print', 'console', 'log', 'fetch', 'json', 'Object', 'Array', 'Promise',
]);

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const matches = text.match(/ ?[A-Za-z_]{1,6}| ?[0-9]{1,3}| ?[^\w\s]+|\n+/g);
  return matches ? matches.length : 0;
}

function detectType(text: string): 'prose' | 'code' | 'json' {
  const stripped = text.trim();
  if (!stripped) return 'prose';
  if (stripped.startsWith('{') || stripped.startsWith('[')) {
    try {
      JSON.parse(stripped);
      return 'json';
    } catch {
      // Not JSON
    }
  }
  const codeSignals = [
    /^\s*(?:def |class |import |from .+ import |async def )/,
    /^\s*(?:const |let |var |function |export |public |private |#include\b)/,
    /[;{}]\s*$/,
    /=>|==|!=|<=|>=/,
    /^\s*\/\/|^\s*\/\*/,
  ];
  const lines = stripped.split(/\r?\n/).slice(0, 50);
  let hits = 0;
  for (const line of lines) {
    if (codeSignals.some((re) => re.test(line))) hits++;
  }
  if (lines.length > 0 && hits / lines.length >= 0.25) return 'code';
  return 'prose';
}

function compressJson(text: string): string {
  const data = JSON.parse(text.trim());
  const compactJson = JSON.stringify(data);
  if (
    Array.isArray(data) &&
    data.length >= 2 &&
    data.every((r) => r && typeof r === 'object' && !Array.isArray(r))
  ) {
    const keys = Object.keys(data[0] as Record<string, unknown>);
    const sameKeys =
      keys.length > 0 &&
      data.every((r) => {
        const rk = Object.keys(r as Record<string, unknown>);
        return rk.length === keys.length && rk.every((k, i) => k === keys[i]);
      });
    const scalarOnly =
      sameKeys &&
      data.every((r) =>
        keys.every((k) => {
          const val = (r as Record<string, unknown>)[k];
          return val === null || typeof val !== 'object';
        })
      );
    if (scalarOnly) {
      const header = keys.join('|');
      const rows = data.map((r) =>
        keys
          .map((k) => {
            const val = (r as Record<string, unknown>)[k];
            return val === null ? '' : String(val);
          })
          .join('|')
      );
      const tableRepr = [header, ...rows].join('\n');
      if (estimateTokens(tableRepr) < estimateTokens(compactJson)) return tableRepr;
    }
  }
  return compactJson;
}

function isPythonCode(text: string): boolean {
  const pySignals = [
    /^\s*(?:def |class |from .+ import |async def )/,
    /^\s*if __name__\s*==\s*['"]__main__['"]\s*:/,
    /^\s*@\w+/,
  ];
  return text
    .split(/\r?\n/)
    .slice(0, 40)
    .some((line) => pySignals.some((re) => re.test(line)));
}

function compressCode(text: string, mode: 'safe' | 'aggressive'): string {
  const isPy = isPythonCode(text);
  const minIdLen = mode === 'aggressive' ? 4 : 7;
  const stringVault: string[] = [];
  const tokenRegex = isPy
    ? /("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(#[^\r\n]*)/g
    : /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)/g;

  let working = text.replace(tokenRegex, (_match, strLiteral: string | undefined) => {
    if (strLiteral) {
      const key = `__STR${stringVault.length}__`;
      stringVault.push(strLiteral);
      return key;
    }
    return '';
  });

  const idCounts = new Map<string, number>();
  const idRegex = new RegExp(`\\b[A-Za-z_][A-Za-z0-9_]{${minIdLen - 1},}\\b`, 'g');
  const idMatches = working.match(idRegex) || [];
  for (const id of idMatches) {
    if (
      !id.startsWith('__STR') &&
      !CODE_KEYWORDS.has(id) &&
      !CODE_KEYWORDS.has(id.toLowerCase())
    ) {
      idCounts.set(id, (idCounts.get(id) || 0) + 1);
    }
  }

  let aliasIdx = 0;
  for (const [id, count] of idCounts.entries()) {
    if (count >= 2) {
      const shortName = `v${aliasIdx++}`;
      working = working.replace(new RegExp(`\\b${id}\\b`, 'g'), shortName);
    }
  }

  const lines = working.split(/\r?\n/);
  const cleaned: string[] = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const leadingSpaces = rawLine.length - rawLine.replace(/^ +/, '').length;
    const indent =
      leadingSpaces > 0 ? ' '.repeat(Math.max(1, Math.round(leadingSpaces / 4))) : '';
    const packed = trimmed
      .replace(/\s*([=+\-*/%<>!&|^~?:;,()[\]{}])\s*/g, '$1')
      .replace(/\s{2,}/g, ' ');
    cleaned.push(indent + packed);
  }

  let result = cleaned.join('\n');
  if (!isPy) {
    result = result
      .replace(/\n\s*/g, ' ')
      .replace(/\s*([{};])\s*/g, '$1')
      .trim();
  }

  stringVault.forEach((str, idx) => {
    result = result.split(`__STR${idx}__`).join(str);
  });
  return result.trim();
}

function applyPhraseAliases(
  bodyText: string,
  minWords = 5,
  minCount = 2
): { header: string; body: string; applied: number; skipped: number } {
  const phraseStats = new Map<string, { exact: string; count: number; wordCount: number }>();
  const segments = bodyText.split(/([.;:\n|]+)/);
  for (const seg of segments) {
    if (/^[.;:\n|]+$/.test(seg)) continue;
    const words = seg.trim().split(/\s+/).filter(Boolean);
    if (words.length < minWords) continue;
    for (let i = 0; i <= words.length - minWords; i++) {
      const maxLen = Math.min(words.length - i, 8);
      for (let len = minWords; len <= maxLen; len++) {
        const slice = words.slice(i, i + len);
        if (
          slice.some(
            (w) => /^(?:p\d+|w\d+)$/.test(w) || PROTECTED_WORDS.has(w.toLowerCase())
          )
        ) {
          continue;
        }
        const exact = slice.join(' ');
        const norm = exact.toLowerCase();
        const existing = phraseStats.get(norm);
        if (existing) {
          existing.count += 1;
        } else {
          phraseStats.set(norm, { exact, count: 1, wordCount: len });
        }
      }
    }
  }

  const ranked = Array.from(phraseStats.values())
    .filter((info) => info.count >= minCount)
    .sort((a, b) => b.wordCount * b.count - a.wordCount * a.count);

  let body = bodyText;
  const legend: string[] = [];
  let skipped = 0;
  let pIdx = 0;
  for (const info of ranked) {
    const escaped = info.exact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<!\\S)${escaped}(?!\\S)`, 'g');
    const matches = body.match(pattern);
    if (!matches || matches.length < minCount) continue;
    const tag = `p${pIdx}`;
    const nextLegend = [...legend, `${tag}=${info.exact}`];
    const nextBody = body.replace(pattern, tag);
    const fullCandidate = `PHRASES:${nextLegend.join('|')}\n${nextBody}`;
    const currentFull =
      legend.length > 0 ? `PHRASES:${legend.join('|')}\n${body}` : body;
    if (estimateTokens(fullCandidate) < estimateTokens(currentFull)) {
      legend.push(`${tag}=${info.exact}`);
      body = nextBody;
      pIdx++;
    } else {
      skipped++;
    }
  }

  return {
    header: legend.length > 0 ? `PHRASES:${legend.join('|')}` : '',
    body,
    applied: legend.length,
    skipped,
  };
}

function applyWordAliases(
  bodyText: string,
  minWordLen: number,
  minCount = 2
): { header: string; body: string; applied: number; skipped: number } {
  const wordFreq = new Map<string, number>();
  const candRegex = new RegExp(`\\b[a-z]{${minWordLen},}\\b`, 'g');
  const matches = bodyText.match(candRegex) || [];
  for (const w of matches) {
    if (PROTECTED_WORDS.has(w) || /^(?:p|w)\d+$/.test(w)) continue;
    wordFreq.set(w, (wordFreq.get(w) || 0) + 1);
  }
  const ranked = Array.from(wordFreq.entries())
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[0].length * b[1] - a[0].length * a[1]);

  let body = bodyText;
  const legend: string[] = [];
  let skipped = 0;
  let wIdx = 0;
  for (const [word] of ranked) {
    const pattern = new RegExp(`\\b${word}\\b`, 'g');
    const countNow = (body.match(pattern) || []).length;
    if (countNow < minCount) continue;
    const tag = `w${wIdx}`;
    const nextLegend = [...legend, `${tag}=${word}`];
    const nextBody = body.replace(pattern, tag);
    const fullCandidate = `MAP:${nextLegend.join('|')}\n${nextBody}`;
    const currentFull =
      legend.length > 0 ? `MAP:${legend.join('|')}\n${body}` : body;
    if (estimateTokens(fullCandidate) < estimateTokens(currentFull)) {
      legend.push(`${tag}=${word}`);
      body = nextBody;
      wIdx++;
    } else {
      skipped++;
    }
  }

  return {
    header: legend.length > 0 ? `MAP:${legend.join('|')}` : '',
    body,
    applied: legend.length,
    skipped,
  };
}

/**
 * Compress prose for model-facing inputs.
 * Note: For strict verbatim-quote steps (Step 1/2/4), disable aliasing so exact
 * quoted substrings stay intact. Pass `allowAliases: false` when quoting verbatim.
 */
export function reduceTokenCount(
  input: string,
  mode: CompressionMode = 'safe',
  options?: { allowAliases?: boolean }
): TokenReductionResult {
  const originalTokens = estimateTokens(input);
  if (mode === 'off' || !input.trim()) {
    return {
      text: input,
      originalTokens,
      reducedTokens: originalTokens,
      savedTokens: 0,
      savedPct: 0,
      detectedType: detectType(input),
      diagnostics: mode === 'off' ? 'Compression off' : 'Empty input',
      applied: false,
    };
  }

  const detectedType = detectType(input);
  let candidate = input;
  let diagnostics = '';

  if (detectedType === 'json') {
    candidate = compressJson(input);
    diagnostics = 'Minified JSON structure';
  } else if (detectedType === 'code') {
    candidate = compressCode(input, mode);
    diagnostics = `Compressed code (${mode})`;
  } else {
    const isAggressive = mode === 'aggressive';
    const allowAliases = options?.allowAliases ?? isAggressive;
    const droppableSet = isAggressive
      ? AGGRESSIVE_DROPPABLE_WORDS
      : SAFE_DROPPABLE_WORDS;

    const vault = new Map<string, string>();
    let counter = 0;
    const stash = (value: string) => {
      const key = `ZXPRT${counter++}XZ`;
      vault.set(key, value);
      return key;
    };

    let working = input.replace(
      /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|https?:\/\/\S+|\b\d+(?:[.,:/-]\d+)*%?\b|\b[a-zA-Z]+n't\b|\b[a-zA-Z]+(?:-[a-zA-Z0-9]+)+\b/g,
      (m) => stash(m)
    );

    working = working.replace(/\b[a-zA-Z']+\b/g, (word) =>
      PROTECTED_WORDS.has(word.toLowerCase()) ? stash(word) : word
    );

    for (const [pattern, replacement] of SHORTHAND_RULES) {
      working = working.replace(pattern, replacement);
    }

    if (isAggressive) {
      working = working.replace(/\b[a-zA-Z]+\b/g, (word) =>
        droppableSet.has(word.toLowerCase()) ? '' : word
      );
    } else {
      // Safe mode drops only filler intensifiers/articles outside protected terms
      working = working.replace(/\b(?:really|very|quite|simply|merely|honestly|literally|please)\b/gi, '');
    }

    working = working
      .replace(/\n[ \t]+[-*•]\s+/g, ' | ')
      .replace(/\n[-*•]\s+/g, '; ');

    if (isAggressive) {
      working = working
        .replace(/\.\s+(?=[A-Z0-9])/g, '; ')
        .replace(/\n+(?=\d+\.\s)/g, '; ')
        .replace(/:\s*\n+/g, ': ')
        .replace(/\n+/g, '; ');
    }

    working = working
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{2,}/g, '\n')
      .replace(/\s+([,.;:!?|])/g, '$1')
      .replace(/;\s*;+/g, ';')
      .replace(/\|\s+/g, '|')
      .replace(/^[;|\s]+|[.;\s]+$/g, '');

    const sortedKeys = Array.from(vault.keys()).sort((a, b) => b.length - a.length);
    for (const key of sortedKeys) {
      working = working.split(key).join(vault.get(key) || '');
    }

    working = working
      .replace(/(^|[\s([{-])-\s+([A-Za-z0-9])/g, '$1$2')
      .replace(/([A-Za-z0-9])\s+-([\s)\]}.,;:|!?]|$)/g, '$1$2')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if (allowAliases) {
      const phraseRes = applyPhraseAliases(working, 5, 2);
      const wordRes = applyWordAliases(phraseRes.body, isAggressive ? 5 : 7, 2);
      const headers = [phraseRes.header, wordRes.header].filter(Boolean);
      candidate =
        headers.length > 0 ? `${headers.join('\n')}\n${wordRes.body}` : wordRes.body;
      diagnostics = `Phrase vars: ${phraseRes.applied} kept (${phraseRes.skipped} skipped) | Word vars: ${wordRes.applied} kept (${wordRes.skipped} skipped)`;
    } else {
      candidate = working;
      diagnostics = `Whitespace, bullets & filler trimmed (${mode} mode)`;
    }
  }

  let reducedTokens = estimateTokens(candidate);
  let applied = true;
  if (reducedTokens >= originalTokens) {
    candidate = input;
    reducedTokens = originalTokens;
    applied = false;
    diagnostics = 'Original already compact; kept unchanged';
  }

  const savedTokens = Math.max(0, originalTokens - reducedTokens);
  const savedPct =
    originalTokens > 0 ? Math.round((savedTokens / originalTokens) * 1000) / 10 : 0;

  return {
    text: candidate,
    originalTokens,
    reducedTokens,
    savedTokens,
    savedPct,
    detectedType,
    diagnostics,
    applied,
  };
}
