/**
 * Bundled locally from user-specified style and token-reduction guides:
 * - hymanshu/tw-skills/google-dev-style-guide-formatting
 * - hymanshu/tw-skills/google-dev-style-guide-grammar
 * - hymanshu/tw-skills/humanize
 * - hymanshu/tw-skills/reduce-token-count
 *
 * Kept inline as compact constants so zero network fetching happens at runtime.
 */

export interface BundledSkillInfo {
  id: string;
  name: string;
  source: string;
  summary: string;
  highlights: string[];
}

/** Compact model-facing rules applied to resume bullet & summary rewrites (Step 3). */
export const RESUME_WRITING_GUIDES = `Style & prose rules (Google Dev Style Guide formatting + grammar + humanize):
- Bullet brevity (NO large paragraphs): Avoid large, bulky paragraph-type bullet points. Keep each bullet point crisp, concise, and scannable (1–2 lines, under 25–30 words). Never combine multiple distinct achievements into a sprawling multi-sentence block. Focus on a strong active verb, concrete technical context, and measurable result.
- Grouping & categorization: Group and categorize experience bullets by functional theme (e.g. Architecture & Systems, Performance & Optimization, Delivery & CI/CD, Leadership & Collaboration) so roles are effortless to scan. Order categorized bullets cohesively within each role.
- Grammar: Active voice with clear actor; keep subject, verb, and object direct and close. Match consistent past tense for prior roles and present tense for current roles. Prefer plain verbs ("use", "build", "run", "write", "fix", "cut"), never "utilize", "make use of", "leverage", "spearhead", "foster", "elevate", or "unlock".
- Abbreviations: Omit periods in acronyms/initialisms. Never use abbreviations as verbs ("Use SSH to connect", not "ssh into"). Keep universally known terms (API, SQL, PDF, HTML, URL) as-is. Avoid "etc.", "i.e.", or "e.g." in prose summaries.
- Formatting: Keep bullets syntactically parallel; start each bullet with a strong plain verb and capitalize the first word. Use numerals for 10+, percentages (no space before %), and technical quantities; keep exact original numbers/units verbatim (never alter or invent numbers). Use hyphens without spaces for ranges when rewriting new prose, but preserve master resume dates verbatim. Single-idea paragraphs for summaries (2–3 concise sentences).
- Humanize (no AI tells): Apply the deletion test—cut filler openers, staged run-ups, significance inflation, vague attribution, hype ("seamless", "robust", "dynamic", "results-driven", "proven track record"), trailing "-ing" summary clauses, not-X-but-Y contrasts, em-dash overuse, and empty slogan closers. Vary sentence length naturally. Keep technical literals, tool names, metrics, titles, and dates exact.`;

/** Compact model-facing rules applied to cover letter generation. */
export const COVER_LETTER_GUIDES = `Style & prose rules (Google Dev Style Guide grammar/formatting + humanize):
- Convincing & evidence-backed: Write a compelling, highly convincing cover letter that clearly shows the candidate has already done the job being asked. For each (or most) key JD requirements where evidence exists, provide a concrete justification from the resume/supporting docs proving how they meet that requirement.
- Scannable structure (NO large paragraphs): Avoid large monolithic paragraphs. Structure the letter with:
  1. A short, direct opening paragraph (2–3 sentences) introducing candidate's background and interest in the specific role.
  2. A series of clean, focused bullet points where each bullet connects a core requirement from the JD with concrete justification and evidence from the candidate's actual work (specific systems built, tools used, scale, metrics, achievements, or responsibilities). Phrase each bullet naturally and persuasively so the evidence justifies fitness—do NOT format as a dry or robotic lookup table.
  3. A short, confident closing paragraph (2 sentences) highlighting readiness to contribute immediately and inviting a conversation.
- Grounding: Every tool, metric, project, and title mentioned must be strictly grounded in the source documents. Never invent facts.
- Apply deletion test: cut filler openers ("I am writing to express my keen interest"), staged run-ups, not-X-but-Y contrasts, trailing "-ing" clauses, significance inflation, em-dash overuse, and empty slogan closers.
- Ban stock clichés: thrilled, passionate, dynamic, results-driven, synergy, leverage, utilize, spearheaded, proven track record, seasoned, fast-paced, hit the ground running, esteemed, seamlessly, foster, elevate, unlock, robust.
- Plain everyday verbs: write like a knowledgeable peer respecting a busy hiring manager's time. Use numerals for percentages and quantities verbatim from the source material.`;

/** Compact token-reduction principle note shown in UI and followed in backend prompt design. */
export const TOKEN_REDUCTION_POLICY = `Model-facing inputs only: deterministic compression preserves negations (not, never, only, except), modals (must, should, shall), conditions (if, unless, before, after), numbers, percentages, URLs, quoted text, and hyphenated technical terms verbatim. Reader-facing resume and cover letter outputs never use compressed or shorthand English.`;

export const BUNDLED_SKILLS: BundledSkillInfo[] = [
  {
    id: 'google-dev-formatting',
    name: 'Google Dev Style Guide: Formatting',
    source: 'hymanshu/tw-skills/google-dev-style-guide-formatting',
    summary:
      'Controls scannability, parallel bullet lists, single-idea summary paragraphs, consistent numbers, and percentages.',
    highlights: [
      'Single-idea paragraphs with key facts first and left-aligned flow',
      'Syntactically parallel bullets with consistent capitalization',
      'Numerals for 10+, technical quantities, and percentages with no space before %',
      'No filler list endings like "etc." or "and so on"',
    ],
  },
  {
    id: 'google-dev-grammar',
    name: 'Google Dev Style Guide: Grammar',
    source: 'hymanshu/tw-skills/google-dev-style-guide-grammar',
    summary:
      'Enforces active voice, plain verbs, tense consistency, and clean abbreviation usage across summaries, bullets, and cover letters.',
    highlights: [
      'Active voice with direct subject-verb-object phrasing',
      'Plain verbs ("use", "build", "fix") instead of "utilize" or "make use of"',
      'No abbreviations used as verbs; consistent acronym formatting',
      'Present/past tense consistency without hypothetical hedging',
    ],
  },
  {
    id: 'humanize',
    name: 'Humanize',
    source: 'hymanshu/tw-skills/humanize',
    summary:
      'Strips generic AI phrasing, padded intros, hype, and formulaic sentence patterns while protecting exact technical facts.',
    highlights: [
      'Deletion test: removes lines that add no fact, scope, or consequence',
      'Blocks not-X-but-Y contrasts, staged run-ups, trailing -ing clauses, and slogan closers',
      'Removes stock filler ("seamless", "robust", "leverage", "spearheaded", "proven track record")',
      'Protects tool names, numbers, dates, titles, and quoted literals verbatim',
    ],
  },
  {
    id: 'reduce-token-count',
    name: 'Reduce Token Count (skill + deterministic script)',
    source: 'hymanshu/tw-skills/reduce-token-count & hymanshu/tw-tools/reduce-token-count',
    summary:
      'Compresses model-facing context deterministically before calling Gemini while protecting negations, modals, numbers, quotes, and URLs.',
    highlights: [
      'Model-facing inputs only — resume and cover letter output always stays natural English',
      'Vaults quoted text, URLs, numbers, percentages, hyphenated terms, and negations verbatim',
      'Supports Off, Safe (default), and Aggressive compression with exact before/after savings',
      'Applies phrase/word aliasing only when net token count strictly decreases',
    ],
  },
];
