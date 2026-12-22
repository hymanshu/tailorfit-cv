import { jsPDF } from 'jspdf';
import type { TailoredDraft } from '../types';
import {
  getActiveBulletText,
  getActiveSummary,
  getCombinedEducationAndCertifications,
  getNonCertificationSections,
  getSectionOrder,
  groupBulletsByCategory,
  slugifyFilename,
  stripLeadingBullet,
} from './export';
import { formatCoverLetterScannable } from '../shared/localEngine';

const PAGE_WIDTH = 612; // US Letter width in pt
const PAGE_HEIGHT = 792; // US Letter height in pt
const MARGIN_X = 48;
const MARGIN_TOP = 46;
const MARGIN_BOTTOM = 46;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const COLOR_INK: [number, number, number] = [24, 24, 27];
const COLOR_MUTED: [number, number, number] = [82, 82, 91];
const COLOR_SOFT: [number, number, number] = [113, 113, 122];
const COLOR_LINE: [number, number, number] = [212, 212, 208];

interface PdfCursor {
  doc: jsPDF;
  y: number;
}

function ensureSpace(cursor: PdfCursor, neededHeight: number): void {
  if (cursor.y + neededHeight > PAGE_HEIGHT - MARGIN_BOTTOM) {
    cursor.doc.addPage();
    cursor.y = MARGIN_TOP;
  }
}

function drawSectionHeading(cursor: PdfCursor, title: string): void {
  // Keep heading together with at least ~36pt of body below
  ensureSpace(cursor, 52);
  cursor.y += 12;
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.5);
  cursor.doc.setTextColor(...COLOR_SOFT);
  cursor.doc.text(title.toUpperCase(), MARGIN_X, cursor.y, { charSpace: 0.7 });
  cursor.y += 4;
  cursor.doc.setDrawColor(...COLOR_LINE);
  cursor.doc.setLineWidth(0.6);
  cursor.doc.line(MARGIN_X, cursor.y, PAGE_WIDTH - MARGIN_X, cursor.y);
  cursor.y += 13;
}

function drawWrappedText(
  cursor: PdfCursor,
  text: string,
  options: {
    font?: 'helvetica' | 'times';
    style?: 'normal' | 'bold' | 'italic' | 'bolditalic';
    size?: number;
    lineHeight?: number;
    color?: [number, number, number];
    indent?: number;
    spaceAfter?: number;
  } = {}
): void {
  const {
    font = 'helvetica',
    style = 'normal',
    size = 9.75,
    lineHeight = 13.8,
    color = COLOR_INK,
    indent = 0,
    spaceAfter = 0,
  } = options;

  const cleaned = text.replace(/\u00a0/g, ' ').trim();
  if (!cleaned) return;

  cursor.doc.setFont(font, style);
  cursor.doc.setFontSize(size);
  cursor.doc.setTextColor(...color);

  const lines: string[] = cursor.doc.splitTextToSize(cleaned, CONTENT_WIDTH - indent);
  for (const line of lines) {
    ensureSpace(cursor, lineHeight);
    cursor.doc.text(line, MARGIN_X + indent, cursor.y);
    cursor.y += lineHeight;
  }
  cursor.y += spaceAfter;
}

function drawBullet(cursor: PdfCursor, text: string, orderedPrefix?: string): void {
  const cleaned = stripLeadingBullet(text).replace(/\u00a0/g, ' ').trim();
  if (!cleaned) return;

  const size = 9.5;
  const lineHeight = 13.4;
  const bulletIndent = orderedPrefix ? 16 : 12;

  cursor.doc.setFont('helvetica', 'normal');
  cursor.doc.setFontSize(size);
  const lines: string[] = cursor.doc.splitTextToSize(cleaned, CONTENT_WIDTH - bulletIndent);

  ensureSpace(cursor, lineHeight * Math.min(2, lines.length));

  cursor.doc.setTextColor(...COLOR_SOFT);
  if (orderedPrefix) {
    cursor.doc.text(orderedPrefix, MARGIN_X, cursor.y);
  } else {
    cursor.doc.setFillColor(...COLOR_MUTED);
    cursor.doc.circle(MARGIN_X + 3.2, cursor.y - 2.9, 1.35, 'F');
  }

  cursor.doc.setTextColor(...COLOR_INK);
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) ensureSpace(cursor, lineHeight);
    cursor.doc.text(lines[i], MARGIN_X + bulletIndent, cursor.y);
    cursor.y += lineHeight;
  }
  cursor.y += 2.5;
}

function drawCoverLetterBullet(cursor: PdfCursor, text: string): void {
  const cleaned = stripLeadingBullet(text)
    .replace(/\u00a0/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
  if (!cleaned) return;

  const size = 10;
  const lineHeight = 14.5;
  const bulletIndent = 14;

  cursor.doc.setFont('helvetica', 'normal');
  cursor.doc.setFontSize(size);
  const lines: string[] = cursor.doc.splitTextToSize(cleaned, CONTENT_WIDTH - bulletIndent);
  ensureSpace(cursor, lineHeight * Math.min(2, lines.length));

  cursor.doc.setFillColor(...COLOR_MUTED);
  cursor.doc.circle(MARGIN_X + 3.5, cursor.y - 3.1, 1.4, 'F');

  const topicMatch = cleaned.match(/^([^:]{2,48}):\s+(.+)$/);
  const boldPrefix = topicMatch ? `${topicMatch[1]}: ` : '';

  for (let i = 0; i < lines.length; i++) {
    if (i > 0) ensureSpace(cursor, lineHeight);
    const line = lines[i];
    if (i === 0 && boldPrefix && line.startsWith(boldPrefix)) {
      cursor.doc.setFont('helvetica', 'bold');
      cursor.doc.setTextColor(...COLOR_INK);
      cursor.doc.text(boldPrefix, MARGIN_X + bulletIndent, cursor.y);
      const prefixW = cursor.doc.getTextWidth(boldPrefix);
      cursor.doc.setFont('helvetica', 'normal');
      cursor.doc.text(line.slice(boldPrefix.length), MARGIN_X + bulletIndent + prefixW, cursor.y);
    } else {
      cursor.doc.setFont('helvetica', 'normal');
      cursor.doc.setTextColor(...COLOR_INK);
      cursor.doc.text(line, MARGIN_X + bulletIndent, cursor.y);
    }
    cursor.y += lineHeight;
  }
  cursor.y += 4;
}

function renderSkillsSection(cursor: PdfCursor, draft: TailoredDraft): void {
  if (draft.skills.length === 0) return;
  drawSectionHeading(cursor, 'Skills');

  const grouped = new Map<string, string[]>();
  for (const skill of draft.skills) {
    const cat = skill.category.trim() || 'Skills';
    const list = grouped.get(cat) ?? [];
    list.push(skill.name);
    grouped.set(cat, list);
  }

  if (grouped.size === 1) {
    const [, items] = Array.from(grouped.entries())[0];
    drawWrappedText(cursor, items.join(', '), {
      size: 9.5,
      lineHeight: 13.6,
      spaceAfter: 4,
    });
  } else {
    for (const [cat, items] of grouped.entries()) {
      const label = `${cat}: `;
      const fullText = `${label}${items.join(', ')}`;
      cursor.doc.setFont('helvetica', 'normal');
      cursor.doc.setFontSize(9.5);
      const lines: string[] = cursor.doc.splitTextToSize(fullText, CONTENT_WIDTH);
      for (let i = 0; i < lines.length; i++) {
        ensureSpace(cursor, 13.5);
        if (i === 0 && lines[0].startsWith(label)) {
          cursor.doc.setFont('helvetica', 'bold');
          cursor.doc.setTextColor(...COLOR_INK);
          cursor.doc.text(label, MARGIN_X, cursor.y);
          const labelWidth = cursor.doc.getTextWidth(label);
          cursor.doc.setFont('helvetica', 'normal');
          cursor.doc.text(lines[0].slice(label.length), MARGIN_X + labelWidth, cursor.y);
        } else {
          cursor.doc.setFont('helvetica', 'normal');
          cursor.doc.setTextColor(...COLOR_INK);
          cursor.doc.text(lines[i], MARGIN_X, cursor.y);
        }
        cursor.y += 13.5;
      }
      cursor.y += 2;
    }
  }
}

function renderSummarySection(cursor: PdfCursor, draft: TailoredDraft): void {
  const summary = getActiveSummary(draft).trim();
  if (!summary) return;
  drawSectionHeading(cursor, 'Professional Summary');
  drawWrappedText(cursor, summary, {
    size: 9.75,
    lineHeight: 14,
    spaceAfter: 4,
  });
}

function renderRichHtmlToPdf(cursor: PdfCursor, html: string): void {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, 'text/html');
  let sawFirstH1 = false;

  const walk = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();

    if (tag === 'H1') {
      const text = (el.textContent ?? '').trim();
      if (!text) return;
      if (sawFirstH1) cursor.y += 8;
      sawFirstH1 = true;
      drawWrappedText(cursor, text, {
        font: 'times',
        style: 'bold',
        size: 20,
        lineHeight: 24,
        color: COLOR_INK,
        spaceAfter: 2,
      });
      return;
    }

    if (tag === 'H2') {
      const text = (el.textContent ?? '').trim();
      if (text) drawSectionHeading(cursor, text);
      return;
    }

    if (tag === 'H3') {
      const text = (el.textContent ?? '').trim();
      if (!text) return;
      ensureSpace(cursor, 28);
      cursor.y += 5;
      drawWrappedText(cursor, text, {
        font: 'helvetica',
        style: 'bold',
        size: 10,
        lineHeight: 13.8,
        color: COLOR_INK,
        spaceAfter: 1,
      });
      return;
    }

    if (tag === 'H4') {
      const text = (el.textContent ?? '').trim();
      if (!text) return;
      drawWrappedText(cursor, text, {
        font: 'helvetica',
        style: 'bold',
        size: 9.5,
        lineHeight: 13.5,
        color: COLOR_MUTED,
        spaceAfter: 1,
      });
      return;
    }

    if (tag === 'UL' || tag === 'OL') {
      let i = 1;
      for (const child of Array.from(el.children)) {
        if (child.tagName.toUpperCase() === 'LI') {
          const text = (child.textContent ?? '').trim();
          if (text) {
            drawBullet(cursor, text, tag === 'OL' ? `${i}.` : undefined);
            i++;
          }
        }
      }
      cursor.y += 3;
      return;
    }

    if (tag === 'HR') {
      ensureSpace(cursor, 14);
      cursor.y += 5;
      cursor.doc.setDrawColor(...COLOR_LINE);
      cursor.doc.setLineWidth(0.6);
      cursor.doc.line(MARGIN_X, cursor.y, PAGE_WIDTH - MARGIN_X, cursor.y);
      cursor.y += 10;
      return;
    }

    if (tag === 'P' || tag === 'DIV') {
      const hasBlockChild = Array.from(el.children).some((c) =>
        ['H1', 'H2', 'H3', 'H4', 'P', 'DIV', 'UL', 'OL', 'HR'].includes(c.tagName.toUpperCase())
      );
      if (hasBlockChild) {
        for (const child of Array.from(el.childNodes)) walk(child);
      } else {
        const text = (el.textContent ?? '').trim();
        if (!text) return;
        const onlyEm =
          el.children.length === 1 &&
          ['EM', 'I'].includes(el.children[0].tagName.toUpperCase()) &&
          el.textContent?.trim() === el.children[0].textContent?.trim();
        const isBoldStart =
          el.children.length > 0 &&
          ['STRONG', 'B'].includes(el.children[0].tagName.toUpperCase());

        if (isBoldStart && el.children[0].textContent) {
          const lead = el.children[0].textContent.trim();
          const rest = text.slice(lead.length);
          const lines: string[] = cursor.doc.splitTextToSize(text, CONTENT_WIDTH);
          cursor.doc.setFontSize(9.5);
          if (lines.length === 1) {
            ensureSpace(cursor, 13.5);
            cursor.doc.setFont('helvetica', 'bold');
            cursor.doc.setTextColor(...COLOR_INK);
            cursor.doc.text(lead, MARGIN_X, cursor.y);
            const lw = cursor.doc.getTextWidth(lead);
            cursor.doc.setFont('helvetica', 'normal');
            cursor.doc.text(rest, MARGIN_X + lw, cursor.y);
            cursor.y += 13.5 + 2.5;
            return;
          }
        }

        drawWrappedText(cursor, text, {
          font: 'helvetica',
          style: onlyEm ? 'italic' : 'normal',
          size: onlyEm ? 8.75 : 9.5,
          lineHeight: onlyEm ? 12.2 : 13.6,
          color: onlyEm ? COLOR_MUTED : COLOR_INK,
          spaceAfter: sawFirstH1 && cursor.y < 110 ? 2 : 3.5,
        });
      }
    }
  };

  for (const child of Array.from(parsed.body.childNodes)) {
    walk(child);
  }
}

export function downloadResumePdf(draft: TailoredDraft): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
  });
  const cursor: PdfCursor = { doc, y: MARGIN_TOP };

  if (draft.customRichHtml?.trim()) {
    renderRichHtmlToPdf(cursor, draft.customRichHtml);
  } else {
    // Candidate Header
    if (draft.candidate.name.trim()) {
      drawWrappedText(cursor, draft.candidate.name.trim(), {
        font: 'times',
        style: 'bold',
        size: 21,
        lineHeight: 24,
        color: COLOR_INK,
        spaceAfter: 2,
      });
    }
    if (draft.candidate.contactLine.trim()) {
      drawWrappedText(cursor, draft.candidate.contactLine.trim(), {
        size: 9,
        lineHeight: 13,
        color: COLOR_MUTED,
        spaceAfter: 6,
      });
    }
    doc.setDrawColor(...COLOR_INK);
    doc.setLineWidth(0.9);
    doc.line(MARGIN_X, cursor.y, PAGE_WIDTH - MARGIN_X, cursor.y);
    cursor.y += 6;

    // Skills & Professional Summary (respecting user's chosen order)
    if (getSectionOrder(draft) === 'skills-first') {
      renderSkillsSection(cursor, draft);
      renderSummarySection(cursor, draft);
    } else {
      renderSummarySection(cursor, draft);
      renderSkillsSection(cursor, draft);
    }

    // Professional Experience
    if (draft.experience.length > 0) {
      drawSectionHeading(cursor, 'Professional Experience');
      for (const exp of draft.experience) {
        ensureSpace(cursor, 40);
        const rolePart = exp.role.trim();
        const companyPart = exp.company.trim() ? ` — ${exp.company.trim()}` : '';
        const meta = [exp.location, exp.dates].filter(Boolean).join(' · ');

        doc.setFontSize(8.75);
        doc.setFont('helvetica', 'normal');
        const metaWidth = meta ? doc.getTextWidth(meta) + 12 : 0;

        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...COLOR_INK);
        const headerLines: string[] = doc.splitTextToSize(
          `${rolePart}${companyPart}`,
          Math.max(200, CONTENT_WIDTH - metaWidth)
        );
        doc.text(headerLines[0], MARGIN_X, cursor.y);

        if (meta) {
          doc.setFontSize(8.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(...COLOR_SOFT);
          doc.text(meta, PAGE_WIDTH - MARGIN_X, cursor.y, { align: 'right' });
        }
        cursor.y += 13.5;

        for (let i = 1; i < headerLines.length; i++) {
          doc.setFontSize(10);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(...COLOR_INK);
          doc.text(headerLines[i], MARGIN_X, cursor.y);
          cursor.y += 13.5;
        }

        const groups = groupBulletsByCategory(exp.bullets);
        for (const grp of groups) {
          if (grp.category && groups.length > 1) {
            ensureSpace(cursor, 20);
            cursor.y += 2;
            cursor.doc.setFont('helvetica', 'bold');
            cursor.doc.setFontSize(8.5);
            cursor.doc.setTextColor(...COLOR_MUTED);
            cursor.doc.text(grp.category.toUpperCase(), MARGIN_X + 2, cursor.y);
            cursor.y += 10;
          }
          for (const bullet of grp.bullets) {
            drawBullet(cursor, getActiveBulletText(bullet));
          }
          cursor.y += 2;
        }
        cursor.y += 4;
      }
    }

    // Education & Certifications
    const edAndCerts = getCombinedEducationAndCertifications(draft);
    if (edAndCerts.length > 0) {
      drawSectionHeading(cursor, 'Education & Certifications');
      for (const line of edAndCerts) {
        drawWrappedText(cursor, line, {
          size: 9.5,
          lineHeight: 13.5,
          spaceAfter: 2.5,
        });
      }
    }

    // Any other relevant sections
    for (const sec of getNonCertificationSections(draft)) {
      drawSectionHeading(cursor, sec.heading);
      for (const item of sec.items) {
        drawBullet(cursor, item);
      }
    }
  }

  const base = slugifyFilename(
    `${draft.candidate.name || 'resume'}-${draft.detectedCompany || draft.detectedJobTitle}`
  );
  doc.save(`${base}-resume.pdf`);
}

export function downloadCoverLetterPdf(draft: TailoredDraft): void {
  if (!draft.coverLetter?.text.trim()) return;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
  });
  const cursor: PdfCursor = { doc, y: 60 };

  if (draft.candidate.name.trim()) {
    drawWrappedText(cursor, draft.candidate.name.trim(), {
      font: 'times',
      style: 'bold',
      size: 18,
      lineHeight: 22,
      color: COLOR_INK,
      spaceAfter: 2,
    });
  }
  if (draft.candidate.contactLine.trim()) {
    drawWrappedText(cursor, draft.candidate.contactLine.trim(), {
      size: 9,
      lineHeight: 13,
      color: COLOR_MUTED,
      spaceAfter: 10,
    });
  }

  doc.setDrawColor(...COLOR_LINE);
  doc.setLineWidth(0.6);
  doc.line(MARGIN_X, cursor.y, PAGE_WIDTH - MARGIN_X, cursor.y);
  cursor.y += 22;

  const formattedText = formatCoverLetterScannable(draft.coverLetter.text);
  const paragraphs = formattedText.split(/\n{2,}/);
  for (const para of paragraphs) {
    const lines = para.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const isBullet = /^[•◦▪‣▸►*–-]\s+/.test(trimmed);
      if (isBullet) {
        drawCoverLetterBullet(cursor, trimmed);
      } else {
        drawWrappedText(cursor, trimmed, {
          size: 10.2,
          lineHeight: 15.2,
          color: COLOR_INK,
          spaceAfter: 2,
        });
      }
    }
    cursor.y += 8;
  }

  const base = slugifyFilename(
    `${draft.candidate.name || 'resume'}-${draft.detectedCompany || draft.detectedJobTitle}`
  );
  doc.save(`${base}-cover-letter.pdf`);
}
