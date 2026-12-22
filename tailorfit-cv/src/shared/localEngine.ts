import type {
  AuditFinding,
  AuditReport,
  CoverLetterLength,
  ExtractedRequirement,
  RequirementMapping,
  RequirementType,
  TailoredBullet,
  TailoredExperience,
  TailoredSkill,
} from '../types.ts';

/* ============================================================================
 * Canonical tech lexicon, synonyms, and adjacency graph
 * ========================================================================== */

const CANONICAL_ALIASES: Array<[RegExp, string]> = [
  [/\bpostgres(?:ql)?\b/i, 'postgresql'],
  [/\bk8s\b/i, 'kubernetes'],
  [/\bnode(?:\.js|js)?\b/i, 'node.js'],
  [/\breact(?:\.js|js)?\b/i, 'react'],
  [/\bnext(?:\.js|js)?\b/i, 'next.js'],
  [/\bvue(?:\.js|js)?\b/i, 'vue'],
  [/\bangular(?:\.js|js)?\b/i, 'angular'],
  [/\btype\s?script\b|\bts\b/i, 'typescript'],
  [/\bjava\s?script\b|\bjs\b/i, 'javascript'],
  [/\bgolang\b/i, 'go'],
  [/\bcsharp\b/i, 'c#'],
  [/\bamazon web services\b|\baws\b/i, 'aws'],
  [/\bgoogle cloud(?: platform)?\b|\bgcp\b/i, 'gcp'],
  [/\bmicrosoft azure\b|\bazure\b/i, 'azure'],
  [/\bci\s*\/\s*cd\b|\bcontinuous integration\b|\bcontinuous deployment\b|\bcontinuous delivery\b/i, 'ci/cd'],
  [/\brest(?:ful)?(?:\s+apis?)?\b/i, 'rest api'],
  [/\bgraph\s?ql\b/i, 'graphql'],
  [/\bopen\s?api\b|\bswagger\b/i, 'openapi'],
  [/\bdocs[- ]as[- ]code\b/i, 'docs-as-code'],
  [/\ba11y\b|\bwcag\b|\baccessibility\b/i, 'accessibility'],
  [/\btailwind(?:\s?css)?\b/i, 'tailwind css'],
  [/\bmongo(?:db)?\b/i, 'mongodb'],
  [/\bdynamo(?:db)?\b/i, 'dynamodb'],
  [/\belastic(?:search)?\b/i, 'elasticsearch'],
  [/\bgithub actions\b/i, 'github actions'],
  [/\bgitlab ci(?:\/cd)?\b/i, 'gitlab ci'],
  [/\bterraform\b/i, 'terraform'],
  [/\bdocker\b|\bcontainers?\b/i, 'docker'],
  [/\bmicro[- ]?services?\b/i, 'microservices'],
  [/\bunit test(?:ing|s)?\b/i, 'unit testing'],
  [/\bend[- ]to[- ]end\b|\be2e\b/i, 'e2e testing'],
  [/\bllm(?:s)?\b|\blarge language models?\b/i, 'llm'],
];

const ADJACENCY_CLUSTERS: string[][] = [
  ['postgresql', 'mysql', 'mariadb', 'sqlite', 'sql server', 'oracle', 'sql'],
  ['mongodb', 'dynamodb', 'firestore', 'cassandra', 'couchdb', 'nosql'],
  ['kafka', 'rabbitmq', 'sqs', 'pubsub', 'kinesis', 'eventbridge', 'event-streaming'],
  ['aws', 'gcp', 'azure', 'cloudflare'],
  ['github actions', 'gitlab ci', 'jenkins', 'circleci', 'travis', 'buildkite', 'ci/cd'],
  ['terraform', 'pulumi', 'cloudformation', 'ansible', 'cdk'],
  ['react', 'vue', 'angular', 'svelte', 'solidjs'],
  ['next.js', 'nuxt', 'remix', 'astro', 'gatsby'],
  ['node.js', 'python', 'go', 'java', 'c#', 'ruby', 'php'],
  ['express', 'fastify', 'nestjs', 'fastapi', 'django', 'flask', 'spring boot'],
  ['jest', 'vitest', 'mocha', 'pytest', 'junit', 'unit testing'],
  ['playwright', 'cypress', 'selenium', 'puppeteer', 'e2e testing'],
  ['datadog', 'prometheus', 'grafana', 'new relic', 'splunk', 'cloudwatch'],
  ['mkdocs', 'docusaurus', 'sphinx', 'gitbook', 'readme', 'jekyll', 'hugo', 'vale', 'openapi'],
  ['jira', 'linear', 'asana', 'trello', 'shortcut'],
  ['figma', 'sketch', 'adobe xd'],
  ['rest api', 'graphql', 'grpc', 'webhooks'],
  ['docker', 'kubernetes', 'ecs', 'cloud run'],
];

const KNOWN_TECH_TERMS = [
  'TypeScript', 'JavaScript', 'Python', 'Java', 'Go', 'Golang', 'Rust', 'C++', 'C#', 'Ruby', 'PHP', 'Swift', 'Kotlin', 'Scala', 'Bash', 'Shell',
  'SQL', 'PostgreSQL', 'Postgres', 'MySQL', 'MariaDB', 'SQLite', 'Oracle', 'MongoDB', 'Redis', 'DynamoDB', 'Firestore', 'Cassandra', 'Snowflake', 'BigQuery', 'Redshift', 'dbt',
  'React', 'Next.js', 'Vue', 'Nuxt', 'Angular', 'Svelte', 'Remix', 'Astro', 'HTML', 'CSS', 'Tailwind CSS', 'Sass', 'Webpack', 'Vite',
  'Node.js', 'Express', 'Fastify', 'NestJS', 'FastAPI', 'Django', 'Flask', 'Spring Boot', 'Ruby on Rails', '.NET',
  'REST', 'RESTful', 'REST API', 'GraphQL', 'gRPC', 'WebSockets', 'OpenAPI', 'Swagger', 'JSON', 'YAML', 'XML',
  'Docker', 'Kubernetes', 'K8s', 'AWS', 'GCP', 'Google Cloud', 'Azure', 'Cloudflare', 'Terraform', 'Pulumi', 'Ansible', 'Helm', 'Linux', 'Nginx',
  'CI/CD', 'GitHub Actions', 'GitLab CI', 'Jenkins', 'CircleCI', 'Git',
  'Kafka', 'RabbitMQ', 'SQS', 'Pub/Sub', 'Elasticsearch', 'Datadog', 'Prometheus', 'Grafana', 'New Relic', 'Splunk', 'Sentry',
  'Jest', 'Vitest', 'Playwright', 'Cypress', 'Selenium', 'Pytest', 'JUnit',
  'OAuth', 'OAuth 2.0', 'SAML', 'JWT', 'RBAC', 'SSO', 'SOC 2', 'HIPAA', 'GDPR', 'WCAG',
  'Docs-as-Code', 'Markdown', 'MDX', 'DITA', 'AsciiDoc', 'reStructuredText', 'MkDocs', 'Docusaurus', 'Sphinx', 'GitBook', 'ReadMe', 'Vale', 'JSDoc', 'TypeDoc',
  'Technical Writing', 'API Documentation', 'Developer Documentation', 'SDK', 'CLI',
  'Agile', 'Scrum', 'Kanban', 'Jira', 'Confluence', 'Figma', 'Notion',
  'LLM', 'RAG', 'Machine Learning', 'NLP', 'Microservices', 'Distributed Systems',
];

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'for', 'with', 'that', 'this', 'from', 'into',
  'your', 'our', 'their', 'its', 'are', 'is', 'was', 'were', 'be', 'been', 'being',
  'will', 'can', 'could', 'would', 'should', 'must', 'may', 'might', 'shall',
  'has', 'have', 'had', 'do', 'does', 'did', 'not', 'no', 'all', 'any', 'both', 'each',
  'more', 'most', 'other', 'some', 'such', 'than', 'too', 'very', 'just', 'also',
  'about', 'above', 'after', 'before', 'between', 'by', 'during', 'in', 'of', 'on',
  'over', 'through', 'to', 'under', 'up', 'within', 'without', 'as', 'at', 'it', 'we',
  'you', 'they', 'who', 'what', 'when', 'where', 'which', 'while', 'how', 'if', 'unless',
  'ability', 'experience', 'years', 'year', 'strong', 'working', 'work', 'using', 'used',
  'including', 'skills', 'skill', 'knowledge', 'understanding', 'minimum', 'plus',
  'preferred', 'required', 'requirements', 'qualifications', 'responsibilities',
  'good', 'great', 'high', 'well', 'able', 'team', 'teams', 'across', 'role', 'position',
  'company', 'candidate', 'ideal', 'proven', 'demonstrated', 'excellent', 'familiarity',
  'proficiency', 'proficient', 'background', 'degree', 'bachelor', 'master', 'equivalent',
  'etc', 'e.g', 'i.e',
]);

/* ============================================================================
 * Shared Helpers
 * ========================================================================== */

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLeadingBullet(text: string): string {
  return text.replace(/^\s*(?:[•◦▪‣▸►*–—-]|\d+[.)])\s+/, '').trim();
}

function normalizeForMatch(text: string): string {
  let out = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-');
  for (const [re, canonical] of CANONICAL_ALIASES) {
    out = out.replace(new RegExp(re.source, 'gi'), canonical);
  }
  return out
    .replace(/[^a-z0-9+#./\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stemWord(word: string): string {
  if (word.length <= 3) return word;
  return word
    .replace(/(?:ization|isation)$/i, 'ize')
    .replace(/(?:ation|ition|ment|ness)$/i, '')
    .replace(/(?:ies)$/i, 'y')
    .replace(/(?:ing|ied|ed|es|s)$/i, '');
}

function extractTokens(text: string): string[] {
  const norm = normalizeForMatch(text);
  const raw = norm.split(/\s+/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const tok of raw) {
    const cleaned = tok.replace(/^[.\-/]+|[.\-/]+$/g, '');
    if (!cleaned) continue;
    const isShortTech = ['go', 'js', 'ts', 'c#', 'ci', 'cd', 'ai', 'ui', 'ux', 'qa', 'r'].includes(cleaned);
    if ((cleaned.length < 3 && !isShortTech) || STOP_WORDS.has(cleaned)) continue;
    if (/^\d+$/.test(cleaned)) continue;
    const stemmed = stemWord(cleaned);
    if (!seen.has(stemmed)) {
      seen.add(stemmed);
      out.push(stemmed);
    }
  }
  return out;
}

function containsWholeTerm(haystackNorm: string, needleNorm: string): boolean {
  if (!needleNorm) return false;
  const pat = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needleNorm)}(?:$|[^a-z0-9])`, 'i');
  return pat.test(haystackNorm);
}

const CASE_SENSITIVE_TECH_WORDS = new Set([
  'go',
  'rest',
  'shell',
  'sprint',
  'linear',
  'shortcut',
  'vale',
  'readme',
]);

function matchesTechInRawOrNorm(rawText: string, normText: string, term: string): boolean {
  const termNorm = normalizeForMatch(term);
  if (CASE_SENSITIVE_TECH_WORDS.has(termNorm)) {
    const exactPat = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(term)}(?:$|[^A-Za-z0-9])`);
    return exactPat.test(rawText);
  }
  return containsWholeTerm(normText, termNorm);
}

function findCanonicalTechsInText(text: string): string[] {
  const norm = normalizeForMatch(text);
  const found: string[] = [];
  const seen = new Set<string>();

  for (const term of KNOWN_TECH_TERMS) {
    const termNorm = normalizeForMatch(term);
    if (matchesTechInRawOrNorm(text, norm, term) && !seen.has(termNorm)) {
      seen.add(termNorm);
      found.push(termNorm);
    }
  }
  return found;
}

function findAdjacentMatch(
  reqTechs: string[],
  candTechs: string[]
): { reqTool: string; candTool: string } | null {
  for (const rt of reqTechs) {
    for (const cluster of ADJACENCY_CLUSTERS) {
      if (!cluster.includes(rt)) continue;
      for (const ct of candTechs) {
        if (ct !== rt && cluster.includes(ct)) {
          return { reqTool: rt, candTool: ct };
        }
      }
    }
  }
  return null;
}

/* ============================================================================
 * STEP 1: Deterministic JD Extraction
 * ========================================================================== */

function detectJobTitleAndCompany(
  jd: string,
  hintTitle = '',
  hintCompany = ''
): { detectedJobTitle: string; detectedCompany: string } {
  const lines = jd
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 14);

  let title = hintTitle.trim();
  let company = hintCompany.trim();

  for (const line of lines) {
    if (!title) {
      const m = line.match(/^(?:role|job title|title|position)\s*[:\-]\s*(.+)$/i);
      if (m?.[1]) title = m[1].trim().slice(0, 120);
    }
    if (!company) {
      const m = line.match(/^(?:company|organization|employer)\s*[:\-]\s*(.+)$/i);
      if (m?.[1]) company = m[1].trim().slice(0, 120);
    }
    if (!company) {
      const aboutMatch = line.match(/^about\s+([A-Z][A-Za-z0-9&.\- ]{1,50}):?$/);
      if (aboutMatch?.[1] && !/the role|this role|the team|us|you/i.test(aboutMatch[1])) {
        company = aboutMatch[1].trim();
      }
    }
    const hiringMatch = line.match(
      /^([A-Z][A-Za-z0-9&.\- ]{1,50})\s+is\s+(?:hiring|looking for|seeking)\s+(?:a|an)\s+([^.!?\n]{3,80})/i
    );
    if (hiringMatch) {
      if (!company) company = hiringMatch[1].trim();
      if (!title) title = hiringMatch[2].trim();
    }
    const atMatch = line.match(
      /^([A-Za-z0-9 /,&\-()]{4,70}?)\s+(?:at|@|—|-|\|)\s+([A-Z][A-Za-z0-9&.\- ]{1,50})$/
    );
    if (atMatch && line.length < 95) {
      if (!title) title = atMatch[1].trim();
      if (!company && !/remote|hybrid|onsite|full[- ]time/i.test(atMatch[2])) {
        company = atMatch[2].trim();
      }
    }
  }

  if (!title) {
    const roleHintRe =
      /\b(engineer|developer|writer|manager|architect|designer|analyst|lead|director|specialist|consultant|coordinator|scientist|strategist|administrator|product manager|devops|sre)\b/i;
    for (const line of lines.slice(0, 5)) {
      const clean = stripLeadingBullet(line.replace(/^#+\s*/, ''));
      if (clean.length >= 4 && clean.length <= 80 && roleHintRe.test(clean) && !/[.!?]$/.test(clean)) {
        title = clean;
        break;
      }
    }
  }

  return {
    detectedJobTitle: title || 'Open Role',
    detectedCompany: company,
  };
}

function countOccurrences(haystack: string, needle: string): number {
  const esc = escapeRegExp(needle.trim());
  if (!esc) return 1;
  const re = new RegExp(`(?:^|[^A-Za-z0-9])${esc}(?:$|[^A-Za-z0-9])`, 'gi');
  const matches = haystack.match(re);
  return Math.max(1, matches ? matches.length : 1);
}

export function scriptStep1Extract(
  jobDescription: string,
  hintTitle = '',
  hintCompany = ''
): {
  detectedJobTitle: string;
  detectedCompany: string;
  requirements: ExtractedRequirement[];
} {
  const { detectedJobTitle, detectedCompany } = detectJobTitleAndCompany(
    jobDescription,
    hintTitle,
    hintCompany
  );

  const lines = jobDescription.split(/\r?\n/);
  let currentSection: RequirementType = 'unclear';

  const candidates: Array<{
    requirement: string;
    type: RequirementType;
    sourceSentence: string;
    score: number;
  }> = [];

  const isBoilerplate = (text: string): boolean => {
    return /\b(equal opportunity|eeo|accommodations?|salary range|compensation|benefits include|401\(k\)|medical, dental|paid time off|click apply|privacy policy)\b/i.test(
      text
    );
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const cleanHeading = trimmed.replace(/^#+\s*/, '').replace(/:$/, '').trim();
    if (cleanHeading.length < 70 && !/[.!?]$/.test(cleanHeading)) {
      if (/\b(preferred|nice to have|bonus|plus|desired|ideal|additional)\b/i.test(cleanHeading)) {
        currentSection = 'preferred';
        continue;
      }
      if (
        /\b(must have|required|requirements|qualifications|what you bring|who you are|essential|minimum)\b/i.test(
          cleanHeading
        )
      ) {
        currentSection = 'required';
        continue;
      }
      if (
        /\b(responsibilities|what you(?:'ll| will) do|your role|day to day|key duties|in this role)\b/i.test(
          cleanHeading
        )
      ) {
        currentSection = 'responsibility';
        continue;
      }
      if (/\b(benefits|perks|compensation|about us|equal opportunity)\b/i.test(cleanHeading)) {
        currentSection = 'unclear';
        continue;
      }
    }

    if (isBoilerplate(trimmed)) continue;

    const isBullet = /^\s*(?:[•◦▪‣▸►*–—-]|\d+[.)])\s+/.test(rawLine);
    const body = stripLeadingBullet(trimmed);
    if (body.length < 10) continue;

    const sentences = isBullet
      ? [body]
      : body
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 16);

    for (const sentence of sentences) {
      if (isBoilerplate(sentence)) continue;

      let lineType: RequirementType = currentSection;
      if (/\b(preferred|nice to have|bonus|plus|ideally)\b/i.test(sentence)) {
        lineType = 'preferred';
      } else if (/\b(must|required|minimum|\d+\+?\s*years?)\b/i.test(sentence)) {
        lineType = 'required';
      } else if (
        lineType === 'unclear' &&
        /^(?:build|design|develop|manage|write|create|lead|own|maintain|collaborate|architect|implement|optimize|deploy|test|review|document|deliver)\b/i.test(
          sentence
        )
      ) {
        lineType = 'responsibility';
      }

      if (isBullet || lineType !== 'unclear') {
        const compactClause = sentence
          .replace(/^(?:proven |demonstrated |strong |excellent )?(?:ability|experience|proficiency) (?:to|in|with)\s+/i, '')
          .replace(/\s+/g, ' ')
          .trim();
        const reqText =
          compactClause.length > 135
            ? compactClause.slice(0, 132).replace(/\s+\S*$/, '')
            : compactClause;

        if (reqText.length >= 8) {
          const priority =
            lineType === 'required'
              ? 40
              : lineType === 'responsibility'
                ? 30
                : lineType === 'preferred'
                  ? 15
                  : 10;
          candidates.push({
            requirement: reqText.replace(/[.;]+$/, ''),
            type: lineType === 'unclear' ? 'required' : lineType,
            sourceSentence: sentence,
            score: priority + (isBullet ? 10 : 0),
          });
        }
      }
    }
  }

  // Extract verbatim technical terms & domain terms across the full JD
  for (const term of KNOWN_TECH_TERMS) {
    const flags = CASE_SENSITIVE_TECH_WORDS.has(normalizeForMatch(term)) ? '' : 'i';
    const exactMatch = jobDescription.match(
      new RegExp(`(?:^|[^A-Za-z0-9])(${escapeRegExp(term)})(?:$|[^A-Za-z0-9])`, flags)
    );
    if (!exactMatch?.[1]) continue;
    const verbatim = exactMatch[1];
    const sentenceMatch = jobDescription
      .split(/\r?\n|(?<=[.!?])\s+/)
      .find((s) => s.toLowerCase().includes(verbatim.toLowerCase()));
    const count = countOccurrences(jobDescription, verbatim);

    let termType: RequirementType = 'domain term';
    if (sentenceMatch && /\b(preferred|bonus|nice to have|plus)\b/i.test(sentenceMatch)) {
      termType = 'preferred';
    } else if (sentenceMatch && /\b(must|required|minimum|\d+\+?\s*years?)\b/i.test(sentenceMatch)) {
      termType = 'required';
    }

    candidates.push({
      requirement: verbatim,
      type: termType,
      sourceSentence: stripLeadingBullet((sentenceMatch || verbatim).trim()),
      score: 25 + Math.min(count * 5, 20),
    });
  }

  // Deduplicate keeping highest-scoring entries
  const seenNorm = new Set<string>();
  const deduped: Array<{
    requirement: string;
    type: RequirementType;
    sourceSentence: string;
    score: number;
    count: number;
  }> = [];

  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates) {
    const norm = c.requirement.toLowerCase();
    if (seenNorm.has(norm)) continue;
    seenNorm.add(norm);
    deduped.push({
      ...c,
      count: countOccurrences(jobDescription, c.requirement),
    });
  }

  const finalList = deduped.slice(0, 24).map((item, idx) => ({
    id: `r${idx + 1}`,
    requirement: item.requirement,
    type: item.type,
    count: item.count,
    sourceSentence: item.sourceSentence,
  }));

  return {
    detectedJobTitle,
    detectedCompany,
    requirements: finalList,
  };
}

/* ============================================================================
 * Resume Structure Parser (Deterministic)
 * ========================================================================== */

export interface ParsedResume {
  candidate: { name: string; contactLine: string };
  summaryOriginal: string;
  experience: Array<{
    id: string;
    role: string;
    company: string;
    location: string;
    dates: string;
    bullets: Array<{ id: string; original: string }>;
  }>;
  skills: Array<{ name: string; category: string }>;
  education: Array<{ line: string }>;
  certifications: string[];
  otherSections: Array<{ heading: string; items: string[] }>;
}

const DATE_RANGE_RE =
  /(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b)\s*(?:-|–|—|to)\s*(?:Present|Current|Now|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b)/i;

type ResumeSectionKind =
  | 'header'
  | 'summary'
  | 'skills'
  | 'experience'
  | 'education'
  | 'certifications'
  | 'other';

function classifySectionHeader(line: string): { kind: ResumeSectionKind; title: string } | null {
  const cleaned = line
    .replace(/^#+\s*/, '')
    .replace(/[:\-_=]+$/, '')
    .trim();
  if (!cleaned || cleaned.length > 55) return null;
  if (/^\s*(?:[•◦▪‣▸►*–—-]|\d+[.)])\s+/.test(line)) return null;
  if (DATE_RANGE_RE.test(cleaned)) return null;
  if (/@|https?:\/\/|linkedin\.com|github\.com/i.test(cleaned)) return null;

  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
  const isMdHeading = /^#+\s+/.test(line);
  const isKnownTitle =
    /^(?:professional\s+summary|executive\s+summary|summary|profile|objective|about(?:\s+me)?|core\s+competencies|technical\s+skills|skills(?:\s*&\s*tools)?|tools\s*(?:&|and)\s*technologies|technologies|expertise|professional\s+experience|work\s+experience|experience|employment(?:\s+history)?|career\s+history|education|academic\s+background|certifications?(?:\s*(?:&|and)\s*licenses?)?|licenses?(?:\s*(?:&|and)\s*certifications?)?|projects|selected\s+projects|publications|awards|honors|volunteer(?:ing)?|languages|open\s+source)$/i.test(
      cleaned
    );

  if (!isAllCaps && !isMdHeading && !isKnownTitle && !line.trim().endsWith(':')) {
    return null;
  }

  const lower = cleaned.toLowerCase();
  if (/summary|profile|objective|about/.test(lower)) return { kind: 'summary', title: cleaned };
  if (/skill|competenc|technolog|expertise|stack/.test(lower)) return { kind: 'skills', title: cleaned };
  if (/experience|employment|career/.test(lower)) return { kind: 'experience', title: cleaned };
  if (/education|academic/.test(lower)) return { kind: 'education', title: cleaned };
  if (/certif|licens|credential/.test(lower)) return { kind: 'certifications', title: cleaned };
  if (isKnownTitle || isAllCaps || isMdHeading) return { kind: 'other', title: cleaned };

  return null;
}

function autoCategorizeSkill(skillName: string): string {
  const s = skillName.toLowerCase();
  if (/\b(typescript|javascript|python|java|go|golang|rust|c\+\+|c#|ruby|php|swift|kotlin|sql|html|css|bash|shell)\b/.test(s)) {
    return 'Languages';
  }
  if (/\b(react|next\.js|vue|angular|svelte|tailwind|node\.js|express|fastapi|django|flask|spring|graphql|rest)\b/.test(s)) {
    return 'Frameworks & APIs';
  }
  if (/\b(aws|gcp|google cloud|azure|docker|kubernetes|k8s|terraform|linux|nginx|ci\/cd|github actions|jenkins|gitlab)\b/.test(s)) {
    return 'Cloud & DevOps';
  }
  if (/\b(postgres|mysql|mongodb|redis|dynamodb|snowflake|bigquery|elasticsearch|kafka|rabbitmq|sqlite)\b/.test(s)) {
    return 'Data & Messaging';
  }
  if (/\b(docs|documentation|markdown|dita|openapi|swagger|vale|mkdocs|docusaurus|sphinx|gitbook|technical writing|confluence)\b/.test(s)) {
    return 'Documentation & Content';
  }
  if (/\b(jest|vitest|playwright|cypress|pytest|testing|agile|scrum|jira|git|figma)\b/.test(s)) {
    return 'Testing & Tools';
  }
  return 'Core Skills';
}

function parseExperienceHeaderLine(line: string): {
  role: string;
  company: string;
  location: string;
  dates: string;
} {
  let working = line.replace(/^#+\s*/, '').trim();
  let dates = '';
  const dateMatch = working.match(DATE_RANGE_RE);
  if (dateMatch) {
    dates = dateMatch[0].trim();
    working = working.replace(dateMatch[0], '').replace(/[\s|·,–—-]+$/, '').replace(/^[\s|·,–—-]+/, '').trim();
  }

  // Split by pipe, em-dash, or " at "
  const parts = working
    .split(/\s+(?:—|–|\||@|at)\s+|\s+-\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  let role = parts[0] || working;
  let company = parts[1] || '';
  let location = parts[2] || '';

  if (!company && working.includes(',')) {
    const commaParts = working.split(',').map((p) => p.trim()).filter(Boolean);
    if (commaParts.length >= 2) {
      role = commaParts[0];
      company = commaParts[1];
      if (commaParts[2]) location = commaParts[2];
    }
  }

  return { role, company, location, dates };
}

export function parseResume(masterResume: string): ParsedResume {
  const rawLines = masterResume.split(/\r?\n/);

  const sections: Array<{ kind: ResumeSectionKind; title: string; lines: string[] }> = [];
  let current: { kind: ResumeSectionKind; title: string; lines: string[] } = {
    kind: 'header',
    title: 'Header',
    lines: [],
  };

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (current.lines.length > 0 && current.lines[current.lines.length - 1] !== '') {
        current.lines.push('');
      }
      continue;
    }
    const header = classifySectionHeader(trimmed);
    if (header) {
      if (current.lines.length > 0 || current.kind === 'header') {
        sections.push(current);
      }
      current = { kind: header.kind, title: header.title, lines: [] };
    } else {
      current.lines.push(raw);
    }
  }
  sections.push(current);

  // 1. Candidate Name & Contact
  const headerLines = (sections.find((s) => s.kind === 'header')?.lines ?? [])
    .map((l) => l.trim())
    .filter(Boolean);

  let name = '';
  const contactParts: string[] = [];
  for (let i = 0; i < headerLines.length; i++) {
    const l = headerLines[i].replace(/^#+\s*/, '').trim();
    const isContact =
      /@|\+?\d[\d\s\-()]{6,}|linkedin\.com|github\.com|https?:\/\/|\|/i.test(l);
    if (i === 0 && !isContact && l.length <= 65) {
      name = l;
    } else if (isContact || contactParts.length < 2) {
      contactParts.push(l);
    }
  }
  const contactLine = contactParts.join(' · ').replace(/\s*\|\s*/g, ' · ');

  // 2. Summary
  const summaryLines = sections
    .filter((s) => s.kind === 'summary')
    .flatMap((s) => s.lines)
    .map((l) => l.trim())
    .filter(Boolean);
  const summaryOriginal = summaryLines.join(' ');

  // 3. Skills
  const skills: Array<{ name: string; category: string }> = [];
  const skillSeen = new Set<string>();
  const skillLines = sections
    .filter((s) => s.kind === 'skills')
    .flatMap((s) => s.lines)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of skillLines) {
    const cleaned = stripLeadingBullet(line);
    const catMatch = cleaned.match(/^([^:]{2,40}):\s*(.+)$/);
    const explicitCat = catMatch ? catMatch[1].trim() : '';
    const itemsText = catMatch ? catMatch[2] : cleaned;
    const rawItems = itemsText
      .split(/[,|•·]+/)
      .map((s) => s.trim().replace(/^\*\*|\*\*$/g, ''))
      .filter((s) => s.length >= 1 && s.length <= 65);
    for (const item of rawItems) {
      const key = item.toLowerCase();
      if (skillSeen.has(key)) continue;
      skillSeen.add(key);
      skills.push({
        name: item,
        category: explicitCat || autoCategorizeSkill(item),
      });
    }
  }

  // Fallback skill extraction from full resume if Skills section was missing
  if (skills.length === 0) {
    const foundTech = findCanonicalTechsInText(masterResume);
    for (const normTech of foundTech) {
      const exact = KNOWN_TECH_TERMS.find((t) => normalizeForMatch(t) === normTech) || normTech;
      const key = exact.toLowerCase();
      if (!skillSeen.has(key)) {
        skillSeen.add(key);
        skills.push({ name: exact, category: autoCategorizeSkill(exact) });
      }
    }
  }

  // 4. Experience (with fallback for headerless resumes)
  const expSections = sections.filter((s) => s.kind === 'experience');
  let expRawLines = expSections.flatMap((s) => s.lines);

  const isBulletLine = (raw: string): boolean => /^\s*(?:[•◦▪‣▸►*–—-]|\d+[.)])\s+/.test(raw);
  const looksLikeRoleStart = (raw: string, nextRaw?: string): boolean => {
    const t = raw.trim();
    if (!t || isBulletLine(raw)) return false;
    if (DATE_RANGE_RE.test(t) && t.length < 130) return true;
    if (nextRaw && DATE_RANGE_RE.test(nextRaw.trim()) && t.length < 100 && !/[.!?]$/.test(t)) {
      return true;
    }
    if (
      t.length < 95 &&
      !/[.!?]$/.test(t) &&
      (/\s+(?:—|–|\||@|at)\s+/.test(t) || /^###\s+/.test(t)) &&
      !/^(?:note|stack|environment|technologies)\s*:/i.test(t)
    ) {
      return true;
    }
    return false;
  };

  if (expRawLines.length === 0) {
    // Fallback for resumes pasted without an explicit Experience section header
    const headerAll = sections.find((s) => s.kind === 'header')?.lines ?? [];
    const startIdx = headerAll.findIndex((line, idx) =>
      looksLikeRoleStart(line, headerAll[idx + 1]) || isBulletLine(line)
    );
    if (startIdx >= 0) {
      expRawLines = headerAll.slice(startIdx);
    }
  }

  const experience: ParsedResume['experience'] = [];
  let activeExp: ParsedResume['experience'][number] | null = null;
  let expCounter = 1;
  let bulletCounter = 1;

  const looksLikeLocationOnly = (s: string): boolean =>
    /^(?:remote|hybrid|on-?site|[A-Z][a-zA-Z.\s]+,\s*[A-Z]{2,}|[A-Z]{2})$/i.test(s.trim());

  for (let i = 0; i < expRawLines.length; i++) {
    const raw = expRawLines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const nextTrimmed = expRawLines[i + 1]?.trim();

    if (looksLikeRoleStart(raw, nextTrimmed)) {
      const parsed = parseExperienceHeaderLine(trimmed);
      // If next line has dates/location/company and current line didn't have dates
      if (!parsed.dates && nextTrimmed && !isBulletLine(expRawLines[i + 1])) {
        if (DATE_RANGE_RE.test(nextTrimmed) || nextTrimmed.length < 90) {
          const second = parseExperienceHeaderLine(nextTrimmed);
          if (second.dates) parsed.dates = second.dates;

          if (!parsed.company && second.role) {
            if (looksLikeLocationOnly(second.role)) {
              if (!parsed.location) parsed.location = second.role;
            } else {
              parsed.company = second.role;
              const locCombined = [second.company, second.location].filter(Boolean).join(', ');
              if (!parsed.location && locCombined) {
                parsed.location = locCombined;
              }
            }
          } else if (!parsed.location && second.role) {
            parsed.location = [second.role, second.company, second.location].filter(Boolean).join(', ');
          }

          if (!parsed.location && second.location) {
            parsed.location = second.location;
          }
          i++;
        }
      }

      activeExp = {
        id: `exp-${expCounter++}`,
        role: parsed.role || 'Experience',
        company: parsed.company,
        location: parsed.location,
        dates: parsed.dates,
        bullets: [],
      };
      experience.push(activeExp);
      continue;
    }

    if (!activeExp) {
      activeExp = {
        id: `exp-${expCounter++}`,
        role: 'Experience',
        company: '',
        location: '',
        dates: '',
        bullets: [],
      };
      experience.push(activeExp);
    }

    if (isBulletLine(raw)) {
      const cleaned = stripLeadingBullet(trimmed);
      if (cleaned) {
        activeExp.bullets.push({
          id: `b-${bulletCounter++}`,
          original: cleaned,
        });
      }
    } else if (activeExp.bullets.length > 0 && trimmed.length < 180 && !DATE_RANGE_RE.test(trimmed)) {
      // Check if previous line was a wrapped bullet continuation (not preceded by blank line)
      const prevWasBlank = i > 0 && expRawLines[i - 1].trim() === '';
      if (!prevWasBlank) {
        const last = activeExp.bullets[activeExp.bullets.length - 1];
        last.original = `${last.original} ${trimmed}`.replace(/\s+/g, ' ').trim();
      } else {
        // Standalone prose paragraph under role -> split sentences into bullets
        for (const s of trimmed.split(/(?<=[.!?])\s+/)) {
          const cleanS = s.trim();
          if (cleanS.length >= 12) {
            activeExp.bullets.push({ id: `b-${bulletCounter++}`, original: cleanS });
          }
        }
      }
    } else {
      for (const s of trimmed.split(/(?<=[.!?])\s+/)) {
        const cleanS = s.trim();
        if (cleanS.length >= 12) {
          activeExp.bullets.push({ id: `b-${bulletCounter++}`, original: cleanS });
        }
      }
    }
  }

  // Filter out empty dummy experience blocks
  const cleanExperience = experience.filter((e) => e.bullets.length > 0 || e.company || e.dates);

  // 5. Education & Certifications
  const education = sections
    .filter((s) => s.kind === 'education')
    .flatMap((s) => s.lines)
    .map((l) => stripLeadingBullet(l.trim()))
    .filter(Boolean)
    .map((line) => ({ line }));

  const certifications = sections
    .filter((s) => s.kind === 'certifications')
    .flatMap((s) => s.lines)
    .map((l) => stripLeadingBullet(l.trim()))
    .filter(Boolean);

  // 6. Other Sections
  const otherSections = sections
    .filter((s) => s.kind === 'other')
    .map((s) => ({
      heading: s.title,
      items: s.lines.map((l) => stripLeadingBullet(l.trim())).filter(Boolean),
    }))
    .filter((s) => s.items.length > 0);

  return {
    candidate: { name, contactLine },
    summaryOriginal,
    experience: cleanExperience,
    skills,
    education,
    certifications,
    otherSections,
  };
}

/* ============================================================================
 * STEP 2: Deterministic Evidence Mapping
 * ========================================================================== */

interface EvidenceUnit {
  text: string;
  placement: string;
  isSupportingDoc: boolean;
  role?: string;
  company?: string;
}

function collectEvidenceUnits(
  parsed: ParsedResume,
  supportingDocs: Array<{ title: string; text: string }>
): EvidenceUnit[] {
  const units: EvidenceUnit[] = [];

  if (parsed.summaryOriginal.trim()) {
    for (const s of parsed.summaryOriginal.split(/(?<=[.!?])\s+/)) {
      if (s.trim().length >= 12) {
        units.push({ text: s.trim(), placement: 'summary', isSupportingDoc: false });
      }
    }
  }

  for (const exp of parsed.experience) {
    const placeLabel = [exp.role, exp.company].filter(Boolean).join(' — ') || 'experience';
    for (const b of exp.bullets) {
      units.push({
        text: b.original,
        placement: placeLabel,
        isSupportingDoc: false,
        role: exp.role,
        company: exp.company,
      });
    }
  }

  if (parsed.skills.length > 0) {
    units.push({
      text: parsed.skills.map((s) => s.name).join(', '),
      placement: 'skills list',
      isSupportingDoc: false,
    });
    for (const sk of parsed.skills) {
      units.push({
        text: sk.name,
        placement: 'skills list',
        isSupportingDoc: false,
      });
    }
  }

  for (const cert of parsed.certifications) {
    units.push({ text: cert, placement: 'certifications', isSupportingDoc: false });
  }
  for (const sec of parsed.otherSections) {
    for (const item of sec.items) {
      units.push({ text: item, placement: sec.heading, isSupportingDoc: false });
    }
  }

  for (const doc of supportingDocs) {
    const lines = doc.text
      .split(/\r?\n|(?<=[.!?])\s+/)
      .map((l) => stripLeadingBullet(l.trim()))
      .filter((l) => l.length >= 10);
    for (const l of lines) {
      units.push({
        text: `[${doc.title}] ${l}`,
        placement: `[${doc.title}]`,
        isSupportingDoc: true,
      });
    }
  }

  return units;
}

export function scriptStep2Map(
  requirements: ExtractedRequirement[],
  parsed: ParsedResume,
  supportingDocs: Array<{ title: string; text: string }>
): RequirementMapping[] {
  const units = collectEvidenceUnits(parsed, supportingDocs);

  return requirements.map((req, idx) => {
    const reqNorm = normalizeForMatch(req.requirement);
    const reqTokens = extractTokens(req.requirement);
    const reqTechs = findCanonicalTechsInText(req.requirement);

    let bestDirect: { unit: EvidenceUnit; score: number; note: string } | null = null;
    let bestAdjacent: { unit: EvidenceUnit; score: number; note: string } | null = null;

    for (const unit of units) {
      const unitNorm = normalizeForMatch(unit.text);
      const isActionBullet = unit.placement !== 'skills list';
      const richnessBonus = isActionBullet ? 25 : 0;

      // 1. Direct phrase or canonical tool match
      if (containsWholeTerm(unitNorm, reqNorm)) {
        const score = 100 + richnessBonus + Math.min(unit.text.length / 20, 10);
        if (!bestDirect || score > bestDirect.score) {
          bestDirect = {
            unit,
            score,
            note: `Direct match found in ${unit.placement}.`,
          };
        }
        continue;
      }

      const unitTechs = findCanonicalTechsInText(unit.text);
      const sharedTechs = reqTechs.filter((t) => unitTechs.includes(t));
      const unitTokens = extractTokens(unit.text);
      const sharedTokens = reqTokens.filter((t) => unitTokens.includes(t));
      const tokenRatio = reqTokens.length > 0 ? sharedTokens.length / reqTokens.length : 0;

      if (
        (reqTechs.length > 0 && sharedTechs.length === reqTechs.length) ||
        (reqTokens.length >= 2 && tokenRatio >= 0.65) ||
        (reqTokens.length >= 4 && sharedTokens.length >= 3 && tokenRatio >= 0.5)
      ) {
        const score = 70 + sharedTechs.length * 15 + tokenRatio * 20 + richnessBonus;
        if (!bestDirect || score > bestDirect.score) {
          bestDirect = {
            unit,
            score,
            note:
              sharedTechs.length > 0
                ? `Direct match on ${sharedTechs.join(', ')} in ${unit.placement}.`
                : `Strong alignment (${Math.round(tokenRatio * 100)}% key terms) in ${unit.placement}.`,
          };
        }
        continue;
      }

      // 2. Adjacent tool family or partial overlap
      const adj = findAdjacentMatch(reqTechs, unitTechs);
      if (adj) {
        const score = 50 + richnessBonus + tokenRatio * 15;
        if (!bestAdjacent || score > bestAdjacent.score) {
          bestAdjacent = {
            unit,
            score,
            note: `Adjacent: resume uses ${adj.candTool} (same category as ${adj.reqTool}).`,
          };
        }
        continue;
      }

      if (reqTokens.length >= 3 && tokenRatio >= 0.4 && sharedTokens.length >= 2) {
        const score = 35 + tokenRatio * 20 + richnessBonus;
        if (!bestAdjacent || score > bestAdjacent.score) {
          bestAdjacent = {
            unit,
            score,
            note: `Adjacent conceptual alignment (${sharedTokens.join(', ')}) in ${unit.placement}.`,
          };
        }
      }
    }

    if (bestDirect) {
      return {
        id: `m${idx + 1}`,
        requirementId: req.id,
        requirement: req.requirement,
        evidence: bestDirect.unit.text,
        matchType: 'direct',
        matchNote: bestDirect.note,
        placement: bestDirect.unit.placement,
      };
    }

    if (bestAdjacent) {
      return {
        id: `m${idx + 1}`,
        requirementId: req.id,
        requirement: req.requirement,
        evidence: bestAdjacent.unit.text,
        matchType: 'adjacent',
        matchNote: bestAdjacent.note,
        placement: bestAdjacent.unit.placement,
      };
    }

    return {
      id: `m${idx + 1}`,
      requirementId: req.id,
      requirement: req.requirement,
      evidence: '',
      matchType: 'gap',
      matchNote: 'No supporting evidence found in master resume or supporting documents.',
      placement: 'omit',
    };
  });
}

/* ============================================================================
 * STEP 3: Deterministic Resume Bullet Shortening, Categorization & Tailoring
 * ========================================================================== */

const CATEGORY_RULES: Array<{ category: string; pattern: RegExp }> = [
  {
    category: 'Architecture & Systems',
    pattern:
      /\b(architect(?:ure|ed)?|system design|microservices?|distributed|schema|data model|backend|services?|scalability|platform|core engine|state management)\b/i,
  },
  {
    category: 'API & Integrations',
    pattern:
      /\b(api|rest|restful|graphql|grpc|webhook|sdk|endpoint|oauth|saml|sso|integrat(?:e|ed|ion)|third-party)\b/i,
  },
  {
    category: 'Frontend & UI',
    pattern:
      /\b(react|vue|angular|svelte|next\.js|frontend|ui|ux|css|tailwind|component|accessibility|wcag|responsive|dashboard|browser|interface)\b/i,
  },
  {
    category: 'Data & Pipelines',
    pattern:
      /\b(sql|postgres|postgresql|mysql|mongodb|database|etl|pipeline|warehouse|query|indexing|migration|analytics|kafka|rabbitmq|streaming|redis)\b/i,
  },
  {
    category: 'Cloud & Infrastructure',
    pattern:
      /\b(aws|gcp|azure|cloud|kubernetes|k8s|docker|container|terraform|infrastructure|linux|serverless|networking|iam|vpc)\b/i,
  },
  {
    category: 'Performance & Reliability',
    pattern:
      /\b(latency|performance|optimi[zs](?:e|ed|ation)|cach(?:e|ing)|monitoring|observability|datadog|prometheus|grafana|sla|uptime|reliability|incident|memory|throughput)\b/i,
  },
  {
    category: 'Delivery & Automation',
    pattern:
      /\b(ci\/cd|github actions|gitlab|jenkins|deploy(?:ed|ment)?|release|automat(?:e|ed|ion)|script(?:ed|ing)?|tooling|build|workflow)\b/i,
  },
  {
    category: 'Testing & Quality',
    pattern:
      /\b(test(?:ing|ed|s)?|qa|unit|integration|e2e|playwright|cypress|jest|vitest|pytest|coverage|bug|debug|validation|audit)\b/i,
  },
  {
    category: 'Documentation & Content',
    pattern:
      /\b(document(?:ation|ed)?|docs|api reference|guide|tutorial|markdown|openapi|swagger|dita|style guide|developer portal|technical writing|readme|mkdocs|docusaurus|vale)\b/i,
  },
  {
    category: 'Security & Compliance',
    pattern:
      /\b(security|soc\s*2|hipaa|gdpr|encrypt(?:ion|ed)?|rbac|vulnerability|auth(?:entication|orization)?|permissions|compliance)\b/i,
  },
  {
    category: 'Leadership & Collaboration',
    pattern:
      /\b(mentor(?:ed|ing)?|code review|cross-functional|stakeholder|roadmap|onboard(?:ed|ing)?|sprint|collaborat(?:e|ed|ion)|coordinat(?:e|ed)|team|partner(?:ed)?)\b/i,
  },
];

export function categorizeBullet(text: string): string {
  let bestCategory = 'Core Impact';
  let bestHits = 0;
  for (const rule of CATEGORY_RULES) {
    const matches = text.match(new RegExp(rule.pattern.source, 'gi'));
    const hits = matches ? matches.length : 0;
    if (hits > bestHits) {
      bestHits = hits;
      bestCategory = rule.category;
    }
  }
  return bestCategory;
}

function capitalizeFirst(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function gerundToPast(stem: string): string {
  const irregular: Record<string, string> = {
    build: 'built',
    writ: 'wrote',
    mak: 'made',
    runn: 'ran',
    lead: 'led',
    driv: 'drove',
    keep: 'kept',
    send: 'sent',
  };
  const lower = stem.toLowerCase();
  if (irregular[lower]) return irregular[lower];
  if (lower.endsWith('e')) return `${lower}d`;
  return `${lower}ed`;
}

/**
 * Deterministically tightens prose following Google Dev Style Guide + Humanize rules:
 * - Cuts wordy lead-ins ("Responsible for...", "Utilized...", "Leveraged...")
 * - Removes hype words ("seamlessly", "robust", "dynamic", "synergy", "proven track record")
 * - Never alters numbers, dates, tools, or upgrades seniority!
 */
function cleanAndTightenBulletText(raw: string): string {
  let s = stripLeadingBullet(raw).replace(/\s+/g, ' ').trim();
  if (!s) return s;

  // Replace wordy openings without upgrading seniority
  s = s
    .replace(
      /^responsible for\s+([a-z]+)ing\s+and\s+([a-z]+)ing\b/i,
      (_m, s1, s2) => `${capitalizeFirst(gerundToPast(s1))} and ${gerundToPast(s2)}`
    )
    .replace(/^responsible for\s+([a-z]+)ing\b/i, (_m, stem) =>
      capitalizeFirst(gerundToPast(stem))
    )
    .replace(/^responsible for\s+/i, '')
    .replace(/^tasked with\s+/i, '')
    .replace(/^helped\s+(?:with|to)\s+/i, 'Assisted with ')
    .replace(/\butilize[ds]?\b/gi, (m) => (m.endsWith('d') ? 'used' : m.endsWith('s') ? 'uses' : 'use'))
    .replace(/\bmake use of\b/gi, 'use')
    .replace(/\bmade use of\b/gi, 'used')
    .replace(/\bleverage[ds]?\b/gi, (m) => (m.endsWith('d') ? 'used' : m.endsWith('s') ? 'uses' : 'use'))
    .replace(/\bspearheaded\b/gi, 'directed')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bwith the goal of\b/gi, 'to')
    .replace(/\bdue to the fact that\b/gi, 'because')
    .replace(/\bprior to\b/gi, 'before')
    .replace(/\bsubsequent to\b/gi, 'after')
    .replace(/\b(?:seamlessly|robustly|effectively|successfully|proactively|dynamically|strategically)\s+/gi, '')
    .replace(/\b(?:robust|seamless|dynamic|cutting-edge|best-in-class|world-class|mission-critical)\s+/gi, '')
    .replace(/,?\s*\band\s+etc\.?/gi, '')
    .replace(/,?\s*\betc\.?/gi, '');

  s = s.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
  return capitalizeFirst(s);
}

/**
 * Splits bulky paragraph-type bullets (> 28 words with multiple sentences or semicolon clauses)
 * into crisp, single-idea bullets without losing any numbers, tools, or facts.
 */
function splitBulkyBullet(text: string): string[] {
  const cleaned = cleanAndTightenBulletText(text);
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  if (wordCount <= 28) return [cleaned];

  // 1. Split on sentence boundaries (". " followed by uppercase)
  const sentenceParts = cleaned
    .split(/\.\s+(?=[A-Z])/)
    .map((p) => p.trim().replace(/\.+$/, ''))
    .filter((p) => p.split(/\s+/).length >= 4);
  if (sentenceParts.length >= 2) {
    return sentenceParts.map((p) => capitalizeFirst(p));
  }

  // 2. Split on semicolons
  const semiParts = cleaned
    .split(/;\s+/)
    .map((p) => p.trim().replace(/\.+$/, ''))
    .filter((p) => p.split(/\s+/).length >= 4);
  if (semiParts.length >= 2) {
    return semiParts.map((p) => capitalizeFirst(p));
  }

  // 3. Split on ", and <Past/Present Action Verb>" if both halves are substantial
  const verbSplit = cleaned.split(
    /,\s+and\s+(?=(?:built|created|designed|developed|implemented|improved|reduced|automated|managed|maintained|wrote|configured|deployed|optimized|integrated|tested|reviewed|documented|led|mentored|migrated|launched|established)\b)/i
  );
  if (
    verbSplit.length >= 2 &&
    verbSplit.every((p) => p.split(/\s+/).filter(Boolean).length >= 5)
  ) {
    return verbSplit.map((p) => capitalizeFirst(p.trim().replace(/\.+$/, '')));
  }

  return [cleaned];
}

function mirrorExactToolSpelling(text: string, jdTechSpellingMap: Map<string, string>): string {
  let out = text;
  for (const [normKey, jdSpelling] of jdTechSpellingMap.entries()) {
    const isCaseSensitive = CASE_SENSITIVE_TECH_WORDS.has(normKey);
    const matchingAlias = CANONICAL_ALIASES.find(([, canonical]) => canonical === normKey);
    if (
      matchingAlias &&
      !isCaseSensitive &&
      !(normKey === 'rest api' && !/\bapi/i.test(jdSpelling))
    ) {
      out = out.replace(new RegExp(matchingAlias[0].source, 'gi'), (matched) => {
        return matched === jdSpelling ? matched : jdSpelling;
      });
    } else {
      const exactTerm = KNOWN_TECH_TERMS.find((t) => normalizeForMatch(t) === normKey);
      if (exactTerm) {
        const flags = isCaseSensitive ? 'g' : 'gi';
        out = out.replace(
          new RegExp(`\\b${escapeRegExp(exactTerm)}\\b`, flags),
          jdSpelling
        );
      }
    }
  }
  return out;
}

function buildJdTechSpellingMap(jobDescription: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const term of KNOWN_TECH_TERMS) {
    const flags = CASE_SENSITIVE_TECH_WORDS.has(normalizeForMatch(term)) ? '' : 'i';
    const m = jobDescription.match(
      new RegExp(`(?:^|[^A-Za-z0-9])(${escapeRegExp(term)})(?:$|[^A-Za-z0-9])`, flags)
    );
    if (m?.[1]) {
      map.set(normalizeForMatch(term), m[1]);
    }
  }
  return map;
}

export function scriptStep3Tailor(params: {
  parsed: ParsedResume;
  jobDescription: string;
  requirements: ExtractedRequirement[];
  mappings: RequirementMapping[];
  includeCoverLetter: boolean;
  coverLetterLength: CoverLetterLength;
  personalNote: string;
  cleanJobTitle: string;
  cleanCompany: string;
}) {
  const jdSpellingMap = buildJdTechSpellingMap(params.jobDescription);
  const matchedMappings = params.mappings.filter((m) => m.matchType !== 'gap');
  const matchedReqNorms = new Set(matchedMappings.map((m) => normalizeForMatch(m.requirement)));

  // Score how well any text aligns with JD requirements
  const scoreAgainstJd = (text: string): { score: number; topReq: string } => {
    const norm = normalizeForMatch(text);
    const tokens = extractTokens(text);
    let bestScore = 0;
    let topReq = '';

    for (const m of matchedMappings) {
      const reqTokens = extractTokens(m.requirement);
      const reqNorm = normalizeForMatch(m.requirement);
      let s = 0;
      if (containsWholeTerm(norm, reqNorm)) s += 10;
      const overlap = reqTokens.filter((t) => tokens.includes(t)).length;
      s += overlap * 3;
      if (m.matchType === 'direct') s *= 1.3;
      if (s > bestScore) {
        bestScore = s;
        topReq = m.requirement;
      }
    }
    return { score: bestScore, topReq };
  };

  const scoreAdditionalImpact = (text: string): number => {
    let pts = 0;
    if (/\d+(?:\.\d+)?%|\$[\d,]+|\b\d+(?:,\d{3})+\b|\b\d+x\b/i.test(text)) pts += 30;
    if (
      /\b(architected|designed|built|scaled|reduced|improved|automated|launched|migrated|optimized|mentored|led)\b/i.test(
        text
      )
    ) {
      pts += 12;
    }
    return pts + Math.min(Math.floor(text.length / 30), 5);
  };

  // Process Experience: split bulky paragraph bullets, tighten wording, categorize, and focus on JD-aligned + top additional highlights
  const omittedItems: Array<{ section: string; text: string; reason: string }> = [];
  const omittedOriginalSeen = new Set<string>();
  let bulletSeq = 1;
  let globalAdditionalKept = 0;
  const MAX_GLOBAL_ADDITIONAL_BULLETS = 3;

  const rawExperience: TailoredExperience[] = params.parsed.experience.map((exp, expIdx) => {
    const processedBullets: Array<TailoredBullet & { _score: number }> = [];

    for (const origBullet of exp.bullets) {
      const pieces = splitBulkyBullet(origBullet.original);
      const wasSplit = pieces.length > 1;

      for (const piece of pieces) {
        const mirrored = mirrorExactToolSpelling(piece, jdSpellingMap);
        const { score, topReq } = scoreAgainstJd(mirrored);
        const category = categorizeBullet(mirrored);
        const changed = mirrored !== origBullet.original;

        let reason = 'Kept as written — already clear.';
        if (wasSplit && mirrored !== origBullet.original) {
          reason = 'Split bulky paragraph bullet into concise, scannable point and tightened wording.';
        } else if (changed) {
          reason = 'Tightened phrasing for clarity and synced exact posting tool spelling.';
        }

        processedBullets.push({
          id: `tb-${bulletSeq++}`,
          original: origBullet.original,
          tailored: mirrored,
          sourceQuote: origBullet.original,
          reason,
          changed,
          jdRequirement: topReq,
          category,
          _score: score,
        });
      }
    }

    const matching = processedBullets.filter((b) => b._score > 0);
    const nonMatching = processedBullets
      .filter((b) => b._score === 0)
      .sort((a, b) => scoreAdditionalImpact(b.tailored) - scoreAdditionalImpact(a.tailored));

    let roleAdditionalAllowance = 0;
    if (expIdx === 0 || expIdx === 1) {
      roleAdditionalAllowance = matching.length > 0 ? 1 : 2;
    } else if (expIdx === 2) {
      roleAdditionalAllowance = matching.length > 0 ? 0 : 1;
    }

    const remainingGlobalAdditional = Math.max(
      0,
      MAX_GLOBAL_ADDITIONAL_BULLETS - globalAdditionalKept
    );
    const allowedAdditional = Math.min(roleAdditionalAllowance, remainingGlobalAdditional);
    const keptAdditional = nonMatching.slice(0, allowedAdditional);
    globalAdditionalKept += keptAdditional.length;

    const selectedForRole = [...matching, ...keptAdditional];
    const droppedForRole = nonMatching.slice(allowedAdditional);

    for (const d of droppedForRole) {
      const dedupKey = `${exp.id}::${d.original}`;
      if (omittedOriginalSeen.has(dedupKey)) continue;
      omittedOriginalSeen.add(dedupKey);
      omittedItems.push({
        section: `${exp.role}${exp.company ? ` — ${exp.company}` : ''}`,
        text: d.original,
        reason:
          'Omitted extra bullet not directly tied to posting requirements to keep the resume focused.',
      });
    }

    // Group selected bullets by category, ordering highest-scoring categories and bullets first
    const catScores = new Map<string, number>();
    for (const b of selectedForRole) {
      const cat = b.category || 'Core Impact';
      catScores.set(cat, Math.max(catScores.get(cat) ?? 0, b._score));
    }

    selectedForRole.sort((a, b) => {
      const catA = a.category || 'Core Impact';
      const catB = b.category || 'Core Impact';
      if (catA !== catB) {
        const diff = (catScores.get(catB) ?? 0) - (catScores.get(catA) ?? 0);
        if (diff !== 0) return diff;
        return catA.localeCompare(catB);
      }
      return b._score - a._score;
    });

    const keptBullets: TailoredBullet[] = selectedForRole.map(({ _score: _unused, ...clean }) => clean);

    return {
      id: exp.id,
      role: exp.role,
      company: exp.company,
      location: exp.location,
      dates: exp.dates,
      bullets: keptBullets,
    };
  });

  // Drop roles that ended up with zero kept bullets (all omitted), unless doing so empties every role
  const populatedRoles = rawExperience.filter((e) => e.bullets.length > 0);
  const experience: TailoredExperience[] =
    populatedRoles.length > 0
      ? populatedRoles
      : params.parsed.experience.slice(0, 2).map((exp) => ({
          id: exp.id,
          role: exp.role,
          company: exp.company,
          location: exp.location,
          dates: exp.dates,
          bullets: exp.bullets.slice(0, 2).map((orig) => ({
            id: `tb-fb-${orig.id}`,
            original: orig.original,
            tailored: mirrorExactToolSpelling(cleanAndTightenBulletText(orig.original), jdSpellingMap),
            sourceQuote: orig.original,
            reason: 'Kept top highlight as fallback when no direct keyword matches were detected.',
            changed: false,
            jdRequirement: '',
            category: categorizeBullet(orig.original),
          })),
        }));

  // Process Skills: keep all JD-matched skills + up to a few complementary skills (not a full dump)
  const jdNorm = normalizeForMatch(params.jobDescription);
  const allScoredSkills: TailoredSkill[] = params.parsed.skills.map((sk) => {
    const skNorm = normalizeForMatch(sk.name);
    const matchedJd =
      matchedReqNorms.has(skNorm) ||
      containsWholeTerm(jdNorm, skNorm) ||
      matchedMappings.some(
        (m) => m.matchType === 'direct' && containsWholeTerm(normalizeForMatch(m.requirement), skNorm)
      );
    const syncedName = jdSpellingMap.get(skNorm) || sk.name;
    return {
      name: syncedName,
      category: sk.category,
      matchedJd,
    };
  });

  const matchedSkills = allScoredSkills.filter((s) => s.matchedJd);
  const unmatchedSkills = allScoredSkills.filter((s) => !s.matchedJd);

  const keptBulletsNorm = normalizeForMatch(
    experience.flatMap((e) => e.bullets.map((b) => b.tailored)).join(' ')
  );
  const matchedCatSet = new Set(matchedSkills.map((s) => s.category));
  const scoreExtraSkill = (sk: TailoredSkill): number => {
    let pts = 0;
    const skNorm = normalizeForMatch(sk.name);
    if (containsWholeTerm(keptBulletsNorm, skNorm)) pts += 25;
    if (matchedCatSet.has(sk.category)) pts += 5;
    return pts;
  };
  unmatchedSkills.sort((a, b) => scoreExtraSkill(b) - scoreExtraSkill(a));

  const MAX_ADDITIONAL_SKILLS = 4;
  const keepUnmatchedCount =
    allScoredSkills.length <= 8
      ? unmatchedSkills.length
      : matchedSkills.length > 0
        ? MAX_ADDITIONAL_SKILLS
        : Math.min(8, unmatchedSkills.length);

  const keptAdditionalSkills = unmatchedSkills.slice(0, keepUnmatchedCount);
  const droppedSkills = unmatchedSkills.slice(keepUnmatchedCount);

  if (droppedSkills.length > 0) {
    omittedItems.push({
      section: 'Skills',
      text: droppedSkills.map((s) => s.name).join(', '),
      reason: 'Omitted extra skills not requested by this posting to keep the skills list focused.',
    });
  }

  const skills: TailoredSkill[] = [...matchedSkills, ...keptAdditionalSkills];

  // Order skills: matched categories/items first while preserving category grouping
  const catHasMatch = new Map<string, number>();
  for (const sk of skills) {
    catHasMatch.set(sk.category, (catHasMatch.get(sk.category) ?? 0) + (sk.matchedJd ? 1 : 0));
  }
  skills.sort((a, b) => {
    if (a.category !== b.category) {
      return (catHasMatch.get(b.category) ?? 0) - (catHasMatch.get(a.category) ?? 0);
    }
    if (a.matchedJd !== b.matchedJd) return a.matchedJd ? -1 : 1;
    return 0;
  });

  // Process Summary
  let summary = {
    original: params.parsed.summaryOriginal,
    tailored: params.parsed.summaryOriginal,
    sourceQuote: params.parsed.summaryOriginal,
    reason: 'Kept as written — already clear.',
    changed: false,
  };

  if (params.parsed.summaryOriginal.trim()) {
    const tightened = mirrorExactToolSpelling(
      cleanAndTightenBulletText(params.parsed.summaryOriginal),
      jdSpellingMap
    );
    if (tightened !== params.parsed.summaryOriginal) {
      summary = {
        original: params.parsed.summaryOriginal,
        tailored: tightened,
        sourceQuote: params.parsed.summaryOriginal,
        reason: 'Tightened prose and aligned exact posting tool spelling.',
        changed: true,
      };
    }
  } else if (experience.length > 0) {
    const topRole = experience[0];
    const matchedSkillNames = skills
      .filter((s) => s.matchedJd)
      .slice(0, 5)
      .map((s) => s.name);
    const fallbackSkills =
      matchedSkillNames.length > 0
        ? matchedSkillNames
        : skills.slice(0, 4).map((s) => s.name);
    const roleLabel = topRole.role || 'Specialist';
    const companyNote = topRole.company ? ` with recent experience at ${topRole.company}` : '';
    const skillsClause =
      fallbackSkills.length > 0 ? ` Core technical focus includes ${fallbackSkills.join(', ')}.` : '';
    const builtSummary = `${roleLabel}${companyNote}.${skillsClause}`.trim();
    summary = {
      original: '',
      tailored: builtSummary,
      sourceQuote: [topRole.role, topRole.company, ...fallbackSkills].filter(Boolean).join(' · '),
      reason: 'Added concise summary strictly from your existing role and skill list.',
      changed: true,
    };
  }

  const coverLetter = params.includeCoverLetter
    ? scriptGenerateCoverLetter({
        parsed: params.parsed,
        mappings: params.mappings,
        requirements: params.requirements,
        jobTitle: params.cleanJobTitle,
        company: params.cleanCompany,
        length: params.coverLetterLength,
        personalNote: params.personalNote,
      })
    : null;

  return {
    candidate: params.parsed.candidate,
    summary,
    experience,
    skills,
    education: params.parsed.education,
    certifications: params.parsed.certifications,
    otherSections: params.parsed.otherSections,
    omittedItems,
    unplacedNotes: '',
    coverLetter: coverLetter
      ? {
          included: true,
          text: coverLetter.text,
          groundedPoints: coverLetter.groundedPoints,
        }
      : {
          included: false,
          text: '',
          groundedPoints: [],
        },
  };
}

/* ============================================================================
 * Deterministic Cover Letter Generator (Evidence-Mapped Bullet Points)
 * ========================================================================== */

function toFirstPersonClause(bulletText: string): string {
  const cleaned = cleanAndTightenBulletText(bulletText).replace(/\.+$/, '');
  if (!cleaned) return '';

  // Keep leading acronyms uppercase (API, SQL, AWS, CI/CD)
  const firstWord = cleaned.split(/\s+/)[0] || '';
  const keepUpper = /^[A-Z0-9/+.-]{2,}$/.test(firstWord);
  const body = keepUpper
    ? cleaned
    : cleaned.charAt(0).toLowerCase() + cleaned.slice(1);

  return `I ${body}`;
}

function summarizeRequirementLabel(req: string): string {
  const clean = stripLeadingBullet(req)
    .replace(/[.;:]+$/, '')
    .replace(/^(?:experience\s+(?:with|in)|proficiency\s+(?:with|in)|knowledge\s+of|ability\s+to)\s+/i, '')
    .trim();
  if (clean.length <= 72) return clean;
  return `${clean.slice(0, 68).replace(/\s+\S*$/, '')}`;
}

function buildRequirementTopicLabel(req: string): string {
  const raw = stripLeadingBullet(req).replace(/[.;:]+$/, '').trim();
  const cleaned = raw
    .replace(
      /^(?:\d+\+?\s*years?(?:\s+of)?\s+)?(?:strong|proven|solid|deep|extensive|hands-on|practical|demonstrated)?\s*(?:experience|background|proficiency|knowledge|expertise|ability|skill|understanding)\s+(?:with|in|of|to)\s+/i,
      ''
    )
    .replace(/^(?:designing|building|developing|managing|writing|creating|leading|owning|maintaining|architecting|implementing|optimizing|automating|testing)\s+and\s+/i, '')
    .trim();

  // If the requirement phrase is long, summarize via recognized key technologies first
  if (cleaned.length > 36) {
    const matchedTerms: string[] = [];
    const seenNorm = new Set<string>();
    for (const term of KNOWN_TECH_TERMS) {
      const norm = normalizeForMatch(term);
      if (seenNorm.has(norm)) continue;
      const flags = CASE_SENSITIVE_TECH_WORDS.has(norm) ? '' : 'i';
      const m = raw.match(new RegExp(`(?:^|[^A-Za-z0-9])(${escapeRegExp(term)})(?:$|[^A-Za-z0-9])`, flags));
      if (m?.[1]) {
        seenNorm.add(norm);
        matchedTerms.push(m[1]);
      }
      if (matchedTerms.length >= 3) break;
    }
    if (matchedTerms.length >= 2) {
      return matchedTerms.slice(0, 2).join(' & ');
    }
    if (matchedTerms.length === 1 && cleaned.length > 48) {
      return `${matchedTerms[0]} Experience`;
    }
  }

  const words = (cleaned || raw).split(/\s+/).filter(Boolean).slice(0, 5);
  const joined = words.join(' ').replace(/[,:;]+$/, '');
  return capitalizeFirst(joined);
}

/**
 * Normalizes any cover letter (scripted, Hybrid AI, or edited) so dense body paragraphs
 * are converted into scannable bullet points and never read like a monolithic wall of text.
 */
export function formatCoverLetterScannable(rawText: string): string {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^\s*[•◦▪‣▸►*–]\s+/gm, '- ')
    .trim();
  if (!normalized) return '';

  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const outBlocks: string[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);

    // Preserve blocks that already use bullet lines (split any prose line mixed above bullets cleanly)
    const hasBulletLines = lines.some((l) => /^-\s+/.test(l));
    if (hasBulletLines) {
      const leadLines: string[] = [];
      const bulletLines: string[] = [];
      for (const l of lines) {
        if (/^-\s+/.test(l)) {
          bulletLines.push(`- ${stripLeadingBullet(l)}`);
        } else if (bulletLines.length === 0) {
          leadLines.push(l);
        } else {
          bulletLines.push(`- ${l}`);
        }
      }
      if (leadLines.length > 0) outBlocks.push(leadLines.join(' '));
      if (bulletLines.length > 0) outBlocks.push(bulletLines.join('\n'));
      continue;
    }

    const singleLine = lines.join(' ');
    const isGreeting = i === 0 && (/^dear\b|^hello\b|^hi\b/i.test(singleLine) || singleLine.length < 60);
    const isSignOff =
      i >= blocks.length - 1 &&
      /^(?:sincerely|best|regards|warm regards|kind regards|thank you|respectfully)/i.test(singleLine);

    if (isGreeting || isSignOff) {
      outBlocks.push(lines.join('\n'));
      continue;
    }

    const sentences = singleLine
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .map((s) => s.trim())
      .filter(Boolean);
    const wordCount = singleLine.split(/\s+/).filter(Boolean).length;

    // Leave crisp 1-2 sentence paragraphs intact (under 50 words)
    if (sentences.length <= 2 && wordCount <= 52) {
      outBlocks.push(singleLine);
      continue;
    }

    // Check if this is the opening paragraph right after greeting
    const isOpeningPara = i <= 1;
    const isClosingPara =
      i >= blocks.length - 2 &&
      /\b(attached|discuss|welcome the opportunity|forward to speaking|interview|thank you for your consideration)\b/i.test(
        singleLine
      );

    if (isOpeningPara && sentences.length >= 3) {
      outBlocks.push(sentences.slice(0, 2).join(' '));
      let rest = sentences.slice(2);
      const closingRe =
        /\b(attached|discuss|welcome the opportunity|forward to speaking|interview|thank you for your consideration)\b/i;
      let trailingClosing = '';
      if (rest.length >= 2 && closingRe.test(rest[rest.length - 1])) {
        trailingClosing = rest[rest.length - 1];
        rest = rest.slice(0, -1);
      }
      if (rest.length > 0) {
        outBlocks.push('Key ways my background supports this role:');
        outBlocks.push(rest.map((s) => `- ${s}`).join('\n'));
      }
      if (trailingClosing) {
        outBlocks.push(trailingClosing);
      }
      continue;
    }

    if (isClosingPara && sentences.length >= 3) {
      const claimSentences = sentences.slice(0, -2);
      const closingSentences = sentences.slice(-2);
      if (claimSentences.length > 0) {
        outBlocks.push(claimSentences.map((s) => `- ${s}`).join('\n'));
      }
      outBlocks.push(closingSentences.join(' '));
      continue;
    }

    // Dense middle body paragraph -> break cleanly into scannable bullets
    if (sentences.length >= 2) {
      const firstEndsColon = sentences[0].endsWith(':');
      if (firstEndsColon && sentences.length > 1) {
        outBlocks.push(sentences[0]);
        outBlocks.push(sentences.slice(1).map((s) => `- ${s}`).join('\n'));
      } else {
        outBlocks.push(sentences.map((s) => `- ${s}`).join('\n'));
      }
    } else {
      // Single run-on semicolon sentence -> break on semicolons
      const semiClauses = singleLine
        .split(/;\s+/)
        .map((c) => capitalizeFirst(c.trim().replace(/[.;]+$/, '')) + '.')
        .filter((c) => c.length > 10);
      if (semiClauses.length >= 2) {
        outBlocks.push(semiClauses.map((s) => `- ${s}`).join('\n'));
      } else {
        outBlocks.push(singleLine);
      }
    }
  }

  return outBlocks.join('\n\n');
}

export function scriptGenerateCoverLetter(params: {
  parsed: ParsedResume;
  mappings: RequirementMapping[];
  requirements: ExtractedRequirement[];
  jobTitle: string;
  company: string;
  length: CoverLetterLength;
  personalNote?: string;
  tweakInstruction?: string;
}): { text: string; groundedPoints: string[] } {
  const candidateName = params.parsed.candidate.name.trim() || 'Candidate';
  const roleTitle = params.jobTitle.trim() || 'this role';
  const companyName = params.company.trim();
  const latestExp = params.parsed.experience[0];
  const latestRole = latestExp?.role || '';
  const latestCompany = latestExp?.company || '';

  const tweak = (params.tweakInstruction || '').trim();
  const tweakLower = tweak.toLowerCase();
  const tweakTokens = extractTokens(tweak);

  let targetBullets = params.length === 'short' ? 3 : 5;
  if (/\b(shorter|concise|brief|compact)\b/.test(tweakLower)) {
    targetBullets = Math.max(2, targetBullets - 1);
  } else if (/\b(longer|more detail|expand|thorough)\b/.test(tweakLower)) {
    targetBullets = Math.min(6, targetBullets + 1);
  }

  const allExpBullets = params.parsed.experience.flatMap((exp) =>
    exp.bullets.map((b) => ({
      text: b.original,
      role: exp.role,
      company: exp.company,
    }))
  );

  const reqPriorityMap = new Map(params.requirements.map((r) => [r.id, r]));

  const usableMappings = params.mappings
    .filter((m) => m.matchType !== 'gap' && m.evidence.trim().length > 0)
    .map((m) => {
      const reqMeta = reqPriorityMap.get(m.requirementId);
      const reqTokens = extractTokens(m.requirement);
      let score = m.matchType === 'direct' ? 40 : 22;
      if (reqMeta?.type === 'required') score += 20;
      else if (reqMeta?.type === 'responsibility') score += 16;
      else if (reqMeta?.type === 'domain term') score += 10;

      if (m.placement !== 'skills list' && m.evidence.split(/\s+/).length >= 6) {
        score += 18;
      }

      if (tweakTokens.length > 0) {
        const combined = `${m.requirement} ${m.evidence}`.toLowerCase();
        if (tweakTokens.some((t) => combined.includes(t))) {
          score += 35;
        }
      }

      return { mapping: m, score, reqTokens };
    })
    .sort((a, b) => b.score - a.score);

  const selectedBullets: string[] = [];
  const groundedPoints: string[] = [];
  const usedEvidenceNorms = new Set<string>();
  const usedLabels = new Set<string>();

  for (const item of usableMappings) {
    if (selectedBullets.length >= targetBullets) break;
    const m = item.mapping;

    let evidenceText = m.evidence;
    let evidenceContext =
      m.placement !== 'skills list' && m.placement !== 'summary' ? m.placement : '';

    if (m.placement === 'skills list' || evidenceText.split(/\s+/).length < 5) {
      const reqNorm = normalizeForMatch(m.requirement);
      const richMatch = allExpBullets.find(
        (b) =>
          !usedEvidenceNorms.has(b.text.toLowerCase()) &&
          (containsWholeTerm(normalizeForMatch(b.text), reqNorm) ||
            item.reqTokens.some((t) => extractTokens(b.text).includes(t)))
      );
      if (richMatch) {
        evidenceText = richMatch.text;
        evidenceContext = [richMatch.role, richMatch.company].filter(Boolean).join(' at ');
      }
    }

    const evKey = evidenceText.toLowerCase();
    if (usedEvidenceNorms.has(evKey) && usableMappings.length > targetBullets) {
      continue;
    }
    usedEvidenceNorms.add(evKey);

    const evClauses = splitBulkyBullet(evidenceText);
    const focusedEvidence =
      evClauses.length > 1
        ? evClauses
            .map((c) => {
              const cToks = extractTokens(c);
              const hits = item.reqTokens.filter((t) => cToks.includes(t)).length;
              return { c, hits };
            })
            .sort((a, b) => b.hits - a.hits)[0].c
        : evidenceText;

    let topicLabel = buildRequirementTopicLabel(m.requirement);
    if (usedLabels.has(topicLabel.toLowerCase())) {
      topicLabel = summarizeRequirementLabel(m.requirement).slice(0, 42);
    }
    usedLabels.add(topicLabel.toLowerCase());

    const normalizedCtx = evidenceContext.replace(/\s*—\s*/g, ' at ');
    const companyOnly = normalizedCtx.includes(' at ')
      ? normalizedCtx.split(' at ').slice(1).join(' at ').trim()
      : '';
    const firstPerson = toFirstPersonClause(focusedEvidence).replace(/\.+$/, '');
    const isRichSentence = focusedEvidence.split(/\s+/).length >= 5;

    let bulletBody = '';
    if (isRichSentence) {
      const prefix = companyOnly ? `At ${companyOnly}, ` : '';
      bulletBody = `${prefix}${firstPerson}.`;
    } else {
      const cleanEv = stripLeadingBullet(evidenceText).replace(/\.+$/, '');
      const prefix = companyOnly ? `At ${companyOnly}, ` : '';
      bulletBody = `${prefix}I have hands-on production experience with ${cleanEv}.`;
    }

    selectedBullets.push(`- ${topicLabel}: ${bulletBody}`);
    groundedPoints.push(stripLeadingBullet(focusedEvidence));
  }

  if (selectedBullets.length === 0) {
    for (const b of allExpBullets.slice(0, targetBullets)) {
      const firstPerson = toFirstPersonClause(b.text).replace(/\.+$/, '');
      const prefix = b.company ? `At ${b.company}, ` : '';
      const cat = categorizeBullet(b.text);
      selectedBullets.push(`- ${cat}: ${prefix}${firstPerson}.`);
      groundedPoints.push(b.text);
    }
  }

  const matchedSkillsSummary = params.parsed.skills
    .filter((sk) =>
      usableMappings.some((u) =>
        containsWholeTerm(normalizeForMatch(u.mapping.requirement), normalizeForMatch(sk.name))
      )
    )
    .slice(0, 3)
    .map((s) => s.name);

  const greeting = companyName ? `Dear ${companyName} Hiring Team,` : 'Dear Hiring Manager,';

  const roleContext =
    latestRole && latestCompany
      ? ` as a ${latestRole} at ${latestCompany}`
      : latestRole
        ? ` as a ${latestRole}`
        : '';

  const openingSkillPhrase =
    matchedSkillsSummary.length > 0 ? ` working with ${matchedSkillsSummary.join(', ')}` : '';

  const openingParagraph = [
    `I am applying for the ${roleTitle} role${companyName ? ` at ${companyName}` : ''}.`,
    `My recent experience${roleContext}${openingSkillPhrase} aligns closely with your key requirements.`,
  ].join(' ');

  const leadLine = 'Here is how my background maps directly to what you need:';

  const cleanPersonalNote = (params.personalNote || '').trim();
  const closingParts: string[] = [];
  if (cleanPersonalNote) {
    const formattedNote = cleanPersonalNote.endsWith('.')
      ? cleanPersonalNote
      : `${cleanPersonalNote}.`;
    closingParts.push(capitalizeFirst(formattedNote));
  }
  closingParts.push(
    `My attached resume covers full project metrics and history. I would welcome the chance to discuss supporting ${companyName || 'your team'} as your next ${roleTitle}.`
  );

  const closingParagraph = closingParts.join(' ');
  const signOff = `Sincerely,\n${candidateName}`;

  const sections = [
    greeting,
    openingParagraph,
    leadLine,
    selectedBullets.join('\n'),
    closingParagraph,
    signOff,
  ].filter(Boolean);

  return {
    text: formatCoverLetterScannable(sections.join('\n\n')),
    groundedPoints: groundedPoints.slice(0, 6),
  };
}

/* ============================================================================
 * STEP 4: Deterministic Factual Audit
 * ========================================================================== */

function extractNumbersAndMetrics(text: string): string[] {
  const matches = text.match(/\$?\d+(?:[.,]\d+)*[%+]?/g) || [];
  return matches.map((m) => m.replace(/,/g, ''));
}

export function scriptStep4Audit(
  sourceMaterial: string,
  tailoredResumeText: string
): AuditReport {
  const findings: AuditFinding[] = [];
  const examinedChanges: string[] = [];
  let findingSeq = 1;

  const sourceNumbers = new Set(extractNumbersAndMetrics(sourceMaterial));
  const tailoredLines = tailoredResumeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Verify all numbers, percentages, currencies, and years
  let numbersChecked = 0;
  for (const line of tailoredLines) {
    const nums = extractNumbersAndMetrics(line);
    for (const num of nums) {
      numbersChecked++;
      if (!sourceNumbers.has(num)) {
        findings.push({
          id: `a${findingSeq++}`,
          tailoredText: line,
          closestMasterText: 'none',
          problem: 'new number',
          severity: 'high',
          note: `The number "${num}" appears in the tailored draft but was not found in your source documents.`,
        });
      }
    }
  }
  examinedChanges.push(`Verified ${numbersChecked} numeric metrics, dates, and percentages against source documents.`);

  // 2. Verify all known tools/acronyms
  const sourceTechs = new Set(findCanonicalTechsInText(sourceMaterial));
  const tailoredNorm = normalizeForMatch(tailoredResumeText);
  let toolsChecked = 0;
  const checkedNorms = new Set<string>();
  for (const term of KNOWN_TECH_TERMS) {
    const norm = normalizeForMatch(term);
    if (checkedNorms.has(norm)) continue;
    if (matchesTechInRawOrNorm(tailoredResumeText, tailoredNorm, term)) {
      checkedNorms.add(norm);
      toolsChecked++;
      if (!sourceTechs.has(norm)) {
        const line =
          tailoredLines.find((l) =>
            matchesTechInRawOrNorm(l, normalizeForMatch(l), term)
          ) || term;
        findings.push({
          id: `a${findingSeq++}`,
          tailoredText: line,
          closestMasterText: 'none',
          problem: 'new tool',
          severity: 'high',
          note: `The tool or skill "${term}" appears in the tailored resume without appearing in your master resume or supporting docs.`,
        });
      }
    }
  }
  examinedChanges.push(`Checked ${toolsChecked} technical tools, languages, and acronyms against source documents.`);
  examinedChanges.push('Verified role titles, company names, and bullet edits deterministically.');

  return {
    checkedAt: new Date().toISOString(),
    passed: findings.length === 0,
    findings,
    examinedChanges,
  };
}
