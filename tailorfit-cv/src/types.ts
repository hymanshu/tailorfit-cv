import type { CompressionMode } from './shared/tokenReducer';

export type CoverLetterLength = 'short' | 'standard';
export type DraftingMode = 'scripted' | 'hybrid' | 'ai';

export interface CandidateInfo {
  name: string;
  contactLine: string;
}

export interface TailoredSummary {
  original: string;
  tailored: string;
  sourceQuote: string;
  reason: string;
  changed: boolean;
  useOriginal?: boolean;
}

export interface TailoredBullet {
  id: string;
  original: string;
  tailored: string;
  sourceQuote: string;
  reason: string;
  changed: boolean;
  jdRequirement: string;
  category?: string;
  useOriginal?: boolean;
}

export interface TailoredExperience {
  id: string;
  role: string;
  company: string;
  location: string;
  dates: string;
  bullets: TailoredBullet[];
}

export interface TailoredSkill {
  name: string;
  category: string;
  matchedJd: boolean;
}

export interface EducationItem {
  line: string;
}

export interface OtherSection {
  heading: string;
  items: string[];
}

export interface OmittedItem {
  section: string;
  text: string;
  reason: string;
}

export type ResumeSectionOrder = 'skills-first' | 'summary-first';

/** Prompt 1 output row */
export type RequirementType =
  | 'required'
  | 'preferred'
  | 'responsibility'
  | 'domain term'
  | 'unclear';

export interface ExtractedRequirement {
  id: string;
  requirement: string;
  type: RequirementType;
  count: number;
  sourceSentence: string;
}

/** Prompt 2 output row */
export type MatchType = 'direct' | 'adjacent' | 'gap';

export interface RequirementMapping {
  id: string;
  requirementId: string;
  requirement: string;
  evidence: string;
  matchType: MatchType;
  matchNote: string;
  placement: string;
}

/** Prompt 4 output row */
export type AuditProblem =
  | 'new number'
  | 'changed number'
  | 'new tool'
  | 'changed tool'
  | 'changed title'
  | 'changed date'
  | 'changed degree'
  | 'upgraded seniority'
  | 'unsupported claim';

export type AuditSeverity = 'high' | 'low';

export interface AuditFinding {
  id: string;
  tailoredText: string;
  closestMasterText: string;
  problem: AuditProblem;
  severity: AuditSeverity;
  note: string;
}

export interface AuditReport {
  checkedAt: string;
  passed: boolean;
  findings: AuditFinding[];
  examinedChanges: string[];
}

export interface CoverLetterDraft {
  text: string;
  length: CoverLetterLength;
  personalNote: string;
  groundedPoints: string[];
}

export interface TokenUsageSummary {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimated: boolean;
  compressedSavedTokens: number;
  compressionMode: CompressionMode;
}

export interface TailoredDraft {
  id: string;
  createdAt: string;
  updatedAt: string;
  detectedJobTitle: string;
  detectedCompany: string;
  originalResumeText: string;
  jobDescription: string;
  candidate: CandidateInfo;
  summary: TailoredSummary;
  experience: TailoredExperience[];
  skills: TailoredSkill[];
  education: EducationItem[];
  certifications?: string[];
  otherSections: OtherSection[];
  /** Items from the master resume trimmed/omitted for JD relevance or 2-3 page length */
  omittedItems?: OmittedItem[];
  /** Whether Skills appears before Professional Summary (default) or after */
  sectionOrder?: ResumeSectionOrder;
  /** Step 1: verbatim requirements extracted from the JD alone */
  extractedRequirements?: ExtractedRequirement[];
  /** Step 2: direct / adjacent / gap mapping from master resume + supporting docs */
  requirementMappings?: RequirementMapping[];
  /** Step 4: independent self-check audit comparing tailored vs. master */
  audit?: AuditReport | null;
  /** Optional sanitized HTML and derived plain text from live rich-text editing */
  customRichHtml?: string | null;
  customRichText?: string | null;
  /** Titles of supporting documents included when generating this draft */
  supportingDocTitles?: string[];
  /** Token consumption and compression savings for this draft */
  tokenUsage?: TokenUsageSummary | null;
  /** Whether this draft was created via 0-token internal scripting, hybrid AI polish, or pure AI */
  draftingMode?: DraftingMode;
  unplacedNotes: string;
  coverLetter: CoverLetterDraft | null;
}

export type UserDocType = 'master-resume' | 'supporting';

export interface UserDocument {
  id: string;
  docType: UserDocType;
  title: string;
  contentText: string;
  contentHtml: string;
  sourceFilename: string;
  wordCount: number;
  includeInTailor: boolean;
  updatedAt: string;
}

export interface UserAccountState {
  ownerId: string;
  email: string;
  displayName: string;
  tokenQuota: number;
  tokensUsed: number;
  tokensSaved: number;
  compressionMode: CompressionMode;
  sectionOrder: ResumeSectionOrder;
}

export const DEFAULT_TOKEN_QUOTA = 250_000;

export type ActiveNav = 'editor' | 'documents' | 'saved' | 'how-it-works';
export type ReviewTab = 'resume' | 'requirements' | 'changes' | 'audit' | 'letter';
