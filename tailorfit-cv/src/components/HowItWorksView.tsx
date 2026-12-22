import { BUNDLED_SKILLS, TOKEN_REDUCTION_POLICY } from '../shared/styleGuides';

interface HowItWorksViewProps {
  aiEnabled?: boolean;
  ownerLocked?: boolean;
  onGoToEditor: () => void;
}

const STEPS = [
  {
    number: '01.',
    title: 'Extract the requirements verbatim',
    body: 'Scans the job posting first—before looking at your resume. In No AI and Hybrid modes, deterministic scripts extract each requirement using 0 tokens; in Pure AI mode, Gemini performs the extraction with prompt compression.',
  },
  {
    number: '02.',
    title: 'Map your documents to each requirement',
    body: 'Matches requirements against your master resume and checked supporting docs as direct, adjacent, or gap. No AI and Hybrid modes save a pre-compressed, pre-parsed copy of your master resume and supporting docs internally until you update them, then match locally using canonical synonyms and whole-term boundaries; Pure AI delegates semantic matching to the model.',
  },
  {
    number: '03.',
    title: 'Select, tighten, and categorize supported content',
    body: 'Keeps the bullets and skills that match the posting plus a few strongest additional highlights (trimming unrelated items before any AI call), categorizes bullets, and writes a bulleted evidence-backed cover letter. Run at 0 tokens with No AI, 1 focused pass from the cached compressed vault in Hybrid AI, or full generation in Pure AI.',
  },
  {
    number: '04.',
    title: 'Audit every claim against your sources',
    body: 'Checks numbers, percentages, dates, tools, and claims in the active draft against your master resume and supporting docs. No AI and Hybrid modes audit deterministically at 0 tokens; Pure AI runs an independent AI audit pass.',
  },
];

export function HowItWorksView({
  aiEnabled = true,
  ownerLocked = false,
  onGoToEditor,
}: HowItWorksViewProps) {
  return (
    <div className="mx-auto max-w-[820px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        How this works
      </h1>
      <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
        {aiEnabled
          ? 'Choose between three drafting engines: No AI (0 tokens, all 4 steps via internal scripts), Hybrid AI (1 compressed polish call for Step 3), or Pure AI (all 4 pipeline steps run with Gemini when you have ample quota).'
          : 'This public deployment runs in Free Local Mode (0 AI tokens). All four tailoring steps and text-based PDF extraction run locally in code—no Gemini API key or AI quota required.'}
      </p>

      <div className="mt-8 divide-y divide-line border-y border-line">
        {STEPS.map((item) => (
          <div
            key={item.number}
            className="grid grid-cols-1 gap-2 py-5 sm:grid-cols-[44px_1fr] sm:gap-4"
          >
            <span className="font-mono text-xs text-ink-soft tabular-nums pt-0.5">
              {item.number}
            </span>
            <div>
              <h2 className="text-sm font-semibold text-ink">{item.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                {item.body}
              </p>
            </div>
          </div>
        ))}
      </div>

      <section className="mt-10">
        <h2 className="text-base font-semibold text-ink">
          Bundled writing and token-reduction guides
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          These rules are stored locally inside the app, so nothing is re-fetched when you tailor a resume. {TOKEN_REDUCTION_POLICY}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {BUNDLED_SKILLS.map((skill) => (
            <div key={skill.id} className="paper-sheet rounded-lg p-4">
              <h3 className="text-sm font-semibold text-ink">{skill.name}</h3>
              <p className="mt-0.5 font-mono text-[11px] text-ink-soft break-all">
                {skill.source}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                {skill.summary}
              </p>
              <ul className="mt-2.5 space-y-1 text-xs text-ink-muted">
                {skill.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-accent"
                    />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10 paper-sheet rounded-lg p-5 sm:p-6">
        <h2 className="text-base font-semibold text-ink">
          Use AI modes with your own Gemini quota (Remix guide)
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          {ownerLocked && !aiEnabled
            ? 'On this public URL, AI drafting modes are locked to the app owner so anyone can use the local engine for free. No personal API keys transfer when you remix—to unlock Hybrid AI, Pure AI, and image OCR under your own Gemini quota, remix a copy in Google AI Studio:'
            : 'Anyone can copy TailorFit CV into their own Google AI Studio workspace—without copying any existing API keys—to run Hybrid AI, Pure AI, and scanned image OCR under their own Gemini API quota:'}
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs leading-relaxed text-ink-muted">
          <li>
            Open the TailorFit CV workspace in Google AI Studio and select{' '}
            <span className="font-semibold text-ink">Remix</span> from the top toolbar to copy the project into your own account.
          </li>
          <li>
            Create your personal Gemini key at{' '}
            <span className="font-mono text-[11px] text-ink">aistudio.google.com/apikey</span>{' '}
            by selecting <span className="font-semibold text-ink">Create API key</span>.
          </li>
          <li>
            In your remixed workspace, open{' '}
            <span className="font-semibold text-ink">Settings → Secrets</span> and add{' '}
            <span className="font-mono text-[11px] text-ink">GEMINI_API_KEY</span> with your key, plus{' '}
            <span className="font-mono text-[11px] text-ink">AI_OWNER_EMAIL</span> set to your Google email (or <span className="font-mono text-[11px] text-ink">*</span> for a private workspace).
          </li>
          <li>
            Set up Firebase for your remixed URL (or add your URL to Firebase Authentication Authorized domains), then click{' '}
            <span className="font-semibold text-ink">Sign in</span> with that Google account to unlock <span className="font-semibold text-ink">Hybrid AI</span> and <span className="font-semibold text-ink">Pure AI</span>.
          </li>
        </ol>
      </section>

      <section className="mt-8 border-t border-line pt-6 text-xs leading-relaxed text-ink-soft space-y-2">
        <p>
          <span className="font-medium text-ink">Accounts and storage:</span>{' '}
          When you sign in with Google, your master resume, supporting documents, saved drafts, and token counter are stored privately in your own account. If you stay signed out, they stay locally in this browser.
        </p>
        <p>
          <span className="font-medium text-ink">PDF parsing &amp; API usage:</span>{' '}
          Text-based PDFs, TXT, and Markdown files parse locally using 0 Gemini tokens. This app never asks you to paste raw API keys into the browser.
        </p>
      </section>

      <div className="mt-8">
        <button
          type="button"
          onClick={onGoToEditor}
          className="cursor-pointer rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
        >
          Open the editor
        </button>
      </div>
    </div>
  );
}
