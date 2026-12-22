import type { ResumeSectionOrder, TailoredBullet, TailoredDraft } from '../types';

export function stripLeadingBullet(text: string): string {
  return text.replace(/^\s*(?:[•◦▪‣▸►*–—-]|\d+[.)])\s+/, '').trim();
}

export interface CategorizedBulletGroup {
  category: string;
  bullets: TailoredBullet[];
}

export function groupBulletsByCategory(bullets: TailoredBullet[]): CategorizedBulletGroup[] {
  if (!bullets || bullets.length === 0) return [];

  const hasCategories = bullets.some((b) => b.category && b.category.trim().length > 0);
  if (!hasCategories) {
    return [{ category: '', bullets }];
  }

  const groups: CategorizedBulletGroup[] = [];
  const map = new Map<string, TailoredBullet[]>();
  const order: string[] = [];

  for (const b of bullets) {
    const rawCat = (b.category || '').trim();
    const cat = rawCat || 'Key Contributions';
    if (!map.has(cat)) {
      map.set(cat, []);
      order.push(cat);
    }
    map.get(cat)!.push(b);
  }

  for (const cat of order) {
    groups.push({ category: cat, bullets: map.get(cat)! });
  }

  return groups;
}

export function getActiveSummary(draft: TailoredDraft): string {
  return draft.summary.useOriginal ? draft.summary.original : draft.summary.tailored;
}

export function getActiveBulletText(bullet: {
  original: string;
  tailored: string;
  useOriginal?: boolean;
}): string {
  const raw = bullet.useOriginal ? bullet.original : bullet.tailored;
  return stripLeadingBullet(raw);
}

export function getSectionOrder(draft: TailoredDraft): ResumeSectionOrder {
  return draft.sectionOrder === 'summary-first' ? 'summary-first' : 'skills-first';
}

function isCertificationHeading(heading: string): boolean {
  return /certif|licens/i.test(heading.trim());
}

/** Combine education lines, explicit certifications array, and any certification-named otherSections without duplication. */
export function getCombinedEducationAndCertifications(draft: TailoredDraft): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw: string) => {
    const cleaned = stripLeadingBullet(raw);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      lines.push(cleaned);
    }
  };

  for (const ed of draft.education ?? []) {
    pushUnique(ed.line);
  }
  for (const cert of draft.certifications ?? []) {
    pushUnique(cert);
  }
  for (const sec of draft.otherSections ?? []) {
    if (isCertificationHeading(sec.heading)) {
      for (const item of sec.items) {
        pushUnique(item);
      }
    }
  }

  return lines;
}

/** Return otherSections excluding certifications (since they are merged under Education & Certifications). */
export function getNonCertificationSections(
  draft: TailoredDraft
): Array<{ heading: string; items: string[] }> {
  return (draft.otherSections ?? []).filter(
    (sec) => sec.items.length > 0 && !isCertificationHeading(sec.heading)
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ALLOWED_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'P',
  'DIV',
  'BR',
  'UL',
  'OL',
  'LI',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'HR',
]);

function sanitizeNode(node: Node, outDoc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return outDoc.createTextNode(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toUpperCase();

  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const frag = outDoc.createDocumentFragment();
    for (const child of Array.from(el.childNodes)) {
      const cleanChild = sanitizeNode(child, outDoc);
      if (cleanChild) frag.appendChild(cleanChild);
    }
    return frag;
  }

  const cleanEl = outDoc.createElement(tag.toLowerCase());
  for (const child of Array.from(el.childNodes)) {
    const cleanChild = sanitizeNode(child, outDoc);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  }
  return cleanEl;
}

export function sanitizeRichHtml(rawHtml: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return '';
  }
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, 'text/html');
  const outDoc = document.implementation.createHTMLDocument('');
  const wrapper = outDoc.createElement('div');

  for (const child of Array.from(parsed.body.childNodes)) {
    const clean = sanitizeNode(child, outDoc);
    if (clean) wrapper.appendChild(clean);
  }

  return wrapper.innerHTML;
}

export function richHtmlToPlainText(rawHtml: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const lines: string[] = [];

  const pushText = (text: string) => {
    const cleaned = text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
    if (cleaned) lines.push(cleaned);
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushText(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as Element;
    const tag = el.tagName.toUpperCase();

    if (tag === 'HR') {
      lines.push('');
      return;
    }

    if (tag === 'UL' || tag === 'OL') {
      let index = 1;
      for (const child of Array.from(el.children)) {
        if (child.tagName.toUpperCase() === 'LI') {
          const text = (child.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
          const cleaned = stripLeadingBullet(text);
          if (cleaned) {
            lines.push(tag === 'OL' ? `${index}. ${cleaned}` : `- ${cleaned}`);
            index++;
          }
        }
      }
      lines.push('');
      return;
    }

    if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
      const text = (el.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      if (text) {
        if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
        lines.push(tag === 'H2' ? text.toUpperCase() : text);
      }
      return;
    }

    if (tag === 'P' || tag === 'DIV') {
      const hasBlockChild = Array.from(el.children).some((c) =>
        ['H1', 'H2', 'H3', 'H4', 'P', 'DIV', 'UL', 'OL', 'HR'].includes(c.tagName.toUpperCase())
      );
      if (hasBlockChild) {
        for (const child of Array.from(el.childNodes)) {
          walk(child);
        }
      } else {
        const text = (el.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
        if (text) lines.push(text);
      }
      return;
    }

    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }
  };

  for (const child of Array.from(doc.body.childNodes)) {
    walk(child);
  }

  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatResumeAsRichHtml(draft: TailoredDraft): string {
  const parts: string[] = [];

  if (draft.candidate.name.trim()) {
    parts.push(`<h1>${escapeHtml(draft.candidate.name.trim())}</h1>`);
  }
  if (draft.candidate.contactLine.trim()) {
    parts.push(`<p>${escapeHtml(draft.candidate.contactLine.trim())}</p>`);
  }

  const pushSkillsHtml = () => {
    if (draft.skills.length === 0) return;
    parts.push(`<h2>Skills</h2>`);
    const grouped = new Map<string, string[]>();
    for (const skill of draft.skills) {
      const cat = skill.category.trim() || 'Skills';
      const list = grouped.get(cat) ?? [];
      list.push(skill.name);
      grouped.set(cat, list);
    }
    if (grouped.size === 1) {
      const [, items] = Array.from(grouped.entries())[0];
      parts.push(`<p>${items.map((n) => escapeHtml(n)).join(', ')}</p>`);
    } else {
      for (const [cat, items] of grouped.entries()) {
        parts.push(
          `<p><strong>${escapeHtml(cat)}:</strong> ${items.map((n) => escapeHtml(n)).join(', ')}</p>`
        );
      }
    }
  };

  const pushSummaryHtml = () => {
    const summaryText = getActiveSummary(draft).trim();
    if (!summaryText) return;
    parts.push(`<h2>Professional Summary</h2>`);
    parts.push(`<p>${escapeHtml(summaryText)}</p>`);
  };

  if (getSectionOrder(draft) === 'skills-first') {
    pushSkillsHtml();
    pushSummaryHtml();
  } else {
    pushSummaryHtml();
    pushSkillsHtml();
  }

  if (draft.experience.length > 0) {
    parts.push(`<h2>Professional Experience</h2>`);
    for (const exp of draft.experience) {
      const header = [exp.role, exp.company].filter(Boolean).join(' — ');
      const meta = [exp.location, exp.dates].filter(Boolean).join(' · ');
      if (header) parts.push(`<h3>${escapeHtml(header)}</h3>`);
      if (meta) parts.push(`<p><em>${escapeHtml(meta)}</em></p>`);

      const groups = groupBulletsByCategory(exp.bullets);
      for (const grp of groups) {
        if (grp.category && groups.length > 1) {
          parts.push(`<h4>${escapeHtml(grp.category)}</h4>`);
        }
        const bulletHtml = grp.bullets
          .map((b) => getActiveBulletText(b).trim())
          .filter(Boolean)
          .map((text) => `<li>${escapeHtml(text)}</li>`)
          .join('');
        if (bulletHtml) {
          parts.push(`<ul>${bulletHtml}</ul>`);
        }
      }
    }
  }

  const edAndCerts = getCombinedEducationAndCertifications(draft);
  if (edAndCerts.length > 0) {
    parts.push(`<h2>Education &amp; Certifications</h2>`);
    for (const line of edAndCerts) {
      parts.push(`<p>${escapeHtml(line)}</p>`);
    }
  }

  for (const section of getNonCertificationSections(draft)) {
    parts.push(`<h2>${escapeHtml(section.heading)}</h2>`);
    const itemsHtml = section.items
      .map((item) => stripLeadingBullet(item))
      .filter(Boolean)
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join('');
    if (itemsHtml) parts.push(`<ul>${itemsHtml}</ul>`);
  }

  return parts.join('');
}

export function formatResumeAsText(draft: TailoredDraft): string {
  if (draft.customRichText?.trim()) {
    return draft.customRichText.trim();
  }
  if (draft.customRichHtml?.trim()) {
    return richHtmlToPlainText(draft.customRichHtml);
  }

  const lines: string[] = [];

  if (draft.candidate.name.trim()) {
    lines.push(draft.candidate.name.trim());
  }
  if (draft.candidate.contactLine.trim()) {
    lines.push(draft.candidate.contactLine.trim());
  }

  const pushSkills = () => {
    if (draft.skills.length === 0) return;
    lines.push('', 'SKILLS');
    const grouped = new Map<string, string[]>();
    for (const skill of draft.skills) {
      const cat = skill.category.trim() || 'Skills';
      const list = grouped.get(cat) ?? [];
      list.push(skill.name);
      grouped.set(cat, list);
    }
    if (grouped.size === 1) {
      const [, items] = Array.from(grouped.entries())[0];
      lines.push(items.join(', '));
    } else {
      for (const [cat, items] of grouped.entries()) {
        lines.push(`${cat}: ${items.join(', ')}`);
      }
    }
  };

  const pushSummary = () => {
    const summaryText = getActiveSummary(draft).trim();
    if (!summaryText) return;
    lines.push('', 'PROFESSIONAL SUMMARY', summaryText);
  };

  if (getSectionOrder(draft) === 'skills-first') {
    pushSkills();
    pushSummary();
  } else {
    pushSummary();
    pushSkills();
  }

  if (draft.experience.length > 0) {
    lines.push('', 'PROFESSIONAL EXPERIENCE');
    for (const exp of draft.experience) {
      const header = [exp.role, exp.company].filter(Boolean).join(' — ');
      const meta = [exp.location, exp.dates].filter(Boolean).join(' | ');
      lines.push('');
      if (header) lines.push(header);
      if (meta) lines.push(meta);
      const groups = groupBulletsByCategory(exp.bullets);
      for (const grp of groups) {
        if (grp.category && groups.length > 1) {
          lines.push('', `[${grp.category}]`);
        }
        for (const b of grp.bullets) {
          const text = getActiveBulletText(b).trim();
          if (text) lines.push(`- ${text}`);
        }
      }
    }
  }

  const edAndCerts = getCombinedEducationAndCertifications(draft);
  if (edAndCerts.length > 0) {
    lines.push('', 'EDUCATION & CERTIFICATIONS');
    for (const line of edAndCerts) {
      lines.push(line);
    }
  }

  for (const section of getNonCertificationSections(draft)) {
    lines.push('', section.heading.toUpperCase());
    for (const item of section.items) {
      const cleaned = stripLeadingBullet(item);
      if (cleaned) lines.push(`- ${cleaned}`);
    }
  }

  return lines.join('\n').trim();
}

export function formatResumeAsMarkdown(draft: TailoredDraft): string {
  if (draft.customRichHtml?.trim()) {
    return richHtmlToPlainText(draft.customRichHtml);
  }

  const lines: string[] = [];

  if (draft.candidate.name.trim()) {
    lines.push(`# ${draft.candidate.name.trim()}`);
  }
  if (draft.candidate.contactLine.trim()) {
    lines.push(draft.candidate.contactLine.trim());
  }

  const pushSkills = () => {
    if (draft.skills.length === 0) return;
    lines.push('', '## Skills');
    const grouped = new Map<string, string[]>();
    for (const skill of draft.skills) {
      const cat = skill.category.trim() || 'Skills';
      const list = grouped.get(cat) ?? [];
      list.push(skill.name);
      grouped.set(cat, list);
    }
    if (grouped.size === 1) {
      const [, items] = Array.from(grouped.entries())[0];
      lines.push(items.join(', '));
    } else {
      for (const [cat, items] of grouped.entries()) {
        lines.push(`- **${cat}:** ${items.join(', ')}`);
      }
    }
  };

  const pushSummary = () => {
    const summaryText = getActiveSummary(draft).trim();
    if (!summaryText) return;
    lines.push('', '## Professional Summary', summaryText);
  };

  if (getSectionOrder(draft) === 'skills-first') {
    pushSkills();
    pushSummary();
  } else {
    pushSummary();
    pushSkills();
  }

  if (draft.experience.length > 0) {
    lines.push('', '## Professional Experience');
    for (const exp of draft.experience) {
      const header = [exp.role, exp.company].filter(Boolean).join(' — ');
      const meta = [exp.location, exp.dates].filter(Boolean).join(' · ');
      lines.push('', `### ${header}`);
      if (meta) lines.push(`*${meta}*`);
      const groups = groupBulletsByCategory(exp.bullets);
      for (const grp of groups) {
        if (grp.category && groups.length > 1) {
          lines.push('', `#### ${grp.category}`);
        }
        lines.push('');
        for (const b of grp.bullets) {
          const text = getActiveBulletText(b).trim();
          if (text) lines.push(`- ${text}`);
        }
      }
    }
  }

  const edAndCerts = getCombinedEducationAndCertifications(draft);
  if (edAndCerts.length > 0) {
    lines.push('', '## Education & Certifications');
    for (const line of edAndCerts) {
      lines.push(`- ${line}`);
    }
  }

  for (const section of getNonCertificationSections(draft)) {
    lines.push('', `## ${section.heading}`);
    for (const item of section.items) {
      const cleaned = stripLeadingBullet(item);
      if (cleaned) lines.push(`- ${cleaned}`);
    }
  }

  return lines.join('\n').trim();
}

export function slugifyFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'document'
  );
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function plainTextToRichHtml(text: string): string {
  const raw = text.replace(/\r\n/g, '\n').trim();
  if (!raw) return '<p></p>';
  const lines = raw.split('\n');
  const html: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    if (/^[•◦▪‣▸►*–—-]\s+/.test(trimmed)) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${escapeHtml(stripLeadingBullet(trimmed))}</li>`);
      continue;
    }
    closeList();
    if (
      trimmed.length <= 60 &&
      trimmed === trimmed.toUpperCase() &&
      /[A-Z]{2}/.test(trimmed)
    ) {
      html.push(`<h2>${escapeHtml(trimmed)}</h2>`);
    } else if (/^#{1,2}\s+/.test(trimmed)) {
      html.push(`<h2>${escapeHtml(trimmed.replace(/^#{1,2}\s+/, ''))}</h2>`);
    } else if (/^###\s+/.test(trimmed)) {
      html.push(`<h3>${escapeHtml(trimmed.replace(/^###\s+/, ''))}</h3>`);
    } else {
      html.push(`<p>${escapeHtml(trimmed)}</p>`);
    }
  }

  closeList();
  return html.join('') || '<p></p>';
}

