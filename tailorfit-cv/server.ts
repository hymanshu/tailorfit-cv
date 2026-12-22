import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { extractTextItems, type StructuredTextItem } from 'unpdf';
import {
  COVER_LETTER_GUIDES,
  RESUME_WRITING_GUIDES,
} from './src/shared/styleGuides.ts';
import {
  estimateTokens,
  reduceTokenCount,
  type CompressionMode,
} from './src/shared/tokenReducer.ts';
import {
  formatCoverLetterScannable,
  parseResume,
  scriptGenerateCoverLetter,
  scriptStep1Extract,
  scriptStep2Map,
  scriptStep3Tailor,
  scriptStep4Audit,
} from './src/shared/localEngine.ts';
import {
  buildCompressedSourceVault,
  buildFocusedHybridSource,
  computeSourceSignature,
  isValidCompressedVault,
  type CompressedSourceVault,
} from './src/shared/sourceVault.ts';
import type { DraftingMode } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'gemini-helium';
const DEFAULT_AI_OWNER_EMAIL_SHA256 =
  '36bb1bfe04ba6fc23021d043102c05af9669d1e9dce4384031b529911df01486';
const PRIMARY_PROJECT_ID = 'quirky-pod-03zd3';

function readFirebaseClientConfig(): { apiKey: string; projectId: string } {
  try {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      'utf8'
    );
    const parsed = JSON.parse(raw) as { apiKey?: string; projectId?: string };
    return {
      apiKey: String(parsed.apiKey || '').trim(),
      projectId: String(parsed.projectId || '').trim(),
    };
  } catch {
    return { apiKey: '', projectId: '' };
  }
}

const FIREBASE_CONFIG = readFirebaseClientConfig();
const FIREBASE_WEB_API_KEY = FIREBASE_CONFIG.apiKey;

function matchesExpectedOwnerEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const configured = process.env.AI_OWNER_EMAIL?.trim().toLowerCase();
  if (configured === '*' || configured === 'open' || configured === 'none') {
    return true;
  }
  if (configured) {
    return normalized === configured;
  }
  const digest = crypto.createHash('sha256').update(normalized).digest('hex');
  return digest === DEFAULT_AI_OWNER_EMAIL_SHA256;
}

function isOwnerLockActive(): boolean {
  const configured = process.env.AI_OWNER_EMAIL?.trim().toLowerCase();
  if (configured === '*' || configured === 'open' || configured === 'none') {
    return false;
  }
  if (configured) return true;
  return (
    FIREBASE_CONFIG.projectId === PRIMARY_PROJECT_ID ||
    (process.env.APP_URL || '').includes('zr6y6ifl5dl5ffgnhe3atn-322199372801')
  );
}

function isAiAvailable(): boolean {
  if (process.env.PUBLIC_FREE_MODE === 'true') return false;
  const key = process.env.GEMINI_API_KEY?.trim() || '';
  return key.length > 0 && key !== 'MY_GEMINI_API_KEY';
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

const tokenVerifyCache = new Map<
  string,
  { user: VerifiedFirebaseUser | null; expiresAt: number }
>();

async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) return null;

  const now = Date.now();
  const cached = tokenVerifyCache.get(idToken);
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }

  if (!FIREBASE_WEB_API_KEY) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        FIREBASE_WEB_API_KEY
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) {
      tokenVerifyCache.set(idToken, { user: null, expiresAt: now + 30_000 });
      return null;
    }
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const fbUser = data?.users?.[0];
    if (!fbUser?.email) {
      tokenVerifyCache.set(idToken, { user: null, expiresAt: now + 30_000 });
      return null;
    }
    const verified: VerifiedFirebaseUser = {
      uid: String(fbUser.localId || ''),
      email: String(fbUser.email).toLowerCase(),
      emailVerified: Boolean(fbUser.emailVerified),
    };
    if (tokenVerifyCache.size > 200) {
      tokenVerifyCache.clear();
    }
    tokenVerifyCache.set(idToken, { user: verified, expiresAt: now + 60_000 });
    return verified;
  } catch {
    return null;
  }
}

async function resolveAiAccess(req: Request): Promise<{
  aiEnabled: boolean;
  ownerOnly: boolean;
  signedInAsOwner: boolean;
  reason: string | null;
}> {
  if (!isAiAvailable()) {
    return {
      aiEnabled: false,
      ownerOnly: false,
      signedInAsOwner: false,
      reason: 'AI modes are turned off on this deployment.',
    };
  }
  if (!isOwnerLockActive()) {
    return {
      aiEnabled: true,
      ownerOnly: false,
      signedInAsOwner: false,
      reason: null,
    };
  }
  const verifiedUser = await verifyFirebaseBearerToken(req);
  const isOwner = Boolean(
    verifiedUser &&
      verifiedUser.emailVerified &&
      matchesExpectedOwnerEmail(verifiedUser.email)
  );
  if (!isOwner) {
    return {
      aiEnabled: false,
      ownerOnly: true,
      signedInAsOwner: false,
      reason:
        'AI modes on this published app are reserved for the owner. Use Free Local Mode (0 tokens) here, or remix this app in AI Studio with your own Gemini API key to enable AI modes.',
    };
  }
  return {
    aiEnabled: true,
    ownerOnly: true,
    signedInAsOwner: true,
    reason: null,
  };
}

let cachedAi: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!isAiAvailable()) {
    throw new Error('AI modes are turned off on this deployment. Please use No AI (0 tokens).');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

const app = express();
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});
app.use(express.json({ limit: '15mb' }));

function formatGeminiError(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; code?: number; message?: string } | undefined;
  const rawMessage = anyErr?.message || String(err);
  const statusCode = Number(anyErr?.status || anyErr?.code) || 500;

  if (!isAiAvailable()) {
    return {
      status: 400,
      message: 'AI modes are turned off on this deployment. Use No AI (0 tokens) instead.',
    };
  }

  if (statusCode === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMessage)) {
    return {
      status: 403,
      message: 'The API key was rejected. Please check your key in Settings > Secrets.',
    };
  }

  if (statusCode === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
    const retryMatch =
      rawMessage.match(/retry in\s+([\d.]+s|\d+\s*(?:seconds?|minutes?|hours?))/i) ||
      rawMessage.match(/"retryDelay"\s*:\s*"([^"]+)"/i);
    const isDaily = /per\s*day|PerDay|daily/i.test(rawMessage);
    const isPerMinute = /per\s*minute|PerMinute/i.test(rawMessage);

    if (retryMatch?.[1]) {
      return {
        status: 429,
        message: `Rate limit reached. Please wait ${retryMatch[1]} and try again.`,
      };
    }
    if (isDaily) {
      return {
        status: 429,
        message:
          'Daily quota reached (free-tier daily quotas reset at midnight Pacific Time). You can also switch to a billing-enabled key in Settings > Secrets.',
      };
    }
    if (isPerMinute) {
      return {
        status: 429,
        message:
          'Per-minute rate limit reached. Wait about 60 seconds and try again (each tailor run uses 4 quick calls).',
      };
    }
    return {
      status: 429,
      message:
        'Rate limit or quota reached. If it is a per-minute limit, wait about 60 seconds; if it is a daily free-tier limit, it resets at midnight Pacific Time (or switch to a billing-enabled key in Settings > Secrets).',
    };
  }

  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    message: rawMessage || 'Something went wrong while processing your request.',
  };
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const anyErr = err as { status?: number; message?: string } | undefined;
      const isTransient =
        anyErr?.status === 503 ||
        anyErr?.status === 504 ||
        /temporarily unavailable|timeout|ECONNRESET/i.test(anyErr?.message || '');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
  throw lastError;
}

function parseJsonResponse<T>(rawText: string, label: string): T {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`Empty response during ${label}.`);
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error(`Could not read JSON output during ${label}.`);
    }
    return JSON.parse(match[0]) as T;
  }
}

/* ---------- JSON Schemas for the 4-step pipeline ---------- */

const STEP1_EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    detectedJobTitle: { type: 'string' },
    detectedCompany: { type: 'string' },
    requirements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          requirement: { type: 'string' },
          type: {
            type: 'string',
            enum: ['required', 'preferred', 'responsibility', 'domain term', 'unclear'],
          },
          count: { type: 'integer' },
          sourceSentence: { type: 'string' },
        },
        required: ['id', 'requirement', 'type', 'count', 'sourceSentence'],
      },
    },
  },
  required: ['detectedJobTitle', 'detectedCompany', 'requirements'],
};

const STEP2_MAP_SCHEMA = {
  type: 'object',
  properties: {
    mappings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          requirementId: { type: 'string' },
          requirement: { type: 'string' },
          evidence: { type: 'string' },
          matchType: { type: 'string', enum: ['direct', 'adjacent', 'gap'] },
          matchNote: { type: 'string' },
          placement: { type: 'string' },
        },
        required: [
          'id',
          'requirementId',
          'requirement',
          'evidence',
          'matchType',
          'matchNote',
          'placement',
        ],
      },
    },
  },
  required: ['mappings'],
};

const STEP3_REWRITE_SCHEMA = {
  type: 'object',
  properties: {
    candidate: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        contactLine: { type: 'string' },
      },
      required: ['name', 'contactLine'],
    },
    summary: {
      type: 'object',
      properties: {
        original: { type: 'string' },
        tailored: { type: 'string' },
        sourceQuote: { type: 'string' },
        reason: { type: 'string' },
        changed: { type: 'boolean' },
      },
      required: ['original', 'tailored', 'sourceQuote', 'reason', 'changed'],
    },
    experience: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          role: { type: 'string' },
          company: { type: 'string' },
          location: { type: 'string' },
          dates: { type: 'string' },
          bullets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                original: { type: 'string' },
                tailored: { type: 'string' },
                sourceQuote: { type: 'string' },
                reason: { type: 'string' },
                changed: { type: 'boolean' },
                jdRequirement: { type: 'string' },
                category: { type: 'string' },
              },
              required: [
                'id',
                'original',
                'tailored',
                'sourceQuote',
                'reason',
                'changed',
                'jdRequirement',
              ],
            },
          },
        },
        required: ['id', 'role', 'company', 'location', 'dates', 'bullets'],
      },
    },
    skills: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          category: { type: 'string' },
          matchedJd: { type: 'boolean' },
        },
        required: ['name', 'category', 'matchedJd'],
      },
    },
    education: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line: { type: 'string' },
        },
        required: ['line'],
      },
    },
    certifications: {
      type: 'array',
      items: { type: 'string' },
    },
    otherSections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          items: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['heading', 'items'],
      },
    },
    omittedItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          section: { type: 'string' },
          text: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['section', 'text', 'reason'],
      },
    },
    unplacedNotes: { type: 'string' },
    coverLetter: {
      type: 'object',
      properties: {
        included: { type: 'boolean' },
        text: { type: 'string' },
        groundedPoints: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['included', 'text', 'groundedPoints'],
    },
  },
  required: [
    'candidate',
    'summary',
    'experience',
    'skills',
    'education',
    'certifications',
    'otherSections',
    'omittedItems',
    'unplacedNotes',
    'coverLetter',
  ],
};

const STEP4_AUDIT_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          tailoredText: { type: 'string' },
          closestMasterText: { type: 'string' },
          problem: {
            type: 'string',
            enum: [
              'new number',
              'changed number',
              'new tool',
              'changed tool',
              'changed title',
              'changed date',
              'changed degree',
              'upgraded seniority',
              'unsupported claim',
            ],
          },
          severity: { type: 'string', enum: ['high', 'low'] },
          note: { type: 'string' },
        },
        required: ['id', 'tailoredText', 'closestMasterText', 'problem', 'severity', 'note'],
      },
    },
    examinedChanges: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['findings', 'examinedChanges'],
};

const COVER_LETTER_SCHEMA = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    groundedPoints: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['text', 'groundedPoints'],
};

/* ---------- Shared helper to serialize tailored resume for Step 4 audit ---------- */

interface StructuredResume {
  candidate: { name: string; contactLine: string };
  summary: { original: string; tailored: string; changed: boolean; useOriginal?: boolean };
  experience: Array<{
    role: string;
    company: string;
    location: string;
    dates: string;
    bullets: Array<{ original: string; tailored: string; changed: boolean; useOriginal?: boolean }>;
  }>;
  skills: Array<{ name: string; category: string }>;
  education: Array<{ line: string }>;
  certifications?: string[];
  otherSections: Array<{ heading: string; items: string[] }>;
}

function serializeTailoredResumeForAudit(resume: StructuredResume): string {
  const lines: string[] = [];
  if (resume.candidate?.name) lines.push(resume.candidate.name);
  if (resume.candidate?.contactLine) lines.push(resume.candidate.contactLine);

  if (resume.skills?.length) {
    lines.push('', 'SKILLS');
    lines.push(resume.skills.map((s) => s.name).join(', '));
  }

  const summaryText = resume.summary?.useOriginal
    ? resume.summary.original
    : resume.summary?.tailored;
  if (summaryText?.trim()) {
    lines.push('', 'PROFESSIONAL SUMMARY', summaryText.trim());
  }

  if (resume.experience?.length) {
    lines.push('', 'PROFESSIONAL EXPERIENCE');
    for (const exp of resume.experience) {
      lines.push('');
      lines.push([exp.role, exp.company].filter(Boolean).join(' — '));
      const meta = [exp.location, exp.dates].filter(Boolean).join(' | ');
      if (meta) lines.push(meta);
      for (const b of exp.bullets ?? []) {
        const text = b.useOriginal ? b.original : b.tailored;
        if (text?.trim()) lines.push(`- ${text.trim()}`);
      }
    }
  }

  if (resume.education?.length || resume.certifications?.length) {
    lines.push('', 'EDUCATION & CERTIFICATIONS');
    for (const e of resume.education ?? []) {
      if (e.line?.trim()) lines.push(e.line.trim());
    }
    for (const c of resume.certifications ?? []) {
      if (c?.trim()) lines.push(c.trim());
    }
  }

  for (const sec of resume.otherSections ?? []) {
    if (!sec.items?.length) continue;
    lines.push('', sec.heading.toUpperCase());
    for (const item of sec.items) {
      if (item?.trim()) lines.push(`- ${item.trim()}`);
    }
  }

  return lines.join('\n').trim();
}

/* ---------- Token usage & supporting docs helpers ---------- */

interface UsageTotals {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimated: boolean;
  compressedSavedTokens: number;
  compressionMode: CompressionMode;
}

interface SupportingDocInput {
  title: string;
  text: string;
}

function normalizeCompressionMode(raw: unknown): CompressionMode {
  if (raw === 'off' || raw === 'aggressive') return raw;
  return 'safe';
}

function normalizeDraftingMode(raw: unknown): DraftingMode {
  if (raw === 'hybrid' || raw === 'ai') return raw;
  return 'scripted';
}

function normalizeSupportingDocs(raw: unknown): SupportingDocInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      title: String(item.title || 'Supporting document').trim().slice(0, 140),
      text: String(item.text || '').trim().slice(0, 25_000),
    }))
    .filter((doc) => doc.text.length >= 10)
    .slice(0, 10);
}

function buildSourceMaterial(masterResume: string, supportingDocs: SupportingDocInput[]): string {
  const parts = [`MASTER RESUME:\n${masterResume.trim()}`];
  for (const doc of supportingDocs) {
    parts.push(`\nSUPPORTING DOC (${doc.title}):\n${doc.text.trim()}`);
  }
  return parts.join('\n');
}

const serverVaultCache = new Map<string, CompressedSourceVault>();
const MAX_SERVER_VAULT_ENTRIES = 40;

function rememberVault(vault: CompressedSourceVault): void {
  if (serverVaultCache.has(vault.signature)) {
    serverVaultCache.delete(vault.signature);
  }
  serverVaultCache.set(vault.signature, vault);
  while (serverVaultCache.size > MAX_SERVER_VAULT_ENTRIES) {
    const oldestKey = serverVaultCache.keys().next().value;
    if (!oldestKey) break;
    serverVaultCache.delete(oldestKey);
  }
}

function resolveOrBuildVault(params: {
  resumeText: string;
  supportingDocs: SupportingDocInput[];
  incomingVault?: unknown;
  incomingSignature?: unknown;
}): CompressedSourceVault {
  const expectedSig = computeSourceSignature(params.resumeText, params.supportingDocs);
  if (typeof params.incomingSignature === 'string' && params.incomingSignature === expectedSig) {
    const cached = serverVaultCache.get(expectedSig);
    if (cached) return cached;
  }
  if (isValidCompressedVault(params.incomingVault, expectedSig)) {
    rememberVault(params.incomingVault);
    return params.incomingVault;
  }
  const existing = serverVaultCache.get(expectedSig);
  if (existing) return existing;
  const built = buildCompressedSourceVault(params.resumeText, params.supportingDocs);
  rememberVault(built);
  return built;
}

function readInteractionUsage(
  interaction: unknown,
  fallbackInputText: string,
  fallbackOutputText: string
): { inputTokens: number; outputTokens: number; estimated: boolean } {
  const raw = interaction as {
    usage?: {
      total_input_tokens?: number;
      input_tokens?: number;
      total_output_tokens?: number;
      output_tokens?: number;
      total_thought_tokens?: number;
    };
  };
  const u = raw?.usage;
  const realIn = u?.total_input_tokens ?? u?.input_tokens;
  const realOut =
    (u?.total_output_tokens ?? u?.output_tokens ?? 0) + (u?.total_thought_tokens ?? 0);

  if (typeof realIn === 'number' && realIn > 0) {
    return {
      inputTokens: Math.round(realIn),
      outputTokens: Math.round(realOut > 0 ? realOut : estimateTokens(fallbackOutputText)),
      estimated: false,
    };
  }
  return {
    inputTokens: estimateTokens(fallbackInputText),
    outputTokens: estimateTokens(fallbackOutputText),
    estimated: true,
  };
}

function addUsage(
  acc: UsageTotals,
  delta: { inputTokens: number; outputTokens: number; estimated: boolean },
  compressedSaved = 0
): void {
  acc.inputTokens += delta.inputTokens;
  acc.outputTokens += delta.outputTokens;
  acc.totalTokens = acc.inputTokens + acc.outputTokens;
  acc.estimated = acc.estimated || delta.estimated;
  acc.compressedSavedTokens += Math.max(0, compressedSaved);
}

function compressForModel(
  text: string,
  mode: CompressionMode
): { text: string; savedTokens: number } {
  if (mode === 'off') return { text: text.trim(), savedTokens: 0 };
  const result = reduceTokenCount(text, mode, { allowAliases: false });
  return { text: result.text, savedTokens: result.savedTokens };
}

/* ---------- Step runner functions (following exact Prompts 1–4) ---------- */

interface ExtractedReq {
  id: string;
  requirement: string;
  type: 'required' | 'preferred' | 'responsibility' | 'domain term' | 'unclear';
  count: number;
  sourceSentence: string;
}

interface ReqMapping {
  id: string;
  requirementId: string;
  requirement: string;
  evidence: string;
  matchType: 'direct' | 'adjacent' | 'gap';
  matchNote: string;
  placement: string;
}

async function runStep1Extract(
  jobDescription: string,
  compressionMode: CompressionMode,
  usageAcc: UsageTotals
): Promise<{
  detectedJobTitle: string;
  detectedCompany: string;
  requirements: ExtractedReq[];
}> {
  const compressedJd = compressForModel(jobDescription, compressionMode);
  const sys = `Extract requirements from the job posting only. Do not infer, summarize, or add items not in the text.
Rules:
- Quote exact spelling/capitalization (e.g. "PostgreSQL", not "Postgres").
- type: "required" | "preferred" | "responsibility" | "domain term" | "unclear" (use "unclear" if ambiguous; never guess).
- count: exact integer appearances >= 1.
- sourceSentence: verbatim sentence from posting.
- Short ids: "r1", "r2", ...
- Do not comment on fit. Extract detectedJobTitle and detectedCompany verbatim if present ("" if absent).`;

  const interaction = await withRetry(() =>
    getAiClient().interactions.create({
      model: MODEL,
      store: false,
      system_instruction: sys,
      input: compressedJd.text,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: STEP1_EXTRACT_SCHEMA,
      },
    })
  );

  const output = interaction.output_text || '';
  addUsage(usageAcc, readInteractionUsage(interaction, sys + compressedJd.text, output), compressedJd.savedTokens);
  return parseJsonResponse(output, 'Step 1 (extract requirements)');
}

async function runStep2Map(
  requirements: ExtractedReq[],
  sourceMaterial: string,
  compressionMode: CompressionMode,
  usageAcc: UsageTotals
): Promise<ReqMapping[]> {
  const reqTableText = requirements
    .map((r) => `${r.id}|${r.requirement}|${r.type}|${r.count}x|"${r.sourceSentence}"`)
    .join('\n');
  const compressedSource = compressForModel(sourceMaterial, compressionMode);
  const sys = `Map each requirement to the strongest verbatim evidence in the candidate's master resume or supporting documents.
Rules:
- One row per requirement (reuse a bullet if it supports two).
- evidence: verbatim quote from master resume or supporting doc ("" for gap). Prefix supporting doc quotes with "[<doc title>] " when taken from a supporting doc.
- matchType: "direct" (same tool/skill named), "adjacent" (same skill, different tool; name both in matchNote), or "gap" (nothing supports it).
- placement: "summary", specific role's bullets, "skills list", or "omit".
- A gap is valid. Never stretch evidence or suggest unverified experience. Do not rewrite yet.
- Short ids "m1", "m2", ...; copy requirementId and requirement verbatim.`;

  const input = `Requirements:\n${reqTableText}\n\n${compressedSource.text}`;

  const interaction = await withRetry(() =>
    getAiClient().interactions.create({
      model: MODEL,
      store: false,
      system_instruction: sys,
      input,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: STEP2_MAP_SCHEMA,
      },
    })
  );

  const output = interaction.output_text || '';
  addUsage(usageAcc, readInteractionUsage(interaction, sys + input, output), compressedSource.savedTokens);
  const parsed = parseJsonResponse<{ mappings: ReqMapping[] }>(
    output,
    'Step 2 (map experience)'
  );
  return Array.isArray(parsed.mappings) ? parsed.mappings : [];
}

async function runStep3Rewrite(params: {
  sourceMaterial: string;
  jobDescription: string;
  mappings: ReqMapping[];
  includeCoverLetter: boolean;
  coverLetterLength: 'short' | 'standard';
  personalNote: string;
  cleanJobTitle: string;
  cleanCompany: string;
  compressionMode: CompressionMode;
  usageAcc: UsageTotals;
  preCompressedFocused?: boolean;
}) {
  const matchedRows = params.mappings.filter((m) => m.matchType !== 'gap');
  const matchedText =
    matchedRows.length > 0
      ? matchedRows
          .map(
            (m) =>
              `- [${m.matchType}] "${m.requirement}" | Evidence: "${m.evidence}" | Note: ${m.matchNote} | Place: ${m.placement}`
          )
          .join('\n')
      : 'No direct or adjacent matches found. Keep original resume lines verbatim.';

  const wordTarget =
    params.coverLetterLength === 'short' ? '200 to 260 words' : '300 to 420 words';

  const coverLetterDirective = params.includeCoverLetter
    ? `Write a convincing, evidence-based cover letter (coverLetter.included=true, target: ${wordTarget}). Format cleanly with blank lines between sections (NEVER write a single large paragraph):
1. Greeting ("Dear ${params.cleanCompany ? `${params.cleanCompany} Hiring Team` : 'Hiring Manager'},")
2. Brief opening paragraph (2 concise sentences max)
3. A short transition line followed by 3-5 clean "- <Short Topic>: <1 concise proof sentence (18-28 words)>" bullet points connecting key JD requirements to real resume/supporting-doc evidence naturally and persuasively
4. Short closing paragraph (1-2 sentences) and simple sign-off ("Sincerely,\\n<Candidate Name>").
Use ONLY real facts from the source material. ${params.personalNote ? `Include naturally if relevant: "${params.personalNote}".` : ''} Populate groundedPoints with 3-5 exact facts used. ${COVER_LETTER_GUIDES}`
    : `No cover letter: set included=false, text="", groundedPoints=[].`;

  const compressedSource = params.preCompressedFocused
    ? { text: params.sourceMaterial.trim(), savedTokens: 0 }
    : compressForModel(params.sourceMaterial, params.compressionMode);
  const compressedJd = compressForModel(params.jobDescription, params.compressionMode);

  const sys = `Rewrite supported resume bullets to match the posting's wording without adding new facts.
Factual rules:
1. Keep every number, date, tool, employer, title, and degree EXACT to the master resume/supporting docs. No new numbers.
2. Mirror posting tool spelling ONLY for the exact same tool ("Postgres" -> "PostgreSQL", never "MySQL" -> "PostgreSQL").
3. For adjacent matches, keep the candidate's tool and borrow the category (e.g. "RabbitMQ" -> "event-streaming pipelines (RabbitMQ)"). Never mention the unowned tool.
4. Keep seniority words exact ("contributed to" stays "contributed to", never "led").
5. SELECTIVE FOCUSING (DO NOT LIST EVERYTHING): Include all experience bullets and skills that meet or support the posting's requirements, plus only a few (1–2 per recent role, 0–1 for older roles) high-impact additional highlights for context. Trim unrelated bullets and excess unlisted skills rather than dumping the entire master resume; record every omitted item verbatim in omittedItems with section and plain reason.
6. AVOID LARGE PARAGRAPH-TYPE BULLETS: Keep every bullet crisp, concise, and scannable (1-2 lines, under 25-30 words). Never write dense, multi-sentence paragraph bullets. If an original bullet has multiple achievements, split or focus it into a punchy single-idea bullet.
7. GROUP AND CATEGORIZE BULLETS: Assign a concise functional category (e.g., "Architecture & Systems", "Performance & Scale", "Delivery & Tooling", "Leadership & Collaboration") to each bullet. Group related bullets cohesively together within each role so the experience is easy to read.
8. If no change is needed, keep tailored=original, changed=false, reason="Kept as written — already clear."
9. For changed bullets, set reason to a one-line note (wording, order, emphasis) and sourceQuote to the exact source line.
10. Preserve name, contactLine, education, certifications, and otherSections verbatim. Put ALL certifications/licenses in certifications (do not duplicate in otherSections).
11. skills: include ONLY skills explicitly in the source material; include all JD-matched skills (matchedJd=true, listed first per category) plus a small set (up to ~5) of strongest complementary skills rather than copying an entire bloated skills dump. Record dropped extra skills in omittedItems.
12. summary: if absent, keep original="" and write 2-3 concise sentences strictly from source facts. Reorder bullets inside roles so strongest matches come first.

${RESUME_WRITING_GUIDES}`;

  const input = [
    params.cleanJobTitle ? `Role: ${params.cleanJobTitle}` : '',
    params.cleanCompany ? `Company: ${params.cleanCompany}` : '',
    'Matched rows:',
    matchedText,
    '',
    compressedSource.text,
    '',
    'JD (wording reference only — never add skills missing from source material):',
    compressedJd.text,
    '',
    `Cover letter: ${coverLetterDirective}`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await withRetry(() =>
    getAiClient().interactions.create({
      model: MODEL,
      store: false,
      system_instruction: sys,
      input,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: STEP3_REWRITE_SCHEMA,
      },
    })
  );

  const output = interaction.output_text || '';
  addUsage(
    params.usageAcc,
    readInteractionUsage(interaction, sys + input, output),
    compressedSource.savedTokens + compressedJd.savedTokens
  );

  return parseJsonResponse<{
    candidate: { name: string; contactLine: string };
    summary: {
      original: string;
      tailored: string;
      sourceQuote: string;
      reason: string;
      changed: boolean;
    };
    experience: Array<{
      id: string;
      role: string;
      company: string;
      location: string;
      dates: string;
      bullets: Array<{
        id: string;
        original: string;
        tailored: string;
        sourceQuote: string;
        reason: string;
        changed: boolean;
        jdRequirement: string;
        category?: string;
      }>;
    }>;
    skills: Array<{ name: string; category: string; matchedJd: boolean }>;
    education: Array<{ line: string }>;
    certifications: string[];
    otherSections: Array<{ heading: string; items: string[] }>;
    omittedItems: Array<{ section: string; text: string; reason: string }>;
    unplacedNotes: string;
    coverLetter: { included: boolean; text: string; groundedPoints: string[] };
  }>(output, 'Step 3 (rewrite bullets)');
}

async function runStep4Audit(
  sourceMaterial: string,
  tailoredResumeText: string,
  compressionMode: CompressionMode,
  usageAcc: UsageTotals
) {
  const compressedSource = compressForModel(sourceMaterial, compressionMode);
  const sys = `Audit the tailored resume against the candidate's master resume and supporting docs. Flag every unsupported claim.
Check:
- Every number, %, currency, duration must appear in the source.
- Every tool/language/platform must appear in the source (same-tool spelling normalization like Postgres -> PostgreSQL is OK).
- Employer, title, dates, and degree must match verbatim.
- Flag upgraded seniority or broader meaning.
Return findings with id ("a1",...), tailoredText (quoted), closestMasterText (quoted or "none"), problem (enum), severity ("high" reference-checkable fact | "low" wording nuance), note (1 plain sentence).
If none found, return findings: [] and up to 5 examinedChanges strings.`;

  const input = `${compressedSource.text}\n\nTAILORED RESUME:\n${tailoredResumeText.trim()}`;

  const interaction = await withRetry(() =>
    getAiClient().interactions.create({
      model: MODEL,
      store: false,
      system_instruction: sys,
      input,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: STEP4_AUDIT_SCHEMA,
      },
    })
  );

  const output = interaction.output_text || '';
  addUsage(usageAcc, readInteractionUsage(interaction, sys + input, output), compressedSource.savedTokens);

  const parsed = parseJsonResponse<{
    findings: Array<{
      id: string;
      tailoredText: string;
      closestMasterText: string;
      problem: string;
      severity: 'high' | 'low';
      note: string;
    }>;
    examinedChanges: string[];
  }>(output, 'Step 4 (audit check)');

  const findings = Array.isArray(parsed.findings) ? parsed.findings : [];
  return {
    checkedAt: new Date().toISOString(),
    passed: findings.length === 0,
    findings,
    examinedChanges: Array.isArray(parsed.examinedChanges) ? parsed.examinedChanges : [],
  };
}

/* ---------- Local PDF Extraction (0 AI tokens) ---------- */

async function extractPdfTextLocally(base64Data: string): Promise<string> {
  const buffer = Buffer.from(base64Data, 'base64');
  const { items } = await extractTextItems(new Uint8Array(buffer));
  const pages: string[] = [];

  for (const pageItems of items) {
    if (!pageItems || pageItems.length === 0) continue;
    const valid = pageItems.filter((it) => it.str.length > 0);
    if (valid.length === 0) continue;

    const sorted = [...valid].sort((a, b) => {
      if (Math.abs(a.y - b.y) > 3.5) {
        return b.y - a.y;
      }
      return a.x - b.x;
    });

    const lines: Array<{ y: number; height: number; chunks: StructuredTextItem[] }> = [];
    for (const item of sorted) {
      const current = lines[lines.length - 1];
      if (
        !current ||
        Math.abs(current.y - item.y) > Math.max(3.5, Math.min(current.height, item.height) * 0.45)
      ) {
        lines.push({
          y: item.y,
          height: item.height || item.fontSize || 10,
          chunks: [item],
        });
      } else {
        current.chunks.push(item);
      }
    }

    const pageLines: string[] = [];
    let prevY: number | null = null;
    let prevHeight = 10;

    for (const line of lines) {
      line.chunks.sort((a, b) => a.x - b.x);
      let lineText = '';
      let prevEnd = -Infinity;

      for (const chunk of line.chunks) {
        const text = chunk.str;
        if (!lineText) {
          lineText = text;
        } else {
          const gap = chunk.x - prevEnd;
          const spaceWidth = Math.max(1.8, (chunk.fontSize || line.height || 10) * 0.18);
          if (gap > spaceWidth && !lineText.endsWith(' ') && !text.startsWith(' ')) {
            lineText += gap > spaceWidth * 6 ? '  ' : ' ';
          }
          lineText += text;
        }
        prevEnd = chunk.x + (chunk.width || 0);
      }

      const trimmed = lineText.replace(/\s+/g, ' ').trim();
      if (!trimmed) continue;

      if (prevY !== null) {
        const verticalGap = prevY - line.y;
        const lineHeight = Math.max(9, Math.min(line.height, prevHeight));
        if (verticalGap > lineHeight * 1.9) {
          pageLines.push('');
        }
      }

      pageLines.push(trimmed);
      prevY = line.y;
      prevHeight = line.height || 10;
    }

    if (pageLines.length > 0) {
      pages.push(pageLines.join('\n'));
    }
  }

  return pages.join('\n\n').trim();
}

/* ---------- Routes ---------- */

app.get('/api/capabilities', async (req: Request, res: Response) => {
  const access = await resolveAiAccess(req);
  res.json({
    aiEnabled: access.aiEnabled,
    ownerOnly: access.ownerOnly,
    signedInAsOwner: access.signedInAsOwner,
    localPdfExtraction: true,
    imageOcrEnabled: access.aiEnabled,
  });
});

app.post('/api/extract-document', async (req: Request, res: Response) => {
  try {
    const { data, mimeType } = req.body ?? {};
    if (typeof data !== 'string' || !data.trim()) {
      res.status(400).json({ error: 'No file data was received.' });
      return;
    }

    const allowedMimes = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);
    if (typeof mimeType !== 'string' || !allowedMimes.has(mimeType)) {
      res.status(400).json({
        error: 'Unsupported file type. Upload a PDF, TXT, Markdown, or image file.',
      });
      return;
    }

    if (data.length > 11_500_000) {
      res.status(400).json({ error: 'File is too large. Please keep uploads under 8 MB.' });
      return;
    }

    if (mimeType === 'application/pdf') {
      try {
        const localPdfText = await extractPdfTextLocally(data);
        const nonWhitespaceLen = localPdfText.replace(/\s+/g, '').length;
        if (nonWhitespaceLen >= 40) {
          res.json({
            text: localPdfText,
            extractionMethod: 'local-pdf',
            tokenUsage: {
              inputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              estimated: false,
              compressedSavedTokens: Math.max(400, estimateTokens(localPdfText) + 350),
              compressionMode: 'off',
            },
          });
          return;
        }
      } catch (pdfErr) {
        console.warn('Local PDF parse failed, checking fallback:', pdfErr);
      }

      const access = await resolveAiAccess(req);
      if (!access.aiEnabled) {
        res.status(422).json({
          error:
            'This PDF appears to be a scanned image without selectable text. Upload a text-based PDF, .txt/.md file, or paste your text directly.',
        });
        return;
      }
    } else {
      const access = await resolveAiAccess(req);
      if (!access.aiEnabled) {
        res.status(403).json({
          error:
            access.reason ||
            'Image text extraction requires AI mode. Upload a text-based PDF, .txt/.md file, or paste your text directly.',
        });
        return;
      }
    }

    const contentBlock =
      mimeType === 'application/pdf'
        ? { type: 'document' as const, mime_type: mimeType, data }
        : { type: 'image' as const, mime_type: mimeType, data };

    const interaction = await withRetry(() =>
      getAiClient().interactions.create({
        model: MODEL,
        store: false,
        system_instruction:
          'Extract all text from this resume accurately and verbatim in reading order. Preserve headings, job titles, companies, dates, contact info, bullet points, skills, and education as plain text. Do not summarize, rewrite, correct facts, or add any commentary.',
        input: [
          contentBlock,
          { type: 'text', text: 'Extract the complete plain text of this resume.' },
        ],
        generation_config: { thinking_level: 'low' },
      })
    );

    const extracted = (interaction.output_text || '').trim();
    if (!extracted) {
      res.status(422).json({
        error: 'Could not read text from that file. Try pasting your resume text instead.',
      });
      return;
    }

    const extractUsage = readInteractionUsage(interaction, data.slice(0, 4000), extracted);
    res.json({
      text: extracted,
      extractionMethod: 'ai',
      tokenUsage: {
        inputTokens: extractUsage.inputTokens,
        outputTokens: extractUsage.outputTokens,
        totalTokens: extractUsage.inputTokens + extractUsage.outputTokens,
        estimated: extractUsage.estimated,
        compressedSavedTokens: 0,
        compressionMode: 'off',
      },
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/tailor', async (req: Request, res: Response) => {
  const {
    resumeText,
    supportingDocs = [],
    jobDescription,
    jobTitle = '',
    company = '',
    includeCoverLetter = false,
    coverLetterLength = 'short',
    personalNote = '',
    compressionMode = 'safe',
    draftingMode = 'scripted',
    compressedVault,
    vaultSignature,
  } = req.body ?? {};

  if (typeof resumeText !== 'string' || resumeText.trim().length < 40) {
    res.status(400).json({
      error: 'Please paste or upload your resume (at least a few lines of experience or skills).',
    });
    return;
  }

  if (typeof jobDescription !== 'string' || jobDescription.trim().length < 40) {
    res.status(400).json({
      error: 'Please paste the job description you want to tailor your resume for.',
    });
    return;
  }

  if (resumeText.length > 50_000 || jobDescription.length > 35_000) {
    res.status(400).json({
      error: 'The resume or job description is too long. Please shorten it and try again.',
    });
    return;
  }

  const safeMode = normalizeCompressionMode(compressionMode);
  const safeDraftingMode = normalizeDraftingMode(draftingMode);
  if (safeDraftingMode !== 'scripted') {
    const access = await resolveAiAccess(req);
    if (!access.aiEnabled) {
      res.status(403).json({
        error:
          access.reason ||
          'AI drafting modes are reserved for the owner on this deployment. Use No AI (0 tokens) or remix the app first.',
      });
      return;
    }
  }
  const cleanSupporting = normalizeSupportingDocs(supportingDocs);
  const sourceMaterial = buildSourceMaterial(resumeText, cleanSupporting);
  const safeLength = coverLetterLength === 'standard' ? 'standard' : 'short';
  const cleanJobTitle = typeof jobTitle === 'string' ? jobTitle.trim().slice(0, 140) : '';
  const cleanCompany = typeof company === 'string' ? company.trim().slice(0, 140) : '';
  const cleanPersonalNote = typeof personalNote === 'string' ? personalNote.trim().slice(0, 1000) : '';

  const usageAcc: UsageTotals = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    estimated: false,
    compressedSavedTokens: 0,
    compressionMode: safeMode,
  };

  const wantsStream = req.headers.accept?.includes('text/event-stream');
  const sendEvent = (event: string, data: unknown) => {
    if (wantsStream && !res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  if (wantsStream) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
  }

  try {
    const isPureAi = safeDraftingMode === 'ai';
    const vault = isPureAi
      ? null
      : resolveOrBuildVault({
          resumeText,
          supportingDocs: cleanSupporting,
          incomingVault: compressedVault,
          incomingSignature: vaultSignature,
        });

    const compressedSupportingForMap = vault
      ? vault.supportingDocs.map((d) => ({
          title: d.title,
          text: safeMode === 'aggressive' ? d.aggressiveText : d.safeText,
        }))
      : cleanSupporting;

    sendEvent('progress', {
      step: 1,
      total: 4,
      message: isPureAi
        ? 'Step 1 of 4: Extracting verbatim requirements from the job posting (AI)...'
        : 'Step 1 of 4: Extracting verbatim requirements locally (0 AI tokens)...',
    });
    const step1 = isPureAi
      ? await runStep1Extract(jobDescription, safeMode, usageAcc)
      : scriptStep1Extract(jobDescription, cleanJobTitle, cleanCompany);
    const parsedResume = vault ? vault.parsedResume : parseResume(resumeText);

    sendEvent('progress', {
      step: 2,
      total: 4,
      message: isPureAi
        ? cleanSupporting.length > 0
          ? `Step 2 of 4: Mapping your resume + ${cleanSupporting.length} supporting doc${cleanSupporting.length === 1 ? '' : 's'} to each requirement (AI)...`
          : 'Step 2 of 4: Mapping your resume to each requirement (AI)...'
        : cleanSupporting.length > 0
          ? `Step 2 of 4: Mapping cached compressed resume + ${cleanSupporting.length} supporting doc${cleanSupporting.length === 1 ? '' : 's'} (0 AI tokens)...`
          : 'Step 2 of 4: Mapping cached compressed resume locally (0 AI tokens)...',
    });
    const step2Mappings = isPureAi
      ? await runStep2Map(step1.requirements, sourceMaterial, safeMode, usageAcc)
      : scriptStep2Map(step1.requirements, parsedResume, compressedSupportingForMap);

    const resolvedJobTitle = cleanJobTitle || step1.detectedJobTitle;
    const resolvedCompany = cleanCompany || step1.detectedCompany;

    let step3: Awaited<ReturnType<typeof runStep3Rewrite>>;
    let preOmittedItems: Array<{ section: string; text: string; reason: string }> = [];

    if (safeDraftingMode === 'hybrid' && vault) {
      const focused = buildFocusedHybridSource({
        vault,
        mappings: step2Mappings,
        compressionMode: safeMode,
      });
      preOmittedItems = focused.preOmittedItems;

      sendEvent('progress', {
        step: 3,
        total: 4,
        message: includeCoverLetter
          ? 'Step 3 of 4: Polishing focused compressed highlights & cover letter (1 compact AI call)...'
          : 'Step 3 of 4: Polishing focused compressed highlights (1 compact AI call)...',
      });
      step3 = await runStep3Rewrite({
        sourceMaterial: focused.focusedText,
        jobDescription,
        mappings: step2Mappings,
        includeCoverLetter: Boolean(includeCoverLetter),
        coverLetterLength: safeLength,
        personalNote: cleanPersonalNote,
        cleanJobTitle: resolvedJobTitle,
        cleanCompany: resolvedCompany,
        compressionMode: safeMode,
        usageAcc,
        preCompressedFocused: true,
      });
      // Credit tokens avoided by running Steps 1, 2, 4 locally + sending focused compressed vault instead of raw source
      const scriptedStepsSavings =
        estimateTokens(jobDescription) +
        estimateTokens(sourceMaterial) * 2 +
        focused.savedTokensVsRaw +
        1250;
      usageAcc.compressedSavedTokens += scriptedStepsSavings;
    } else if (isPureAi) {
      sendEvent('progress', {
        step: 3,
        total: 4,
        message: includeCoverLetter
          ? 'Step 3 of 4: Rewriting supported bullets & writing cover letter (AI)...'
          : 'Step 3 of 4: Rewriting supported bullets (AI)...',
      });
      step3 = await runStep3Rewrite({
        sourceMaterial,
        jobDescription,
        mappings: step2Mappings,
        includeCoverLetter: Boolean(includeCoverLetter),
        coverLetterLength: safeLength,
        personalNote: cleanPersonalNote,
        cleanJobTitle: resolvedJobTitle,
        cleanCompany: resolvedCompany,
        compressionMode: safeMode,
        usageAcc,
      });
    } else {
      sendEvent('progress', {
        step: 3,
        total: 4,
        message: includeCoverLetter
          ? 'Step 3 of 4: Drafting focused resume & cover letter from compressed cache (0 AI tokens)...'
          : 'Step 3 of 4: Tightening & categorizing cached resume locally (0 AI tokens)...',
      });
      step3 = scriptStep3Tailor({
        parsed: parsedResume,
        jobDescription,
        requirements: step1.requirements,
        mappings: step2Mappings,
        includeCoverLetter: Boolean(includeCoverLetter),
        coverLetterLength: safeLength,
        personalNote: cleanPersonalNote,
        cleanJobTitle: resolvedJobTitle,
        cleanCompany: resolvedCompany,
      });
    }

    sendEvent('progress', {
      step: 4,
      total: 4,
      message: isPureAi
        ? 'Step 4 of 4: Auditing every number, tool, title, and date (AI)...'
        : 'Step 4 of 4: Auditing every number, tool, title, and date locally (0 AI tokens)...',
    });
    const tailoredTextForAudit = serializeTailoredResumeForAudit(step3);
    const step4Audit = isPureAi
      ? await runStep4Audit(sourceMaterial, tailoredTextForAudit, safeMode, usageAcc)
      : scriptStep4Audit(sourceMaterial, tailoredTextForAudit);

    if (safeDraftingMode === 'scripted') {
      const vaultSaved = vault
        ? safeMode === 'aggressive'
          ? vault.savedAggressiveTokens
          : vault.savedSafeTokens
        : 0;
      const avoidedInput =
        estimateTokens(jobDescription) * 2 +
        estimateTokens(sourceMaterial) * 3 +
        1400;
      const avoidedOutput =
        estimateTokens(tailoredTextForAudit) +
        (includeCoverLetter ? 380 : 0) +
        950;
      usageAcc.compressedSavedTokens = avoidedInput + avoidedOutput + vaultSaved;
    }

    const mergedOmitted = [...(Array.isArray(step3.omittedItems) ? step3.omittedItems : [])];
    const seenOmitted = new Set(mergedOmitted.map((item) => item.text.trim().toLowerCase()));
    for (const pre of preOmittedItems) {
      const key = pre.text.trim().toLowerCase();
      if (!seenOmitted.has(key)) {
        seenOmitted.add(key);
        mergedOmitted.push(pre);
      }
    }

    const draft = {
      detectedJobTitle: resolvedJobTitle || 'Open Role',
      detectedCompany: resolvedCompany || '',
      candidate: step3.candidate ?? { name: '', contactLine: '' },
      summary: step3.summary ?? {
        original: '',
        tailored: '',
        sourceQuote: '',
        reason: '',
        changed: false,
      },
      experience: Array.isArray(step3.experience) ? step3.experience : [],
      skills: Array.isArray(step3.skills) ? step3.skills : [],
      education: Array.isArray(step3.education) ? step3.education : [],
      certifications: Array.isArray(step3.certifications) ? step3.certifications : [],
      otherSections: Array.isArray(step3.otherSections) ? step3.otherSections : [],
      omittedItems: mergedOmitted,
      sectionOrder: 'skills-first',
      extractedRequirements: Array.isArray(step1.requirements) ? step1.requirements : [],
      requirementMappings: step2Mappings,
      audit: step4Audit,
      supportingDocTitles: cleanSupporting.map((d) => d.title),
      tokenUsage: usageAcc,
      draftingMode: safeDraftingMode,
      unplacedNotes: typeof step3.unplacedNotes === 'string' ? step3.unplacedNotes : '',
      coverLetter:
        includeCoverLetter && step3.coverLetter?.included && step3.coverLetter.text?.trim()
          ? {
              text: formatCoverLetterScannable(step3.coverLetter.text.trim()),
              length: safeLength,
              personalNote: cleanPersonalNote,
              groundedPoints: Array.isArray(step3.coverLetter.groundedPoints)
                ? step3.coverLetter.groundedPoints
                : [],
            }
          : null,
    };

    if (wantsStream) {
      sendEvent('done', { draft, tokenUsage: usageAcc, draftingMode: safeDraftingMode });
      res.end();
    } else {
      res.json({ draft, tokenUsage: usageAcc, draftingMode: safeDraftingMode });
    }
  } catch (err) {
    const formatted = formatGeminiError(err);
    if (wantsStream) {
      sendEvent('error', { error: formatted.message });
      res.end();
    } else {
      res.status(formatted.status).json({ error: formatted.message });
    }
  }
});

app.post('/api/audit', async (req: Request, res: Response) => {
  try {
    const {
      masterResume,
      supportingDocs = [],
      tailoredResume,
      compressionMode = 'safe',
      useAiAudit = false,
      draftingMode = 'scripted',
    } = req.body ?? {};
    if (typeof masterResume !== 'string' || masterResume.trim().length < 40) {
      res.status(400).json({ error: 'Master resume text is required to run the audit.' });
      return;
    }
    if (typeof tailoredResume !== 'string' || tailoredResume.trim().length < 20) {
      res.status(400).json({ error: 'Tailored resume text is required to run the audit.' });
      return;
    }

    const safeMode = normalizeCompressionMode(compressionMode);
    const safeDraftingMode = normalizeDraftingMode(draftingMode);
    const sourceMaterial = buildSourceMaterial(
      masterResume,
      normalizeSupportingDocs(supportingDocs)
    );
    const usageAcc: UsageTotals = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimated: false,
      compressedSavedTokens: 0,
      compressionMode: safeMode,
    };

    if (useAiAudit === true || safeDraftingMode === 'ai') {
      const access = await resolveAiAccess(req);
      if (!access.aiEnabled) {
        res.status(403).json({
          error:
            access.reason ||
            'AI audit is reserved for the owner on this deployment. Use local fact audit instead.',
        });
        return;
      }
      const audit = await runStep4Audit(sourceMaterial, tailoredResume, safeMode, usageAcc);
      res.json({ audit, tokenUsage: usageAcc });
      return;
    }

    const audit = scriptStep4Audit(sourceMaterial, tailoredResume);
    usageAcc.compressedSavedTokens = Math.max(
      200,
      estimateTokens(sourceMaterial) + estimateTokens(tailoredResume) + 350
    );
    res.json({ audit, tokenUsage: usageAcc });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/cover-letter', async (req: Request, res: Response) => {
  try {
    const {
      resumeText,
      supportingDocs = [],
      jobDescription,
      jobTitle = '',
      company = '',
      length = 'short',
      personalNote = '',
      tweakInstruction = '',
      previousLetter = '',
      compressionMode = 'safe',
      draftingMode = 'scripted',
      compressedVault,
      vaultSignature,
    } = req.body ?? {};

    if (typeof resumeText !== 'string' || resumeText.trim().length < 40) {
      res.status(400).json({ error: 'Resume text is required to write a cover letter.' });
      return;
    }

    if (typeof jobDescription !== 'string' || jobDescription.trim().length < 40) {
      res.status(400).json({ error: 'Job description is required to write a cover letter.' });
      return;
    }

    const safeMode = normalizeCompressionMode(compressionMode);
    const safeDraftingMode = normalizeDraftingMode(draftingMode);
    if (safeDraftingMode !== 'scripted') {
      const access = await resolveAiAccess(req);
      if (!access.aiEnabled) {
        res.status(403).json({
          error:
            access.reason ||
            'AI cover letter modes are reserved for the owner on this deployment. Use No AI (0 tokens) or remix the app first.',
        });
        return;
      }
    }
    const cleanSupporting = normalizeSupportingDocs(supportingDocs);
    const sourceMaterial = buildSourceMaterial(resumeText, cleanSupporting);

    const safeLength = length === 'standard' ? 'standard' : 'short';
    const wordTarget = safeLength === 'short' ? '200 to 260 words' : '300 to 420 words';
    const cleanJobTitle = typeof jobTitle === 'string' ? jobTitle.trim().slice(0, 140) : '';
    const cleanCompany = typeof company === 'string' ? company.trim().slice(0, 140) : '';
    const cleanNote = typeof personalNote === 'string' ? personalNote.trim().slice(0, 1000) : '';
    const cleanTweak = typeof tweakInstruction === 'string' ? tweakInstruction.trim().slice(0, 600) : '';
    const cleanPrev = typeof previousLetter === 'string' ? previousLetter.trim().slice(0, 8000) : '';

    const isPureAi = safeDraftingMode === 'ai';
    const vault = isPureAi
      ? null
      : resolveOrBuildVault({
          resumeText,
          supportingDocs: cleanSupporting,
          incomingVault: compressedVault,
          incomingSignature: vaultSignature,
        });

    const compressedSupportingForMap = vault
      ? vault.supportingDocs.map((d) => ({
          title: d.title,
          text: safeMode === 'aggressive' ? d.aggressiveText : d.safeText,
        }))
      : cleanSupporting;

    if (safeDraftingMode === 'scripted') {
      const step1 = scriptStep1Extract(jobDescription, cleanJobTitle, cleanCompany);
      const parsedResume = vault ? vault.parsedResume : parseResume(resumeText);
      const mappings = scriptStep2Map(step1.requirements, parsedResume, compressedSupportingForMap);
      const generated = scriptGenerateCoverLetter({
        parsed: parsedResume,
        mappings,
        requirements: step1.requirements,
        jobTitle: cleanJobTitle || step1.detectedJobTitle,
        company: cleanCompany || step1.detectedCompany,
        length: safeLength,
        personalNote: cleanNote,
        tweakInstruction: cleanTweak,
      });

      const vaultSaved = vault
        ? safeMode === 'aggressive'
          ? vault.savedAggressiveTokens
          : vault.savedSafeTokens
        : 0;
      const avoidedTokens = Math.max(
        350,
        estimateTokens(sourceMaterial) + estimateTokens(jobDescription) + vaultSaved + 450
      );

      res.json({
        coverLetter: {
          text: generated.text,
          length: safeLength,
          personalNote: cleanNote,
          groundedPoints: generated.groundedPoints,
        },
        tokenUsage: {
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimated: false,
          compressedSavedTokens: avoidedTokens,
          compressionMode: safeMode,
        },
        draftingMode: 'scripted',
      });
      return;
    }

    let sourceForAi: string;
    let sourceTokensSaved = 0;

    if (safeDraftingMode === 'hybrid' && vault) {
      const step1 = scriptStep1Extract(jobDescription, cleanJobTitle, cleanCompany);
      const mappings = scriptStep2Map(
        step1.requirements,
        vault.parsedResume,
        compressedSupportingForMap
      );
      const focused = buildFocusedHybridSource({
        vault,
        mappings,
        compressionMode: safeMode,
        forCoverLetter: true,
      });
      const mappedSummary = mappings
        .filter((m) => m.matchType !== 'gap' && m.evidence.trim())
        .slice(0, 8)
        .map((m) => `- ${m.requirement}: ${m.evidence}`)
        .join('\n');
      sourceForAi = mappedSummary
        ? `PRE-COMPRESSED SOURCE:\n${focused.focusedText}\n\nMATCHED REQUIREMENTS:\n${mappedSummary}`
        : `PRE-COMPRESSED SOURCE:\n${focused.focusedText}`;
      sourceTokensSaved = focused.savedTokensVsRaw;
    } else {
      const compressedSource = compressForModel(sourceMaterial, safeMode);
      sourceForAi = compressedSource.text;
      sourceTokensSaved = compressedSource.savedTokens;
    }

    const compressedJd = compressForModel(jobDescription, safeMode);

    const sys = `Write convincing, cleanly formatted cover letters that prove the candidate meets the job requirements using strict evidence from the candidate's source documents.
Rules:
- Never invent, exaggerate, or broaden any fact, number, tool, title, date, or seniority level.
- Structure (separate every section with a blank line; NEVER output a dense paragraph wall):
  1. Plain greeting.
  2. Short opening paragraph (max 2 concise sentences).
  3. Brief lead-in line followed by 3–5 scannable bullet points formatted as "- <Short 2–4 Word Requirement Topic>: <1 concise proof sentence (18–28 words)>" demonstrating real evidence from the resume/supporting docs naturally and persuasively.
  4. Short closing paragraph (1–2 sentences) and a simple professional sign-off.
${COVER_LETTER_GUIDES}`;

    const prompt = [
      cleanJobTitle ? `Role: ${cleanJobTitle}` : '',
      cleanCompany ? `Company: ${cleanCompany}` : '',
      `Target length: ${wordTarget}`,
      cleanNote ? `Personal note (include if relevant): ${cleanNote}` : '',
      '',
      sourceForAi,
      '',
      'JOB DESCRIPTION:',
      compressedJd.text,
      cleanPrev && cleanTweak
        ? `\nPREVIOUS DRAFT:\n${cleanPrev}\n\nREQUESTED EDIT:\n${cleanTweak}`
        : '',
      '',
      'Format with a plain greeting, a 2-sentence opening paragraph, concise "- Topic: Evidence sentence" bullet points (one blank line before and after the bullet list), a short closing paragraph, and a simple sign-off with the candidate name. List 3 to 5 short groundedPoints naming exact source facts used.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await withRetry(() =>
      getAiClient().interactions.create({
        model: MODEL,
        store: false,
        system_instruction: sys,
        input: prompt,
        generation_config: { thinking_level: 'medium' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COVER_LETTER_SCHEMA,
        },
      })
    );

    const output = interaction.output_text || '';
    const usageDelta = readInteractionUsage(interaction, sys + prompt, output);
    const tokenUsage: UsageTotals = {
      inputTokens: usageDelta.inputTokens,
      outputTokens: usageDelta.outputTokens,
      totalTokens: usageDelta.inputTokens + usageDelta.outputTokens,
      estimated: usageDelta.estimated,
      compressedSavedTokens: sourceTokensSaved + compressedJd.savedTokens,
      compressionMode: safeMode,
    };

    const parsed = parseJsonResponse<{ text?: string; groundedPoints?: string[] }>(
      output,
      'cover letter generation'
    );

    res.json({
      coverLetter: {
        text: formatCoverLetterScannable(parsed.text || ''),
        length: safeLength,
        personalNote: cleanNote,
        groundedPoints: Array.isArray(parsed.groundedPoints) ? parsed.groundedPoints : [],
      },
      tokenUsage,
      draftingMode: safeDraftingMode,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TailorFit CV server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
