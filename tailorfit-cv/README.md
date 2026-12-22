# TailorFit CV

TailorFit CV adapts your master resume and cover letter to a job description while keeping every number, date, tool, title, and employer true to your source documents. Unmatched requirements appear as gaps instead of invented claims.

## How the four-step pipeline works

1. **Extract requirements verbatim.** TailorFit CV reads the job posting before checking your resume and lists each requirement with its exact wording, category (`required`, `preferred`, `responsibility`, `domain term`, or `unclear`), frequency, and source sentence.
2. **Map evidence from your sources.** Each requirement maps against your master resume and any checked supporting documents as `direct`, `adjacent`, or `gap`.
3. **Focus, categorize, and draft.** TailorFit CV keeps requirement-matched bullets and skills plus a small set of strong highlights, groups role bullets by theme, splits long paragraph bullets, and writes an evidence-backed cover letter when selected. Unrelated backlog bullets and extra skills move to the omitted list.
4. **Audit factual claims.** A verification pass compares numbers, percentages, dates, tools, and acronyms in the active draft against your source text and flags unsupported additions.

## Drafting engines

Pick the engine that fits your API quota and phrasing preferences:

| Engine | How it runs | Token cost | Best use |
| --- | --- | --- | --- |
| **No AI** (default / public free mode) | Runs all 4 steps and PDF text parsing locally in code | 0 tokens | Free public usage, high-volume runs, zero quota |
| **Hybrid AI** | Runs extraction, mapping, and fact auditing locally; runs 1 compressed Gemini call for Step 3 phrasing | ~70–85% fewer tokens than Pure AI | Natural phrasing polish (owner / remixed workspace) |
| **Pure AI** | Runs all 4 pipeline steps through Gemini with prompt compression | Full 4-call budget | Maximum language nuance (owner / remixed workspace) |

## Free public access and Remix for AI mode

The published version of TailorFit CV runs in **Free Local Mode (0 AI tokens)** for all visitors:

- Anyone can tailor resumes, map requirements, draft bulleted cover letters, upload text-based PDF/TXT/Markdown files, audit facts, and export PDFs without an API key.
- **Hybrid AI**, **Pure AI**, and image OCR are restricted on the server to the verified app owner (`AI_OWNER_EMAIL`) so public visitors never drain the host's Gemini quota.

### How to remix the app and use your own Gemini quota

When someone remixes TailorFit CV, AI Studio does **not** copy your Secrets or `GEMINI_API_KEY`—each remixer starts clean with zero keys from you.

To run **Hybrid AI**, **Pure AI**, or scanned image OCR under your own Gemini quota:

1. Open **TailorFit CV** in Google AI Studio and select **Remix** in the top toolbar to copy the project into your own AI Studio workspace.
2. Create an API key in Google AI Studio at `aistudio.google.com/apikey` by selecting **Create API key**.
3. Open **Settings → Secrets** in your remixed workspace and add:
   - `GEMINI_API_KEY`: paste your Gemini API key.
   - `AI_OWNER_EMAIL`: enter your Google email address so only your signed-in account can use AI modes (or set it to `*` if your workspace is private to you).
4. If you also want Google Sign-In and cloud storage on your remixed URL, provision Firebase in your workspace (or add your remixed URL under **Firebase Console → Authentication → Settings → Authorized domains**), then click **Sign in** to unlock **Hybrid AI** and **Pure AI**.

## Saved compressed vault

When you upload or edit your master resume or supporting documents, TailorFit CV parses and compresses them once and stores that internal vault against a content fingerprint. Until you change your master resume or upload new supporting material, future rewrites reuse the saved vault:

- **No AI mode** reads the pre-parsed resume and compressed supporting text directly without re-parsing raw input.
- **Hybrid AI mode** filters the cached vault against matched requirements first, dropping unrelated legacy bullets and non-matching sections of supporting documents before calling Gemini.

## Step-by-step usage guide

### 1. Add your master resume and supporting docs

1. Open the **Editor** tab to paste your master resume or upload a PDF, TXT, Markdown, or (when AI mode is active) image file.
   - Text-based PDF, TXT, and Markdown files parse locally with zero Gemini API tokens.
   - Scanned image PDFs and image uploads fall back to `/api/extract-document` when AI mode is unlocked for your account.
2. Open the **Docs** tab to store extra reference material such as project notes, performance reviews, or publications.
3. Select **Use when tailoring** on each supporting document you want included.
   - A green status note below the list confirms when your compressed vault is cached for future **No AI** and **Hybrid AI** runs.

### 2. Paste the job description

1. Enter an optional **Job title** and **Company** if you want them pinned, or leave them blank to detect them from the posting.
2. Paste the full job description into the right panel.
3. To include a cover letter, select **Also draft a cover letter**, choose **Short (~220 words)** or **Standard (~340 words)**, and add an optional personal note.

### 3. Run the draft and inspect the five review tabs

Select **No AI (0 tokens)**, **Hybrid AI (1 call)**, or **Pure AI (4 calls)**, then select **Tailor resume** (or **Tailor resume & letter**). TailorFit CV opens five review tabs:

- **Tailored resume:** Read the side-by-side layout or switch to live rich-text editing. Toggle grouped bullet categories, click any bullet to inspect its original line and source quote, or open the **Omitted items** panel to see pruned backlog lines.
- **Requirements:** View the extracted requirements table filtered by `direct`, `adjacent`, or `gap`. For real experience missing from your master resume, add a verified line via the quick-add box and re-run.
- **Changes:** Review every summary or bullet edit with before/after wording and restore individual original lines in one click.
- **Fact audit:** Check the verification table for any flagged numbers, tools, or dates, or re-run the audit after manual edits.
- **Cover letter:** Read the structured letter (2-sentence opening, `Topic: Evidence` bullet points, and short closing), switch between **Formatted view** and **Edit text**, or select **Format as bullets** to break dense blocks into bullets. Adjust length, personal notes, or rewrite instructions in the right sidebar.

### 4. Save and export

- **Account sync or browser storage:** Sign in with Google to save your documents, drafts, and token usage to your account, or stay signed out to keep everything in local browser storage.
- **Export options:** Download formatted **PDF** files (resume or cover letter), **Markdown**, or **plain text**, or copy text directly to your clipboard.
- **Saved drafts:** Reopen past applications from the **Saved** tab.

## Token budget and compression controls

The bar above the workspace tracks tokens used, tokens remaining, and tokens saved by scripts and compression, alerting you at 90% of your set budget. Open **Budget** to adjust your tracking limit, reset counters, or switch prompt compression between **Off**, **Safe** (default), and **Aggressive**. Compression applies only to model-facing prompts; exported resumes and cover letters always stay plain English, with numbers, negations, URLs, and quoted terms preserved.

## Run locally

**Prerequisites:** Node.js 20+ and npm.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables:
   - Copy `.env.example` to `.env` if needed.
   - Set `GEMINI_API_KEY` and `AI_OWNER_EMAIL` (your Google email, or `*` locally) for **Hybrid AI**, **Pure AI**, or image OCR.
   - **No AI** mode and text-based PDF/TXT/Markdown uploads work with no `GEMINI_API_KEY`, or when `PUBLIC_FREE_MODE="true"`.

3. Start the development server on port `3000`:

   ```bash
   npm run dev
   ```

4. Check types and build for production:

   ```bash
   npm run lint
   npm run build
   ```
