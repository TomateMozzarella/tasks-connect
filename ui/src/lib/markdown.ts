/**
 * Canonical bidirectional Markdown <-> Sanitized HTML engine for Tasks.
 *
 * Supported constructs (lossless across Visual <-> Markdown <-> Export):
 * - Headings (#, ##, ###)
 * - Paragraphs & line breaks
 * - Bold (**text**), Italic (*text*), Inline code (`code`)
 * - Text Marker Highlights: ==highlighted text== <-> <mark data-task-highlight="true">...</mark>
 * - Safe Links: [label](url) <-> <a href="url" target="_blank" rel="noopener noreferrer">label</a>
 *   (ONLY http:, https:, mailto: schemes are allowed)
 * - Checklists: - [ ] / - [x]
 * - Unordered (- ) and Ordered (1. ) lists
 * - GFM Tables (| col | col |)
 */

const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange' | `#${string}`;
export const HIGHLIGHT_PRESETS = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;
export type HighlightPreset = (typeof HIGHLIGHT_PRESETS)[number];

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function normalizeHighlightColor(raw: string | null | undefined): HighlightColor {
  if (!raw) return 'yellow';
  const v = raw.trim().toLowerCase();
  if (v === 'green' || v === 'blue' || v === 'pink' || v === 'orange' || v === 'yellow') {
    return v;
  }
  if (HEX_COLOR_RE.test(v)) {
    return v as `#${string}`;
  }
  return 'yellow';
}

export function highlightMarkHtml(color: HighlightColor, inner: string): string {
  if (color.startsWith('#')) {
    return `<mark data-task-highlight="${color}" style="--mark-color: ${color}">${inner}</mark>`;
  }
  return `<mark data-task-highlight="${color}">${inner}</mark>`;
}

export function sanitizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!SAFE_SCHEMES.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.href;
  } catch {
    // Disallow protocol-relative or ambiguous javascript: payloads.
    return null;
  }
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInline(md: string): string {
  // 1. Escape raw HTML first so no arbitrary tags/scripts can survive.
  let out = escapeHtml(md);

  // 2. Inline code `...` (protect contents from further formatting)
  const codePlaceholders: string[] = [];
  out = out.replace(/`([^`\n]+)`/g, (_, code: string) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // 3. Links [label](url) with safe scheme enforcement
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, rawUrl: string) => {
    const unescapedUrl = rawUrl.replace(/&amp;/g, '&');
    const safe = sanitizeUrl(unescapedUrl);
    if (!safe) {
      return label;
    }
    return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // 4. Text Marker Highlights ==...==, =={preset}...==, and =={#rrggbb}...==
  out = out.replace(
    /==(?:\{(yellow|green|blue|pink|orange|#[0-9a-fA-F]{6})\})?([^=\n](?:.*?[^=\n])?)==/g,
    (_, color: string | undefined, content: string) => {
      const resolved = normalizeHighlightColor(color);
      return highlightMarkHtml(resolved, content);
    }
  );

  // 5. Bold **...**
  out = out.replace(/\*\*([^*\n](?:.*?[^*\n])?)\*\*/g, '<strong>$1</strong>');

  // 5b. Strikethrough ~~...~~
  out = out.replace(/~~([^~\n](?:.*?[^~\n])?)~~/g, '<del>$1</del>');

  // 6. Italic *...*
  out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');

  // 7. Restore inline code placeholders
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, idx: string) => codePlaceholders[Number(idx)] ?? '');

  return out;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function markdownToHtml(markdown: string): string {
  const normalized = (markdown ?? '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Fenced code block (```lang ... ```)
    const fenceMatch = /^\s*```([a-zA-Z0-9_-]*)\s*$/.exec(line);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && /^\s*```\s*$/.test(lines[i])) {
        i++;
      }
      const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
      html.push(`<pre${langAttr}><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Horizontal rule (--- or ***)
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      html.push('<hr />');
      i++;
      continue;
    }

    // Blockquote / Callout (> ...)
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      html.push(`<blockquote><p>${quoteLines.map((l) => renderInline(l)).join('<br />')}</p></blockquote>`);
      continue;
    }

    // Collapsible toggle block (<details><summary>...</summary>...</details>)
    if (/^\s*<details>\s*$/i.test(line)) {
      i++;
      let summaryText = 'Details';
      if (i < lines.length) {
        const sumMatch = /^\s*<summary>(.*?)<\/summary>\s*$/i.exec(lines[i]);
        if (sumMatch) {
          summaryText = sumMatch[1].trim() || 'Details';
          i++;
        }
      }
      const bodyLines: string[] = [];
      while (i < lines.length && !/^\s*<\/details>\s*$/i.test(lines[i])) {
        bodyLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && /^\s*<\/details>\s*$/i.test(lines[i])) {
        i++;
      }
      const innerBody = markdownToHtml(bodyLines.join('\n').trim());
      html.push(
        `<details open><summary>${renderInline(summaryText)}</summary><div class="details-body">${innerBody || '<p><br /></p>'}</div></details>`
      );
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInline(headingMatch[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map(
          (r) =>
            `<tr>${headers.map((_, colIdx) => `<td>${renderInline(r[colIdx] ?? '')}</td>`).join('')}</tr>`
        )
        .join('')}</tbody>`;
      html.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Checklist (- [ ] / - [x])
    if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i]);
        if (m) {
          const checked = m[1].toLowerCase() === 'x';
          items.push(
            `<li data-checked="${checked ? 'true' : 'false'}"><input type="checkbox" contenteditable="false" ${
              checked ? 'checked' : ''
            } /><span class="cl-text">${renderInline(m[2])}</span></li>`
          );
        }
        i++;
      }
      html.push(`<ul data-checklist="true">${items.join('')}</ul>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]) && !/^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = /^\s*[-*]\s+(.*)$/.exec(lines[i]);
        if (m) items.push(`<li>${renderInline(m[1])}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const m = /^\s*\d+\.\s+(.*)$/.exec(lines[i]);
        if (m) items.push(`<li>${renderInline(m[1])}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^\s*```/.test(lines[i]) &&
      !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*<details>\s*$/i.test(lines[i]) &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(renderInline(lines[i]));
      i++;
    }
    html.push(`<p>${paraLines.join('<br />')}</p>`);
  }

  return html.join('\n');
}

const ALLOWED_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'DEL',
  'S',
  'STRIKE',
  'CODE',
  'PRE',
  'BLOCKQUOTE',
  'HR',
  'MARK',
  'A',
  'UL',
  'OL',
  'LI',
  'INPUT',
  'SPAN',
  'DIV',
  'DETAILS',
  'SUMMARY',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD'
]);

/**
 * Sanitizes arbitrary HTML (e.g. pasted into the Visual editor) using a strict allowlist.
 */
export function sanitizeHtml(dirtyHtml: string): string {
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(dirtyHtml);
  }
  const doc = new DOMParser().parseFromString(`<div>${dirtyHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node: Node): string => {
    if (node.nodeType === 3) {
      return escapeHtml(node.textContent ?? '');
    }
    if (node.nodeType !== 1) return '';
    const el = node as Element;
    const tag = el.tagName.toUpperCase();

    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
      return '';
    }

    const inner = Array.from(el.childNodes).map(walk).join('');
    if (!ALLOWED_TAGS.has(tag)) {
      return inner;
    }

    switch (tag) {
      case 'BR':
        return '<br />';
      case 'HR':
        return '<hr />';
      case 'PRE': {
        const lang = (el.getAttribute('data-lang') ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
        const langAttr = lang ? ` data-lang="${lang}"` : '';
        return `<pre${langAttr}>${inner}</pre>`;
      }
      case 'BLOCKQUOTE':
        return `<blockquote>${inner}</blockquote>`;
      case 'A': {
        const safe = sanitizeUrl(el.getAttribute('href') ?? '');
        if (!safe) return inner;
        return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
      }
      case 'MARK': {
        const color = normalizeHighlightColor(el.getAttribute('data-task-highlight'));
        return highlightMarkHtml(color, inner);
      }
      case 'UL':
        return el.getAttribute('data-checklist') === 'true'
          ? `<ul data-checklist="true">${inner}</ul>`
          : `<ul>${inner}</ul>`;
      case 'LI': {
        const checkedAttr = el.getAttribute('data-checked');
        return checkedAttr !== null
          ? `<li data-checked="${checkedAttr === 'true' ? 'true' : 'false'}">${inner}</li>`
          : `<li>${inner}</li>`;
      }
      case 'INPUT': {
        if ((el.getAttribute('type') ?? '').toLowerCase() !== 'checkbox') return '';
        const checked = el.hasAttribute('checked') || (el as HTMLInputElement).checked;
        return `<input type="checkbox" ${checked ? 'checked' : ''} />`;
      }
      case 'B':
        return `<strong>${inner}</strong>`;
      case 'I':
        return `<em>${inner}</em>`;
      case 'S':
      case 'STRIKE':
      case 'DEL':
        return `<del>${inner}</del>`;
      case 'DETAILS':
        return `<details${el.hasAttribute('open') ? ' open' : ''}>${inner}</details>`;
      case 'SUMMARY':
        return `<summary>${inner}</summary>`;
      case 'DIV':
        return el.classList.contains('details-body')
          ? `<div class="details-body">${inner}</div>`
          : `<div>${inner}</div>`;
      default: {
        const lower = tag.toLowerCase();
        return `<${lower}>${inner}</${lower}>`;
      }
    }
  };

  return Array.from(root.childNodes).map(walk).join('');
}

function serializeInlineNode(node: Node): string {
  if (node.nodeType === 3) {
    return (node.textContent ?? '').replace(/\u200B/g, '');
  }
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  const children = () => Array.from(el.childNodes).map(serializeInlineNode).join('');

  switch (tag) {
    case 'BR':
      return '\n';
    case 'STRONG':
    case 'B': {
      const inner = children().trim();
      return inner ? `**${inner}**` : '';
    }
    case 'EM':
    case 'I': {
      const inner = children().trim();
      return inner ? `*${inner}*` : '';
    }
    case 'DEL':
    case 'S':
    case 'STRIKE': {
      const inner = children().trim();
      return inner ? `~~${inner}~~` : '';
    }
    case 'CODE': {
      const inner = children();
      return inner ? `\`${inner}\`` : '';
    }
    case 'MARK': {
      const inner = children().trim();
      if (!inner) return '';
      const color = normalizeHighlightColor(el.getAttribute('data-task-highlight'));
      return color === 'yellow' ? `==${inner}==` : `=={${color}}${inner}==`;
    }
    case 'A': {
      const text = children().trim();
      const safe = sanitizeUrl(el.getAttribute('href') ?? '');
      if (!safe) return text;
      return `[${text || safe}](${safe})`;
    }
    case 'INPUT':
      return '';
    default:
      return children();
  }
}

/**
 * Converts Visual editor HTML back into canonical Markdown, preserving
 * headings, checklists, tables, links, and ==marker highlights==.
 */
export function htmlToMarkdown(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html;
  }
  const clean = sanitizeHtml(html);
  const doc = new DOMParser().parseFromString(`<div>${clean}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const blocks: string[] = [];

  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').trim();
      if (text) blocks.push(text);
      continue;
    }
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();

    if (tag === 'HR') {
      blocks.push('---');
      continue;
    }

    if (tag === 'PRE') {
      const lang = (el.getAttribute('data-lang') ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
      const codeEl = el.querySelector('code');
      const rawCode = (codeEl ? codeEl.textContent : el.textContent) ?? '';
      const cleanCode = rawCode.replace(/\u200B/g, '').replace(/\n$/, '');
      blocks.push(`\`\`\`${lang}\n${cleanCode}\n\`\`\``);
      continue;
    }

    if (tag === 'BLOCKQUOTE') {
      const text = Array.from(el.childNodes)
        .map((child) => {
          if (child.nodeType === 1 && (child as Element).tagName.toUpperCase() === 'P') {
            return Array.from(child.childNodes).map(serializeInlineNode).join('');
          }
          return serializeInlineNode(child);
        })
        .join('\n')
        .trim();
      if (text) {
        blocks.push(
          text
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n')
        );
      }
      continue;
    }

    if (tag === 'DETAILS') {
      const sumEl = el.querySelector('summary');
      const sumText = sumEl
        ? Array.from(sumEl.childNodes).map(serializeInlineNode).join('').trim()
        : 'Details';
      const bodyEl = el.querySelector('.details-body');
      let bodyMd = '';
      if (bodyEl) {
        bodyMd = htmlToMarkdown(bodyEl.innerHTML);
      } else {
        const clone = el.cloneNode(true) as Element;
        clone.querySelector('summary')?.remove();
        bodyMd = htmlToMarkdown(clone.innerHTML);
      }
      blocks.push(`<details>\n<summary>${sumText || 'Details'}</summary>\n\n${bodyMd}\n</details>`);
      continue;
    }

    if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
      const level = Number(tag[1]);
      const content = Array.from(el.childNodes).map(serializeInlineNode).join('').trim();
      if (content) blocks.push(`${'#'.repeat(level)} ${content}`);
      continue;
    }

    if (tag === 'UL') {
      const isChecklist = el.getAttribute('data-checklist') === 'true';
      const lines: string[] = [];
      for (const li of Array.from(el.children)) {
        if (li.tagName.toUpperCase() !== 'LI') continue;
        const checkbox = li.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
        const checked =
          li.getAttribute('data-checked') === 'true' ||
          Boolean(checkbox && (checkbox.checked || checkbox.hasAttribute('checked')));
        const text = Array.from(li.childNodes).map(serializeInlineNode).join('').trim();
        if (isChecklist || checkbox) {
          lines.push(`- [${checked ? 'x' : ' '}] ${text}`);
        } else {
          lines.push(`- ${text}`);
        }
      }
      if (lines.length) blocks.push(lines.join('\n'));
      continue;
    }

    if (tag === 'OL') {
      const lines: string[] = [];
      let idx = 1;
      for (const li of Array.from(el.children)) {
        if (li.tagName.toUpperCase() !== 'LI') continue;
        const text = Array.from(li.childNodes).map(serializeInlineNode).join('').trim();
        lines.push(`${idx}. ${text}`);
        idx++;
      }
      if (lines.length) blocks.push(lines.join('\n'));
      continue;
    }

    if (tag === 'TABLE') {
      const headerCells = Array.from(el.querySelectorAll('thead tr th')).map((th) =>
        Array.from(th.childNodes).map(serializeInlineNode).join('').trim().replace(/\|/g, '\\|')
      );
      const bodyRows = Array.from(el.querySelectorAll('tbody tr')).map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) =>
          Array.from(td.childNodes).map(serializeInlineNode).join('').trim().replace(/\|/g, '\\|')
        )
      );
      if (headerCells.length > 0) {
        const tableLines = [
          `| ${headerCells.join(' | ')} |`,
          `| ${headerCells.map(() => '---').join(' | ')} |`,
          ...bodyRows.map((row) => `| ${headerCells.map((_, i) => row[i] ?? '').join(' | ')} |`)
        ];
        blocks.push(tableLines.join('\n'));
      }
      continue;
    }

    // Paragraph / generic block
    const text = Array.from(el.childNodes)
      .map(serializeInlineNode)
      .join('')
      .trim();
    if (text) {
      blocks.push(text);
    }
  }

  return blocks.join('\n\n');
}

/**
 * Resets all Markdown checklist items (`- [x]` / `- [X]`) back to unchecked (`- [ ]`).
 */
export function resetChecklistsInMarkdown(markdown: string): string {
  return (markdown ?? '').replace(/^(\s*[-*]\s+)\[[xX]\](\s+)/gm, '$1[ ]$2');
}
