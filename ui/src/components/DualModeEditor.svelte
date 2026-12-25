<script lang="ts">
  import { tick } from 'svelte';
  import { i18n } from '../lib/i18n.svelte';
  import {
    HIGHLIGHT_PRESETS,
    htmlToMarkdown,
    markdownToHtml,
    resetChecklistsInMarkdown,
    sanitizeUrl,
    type HighlightColor,
    type HighlightPreset
  } from '../lib/markdown';
  import { portal } from '../lib/portal';
  import type { Task } from '../lib/types';
  import ColorPopover from './ColorPopover.svelte';
  import DueDateChip from './DueDateChip.svelte';
  import ToggleSwitch from './ToggleSwitch.svelte';

  interface Props {
    value: string;
    task?: Task | null;
    syncKey?: string;
    timezone?: string;
    compact?: boolean;
    onchange: (markdown: string) => void;
  }

  let {
    value,
    task = null,
    syncKey,
    timezone = 'Europe/Berlin',
    compact = false,
    onchange
  }: Props = $props();

  const MARKER_SWATCH: Record<HighlightPreset, string> = {
    yellow: '#eab308',
    green: '#22c55e',
    blue: '#3b82f6',
    pink: '#ec4899',
    orange: '#fa6831'
  };

  let mode = $state<'visual' | 'markdown'>('visual');
  let showVisualCardPreview = $state(false);
  let mdPreviewTab = $state<'live' | 'card'>('live');
  let markerColor = $state<HighlightColor>('yellow');
  let customMarkerColor = $state('#14b8a6');

  const markerDisplayColor = $derived(
    markerColor.startsWith('#')
      ? markerColor
      : MARKER_SWATCH[markerColor as HighlightPreset] ?? '#eab308'
  );
  const isCustomMarker = $derived(markerColor.startsWith('#'));
  const hasCheckedItems = $derived(/^\s*[-*]\s+\[[xX]\]\s+/m.test(value ?? ''));

  let visualEl = $state<HTMLDivElement | null>(null);
  let markdownEl = $state<HTMLTextAreaElement | null>(null);

  // Insert dropdown & link dialog state
  let insertMenuOpen = $state(false);
  let linkModalOpen = $state(false);
  let linkUrl = $state('https://');
  let linkText = $state('');
  let linkError = $state('');
  let savedRange = $state<Range | null>(null);
  let editingAnchor = $state<HTMLAnchorElement | null>(null);
  let mdSelectionStart = $state(0);
  let mdSelectionEnd = $state(0);

  // Active table context (for Visual mode +Row / +Col / -Row / -Col controls)
  let activeTable = $state<HTMLTableElement | null>(null);
  let activeRow = $state<HTMLTableRowElement | null>(null);
  let activeColIdx = $state<number>(0);

  // Slash command menu state (Notion-style `/`)
  let slashOpen = $state(false);
  let slashQuery = $state('');
  let slashIndex = $state(0);
  let slashStyle = $state('');
  let slashMenuEl = $state<HTMLDivElement | null>(null);

  interface SlashCommand {
    id: string;
    label: string;
    keywords: string;
    run: () => void;
  }

  const slashCommands = $derived<SlashCommand[]>([
    { id: 'checklist', label: i18n.t('checklist'), keywords: 'check todo task liste', run: insertChecklist },
    { id: 'bullets', label: i18n.t('bulletList'), keywords: 'bullet ul aufzaehlung punkt', run: insertBulletList },
    { id: 'numbered', label: i18n.t('numberedList'), keywords: 'number ol nummeriert 1', run: insertNumberedList },
    { id: 'toggle', label: i18n.t('collapsible'), keywords: 'toggle details klappbar', run: insertCollapsible },
    { id: 'table', label: i18n.t('table'), keywords: 'table tabelle grid', run: insertTable },
    { id: 'code', label: i18n.t('codeBlock'), keywords: 'code gcode snippet pre', run: insertCodeBlock },
    { id: 'quote', label: i18n.t('blockquote'), keywords: 'quote hinweis callout zitat info', run: insertBlockquote },
    { id: 'hr', label: i18n.t('dividerLine'), keywords: 'hr divider trennlinie line', run: insertDivider },
    { id: 'h1', label: i18n.t('heading1'), keywords: 'h1 heading ueberschrift', run: () => toggleHeading(1) },
    { id: 'h2', label: i18n.t('heading2'), keywords: 'h2 heading ueberschrift', run: () => toggleHeading(2) },
    { id: 'h3', label: i18n.t('heading3'), keywords: 'h3 heading ueberschrift', run: () => toggleHeading(3) }
  ]);

  const filteredSlashCommands = $derived.by(() => {
    const q = slashQuery.trim().toLowerCase();
    if (!q) return slashCommands;
    return slashCommands.filter(
      (cmd) => cmd.label.toLowerCase().includes(q) || cmd.keywords.includes(q)
    );
  });

  const renderedHtml = $derived(markdownToHtml(value));
  const resolvedSyncKey = $derived(syncKey ?? task?.id ?? 'default');

  // Sync visual DOM only when switching tasks / opening modal (never overwrite while typing)
  let lastSyncedKey = $state('');
  $effect(() => {
    if (mode === 'visual' && visualEl && lastSyncedKey !== resolvedSyncKey) {
      visualEl.innerHTML = markdownToHtml(value);
      lastSyncedKey = resolvedSyncKey;
      activeTable = null;
      slashOpen = false;
    }
  });

  async function switchMode(next: 'visual' | 'markdown') {
    if (next === mode) return;
    slashOpen = false;
    activeTable = null;
    if (mode === 'visual' && visualEl) {
      const md = htmlToMarkdown(visualEl.innerHTML);
      onchange(md);
    }
    mode = next;
    await tick();
    if (next === 'visual' && visualEl) {
      visualEl.innerHTML = markdownToHtml(value);
      lastSyncedKey = resolvedSyncKey;
    }
  }

  function syncVisualToMarkdown() {
    if (!visualEl) return;
    onchange(htmlToMarkdown(visualEl.innerHTML));
  }

  function refreshActiveTable() {
    if (mode !== 'visual' || !visualEl) {
      activeTable = null;
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      activeTable = null;
      return;
    }
    const node = sel.anchorNode;
    const el = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
    const tbl = el?.closest('table') as HTMLTableElement | null;
    if (tbl && visualEl.contains(tbl)) {
      activeTable = tbl;
      activeRow = (el?.closest('tr') as HTMLTableRowElement | null) ?? null;
      const cell = el?.closest('td, th') as HTMLTableCellElement | null;
      activeColIdx = cell ? cell.cellIndex : 0;
    } else {
      activeTable = null;
      activeRow = null;
    }
  }

  function handleVisualClick(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
      const cb = target as HTMLInputElement;
      const li = cb.closest('li');
      if (li) {
        li.setAttribute('data-checked', cb.checked ? 'true' : 'false');
        syncVisualToMarkdown();
      }
    }
    refreshActiveTable();
  }

  function placeCaretInside(el: Node, atEnd = true) {
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(!atEnd);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function wrapInlineTag(tagName: 'STRONG' | 'EM' | 'DEL' | 'CODE' | 'MARK', color?: HighlightColor) {
    if (!visualEl) return;
    visualEl.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!visualEl.contains(range.commonAncestorContainer)) return;

    const containerEl =
      range.commonAncestorContainer.nodeType === 1
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement;
    const existing = containerEl?.closest(tagName.toLowerCase());

    if (existing && visualEl.contains(existing)) {
      if (tagName === 'MARK' && color && existing.getAttribute('data-task-highlight') !== color) {
        existing.setAttribute('data-task-highlight', color);
        if (color.startsWith('#')) {
          (existing as HTMLElement).style.setProperty('--mark-color', color);
        } else {
          (existing as HTMLElement).style.removeProperty('--mark-color');
        }
        syncVisualToMarkdown();
        return;
      }
      const textNode = document.createTextNode(existing.textContent ?? '');
      existing.replaceWith(textNode);
      placeCaretInside(textNode, true);
      syncVisualToMarkdown();
      return;
    }

    if (range.collapsed) return;

    const el = document.createElement(tagName.toLowerCase());
    if (tagName === 'MARK') {
      const resolved = color ?? markerColor;
      el.setAttribute('data-task-highlight', resolved);
      if (resolved.startsWith('#')) {
        el.style.setProperty('--mark-color', resolved);
      }
    }
    const fragment = range.extractContents();
    el.appendChild(fragment);
    range.insertNode(el);

    const newRange = document.createRange();
    newRange.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(newRange);
    syncVisualToMarkdown();
  }

  function toggleHeading(level: 1 | 2 | 3) {
    if (mode === 'markdown' && markdownEl) {
      wrapMarkdownLine(`${'#'.repeat(level)} `);
      return;
    }
    if (!visualEl) return;
    visualEl.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const node =
      range.commonAncestorContainer.nodeType === 1
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement;
    const block = node?.closest('h1, h2, h3, p, div');

    const targetTag = `H${level}`;
    if (block && block !== visualEl && visualEl.contains(block)) {
      const nextTag = block.tagName === targetTag ? 'p' : targetTag.toLowerCase();
      const replacement = document.createElement(nextTag);
      replacement.innerHTML = block.innerHTML || '<br />';
      block.replaceWith(replacement);
      placeCaretInside(replacement, true);
    } else {
      const h = document.createElement(targetTag.toLowerCase());
      h.textContent = range.toString() || i18n.t('headingPlaceholder');
      if (!range.collapsed) range.deleteContents();
      visualEl.appendChild(h);
      placeCaretInside(h, true);
    }
    syncVisualToMarkdown();
  }

  function toggleBold() {
    if (mode === 'markdown') {
      wrapMarkdownSelection('**', '**', i18n.t('bold'));
    } else {
      wrapInlineTag('STRONG');
    }
  }

  function toggleItalic() {
    if (mode === 'markdown') {
      wrapMarkdownSelection('*', '*', i18n.t('italic'));
    } else {
      wrapInlineTag('EM');
    }
  }

  function toggleStrike() {
    if (mode === 'markdown') {
      wrapMarkdownSelection('~~', '~~', i18n.t('strikethrough'));
    } else {
      wrapInlineTag('DEL');
    }
  }

  function toggleInlineCode() {
    if (mode === 'markdown') {
      wrapMarkdownSelection('`', '`', 'code');
    } else {
      wrapInlineTag('CODE');
    }
  }

  function toggleHighlight(color: HighlightColor = markerColor) {
    markerColor = color;
    if (mode === 'markdown') {
      const open = color === 'yellow' ? '==' : `=={${color}}`;
      wrapMarkdownSelection(open, '==', i18n.t('marker'));
    } else {
      wrapInlineTag('MARK', color);
    }
  }

  function createChecklistItem(text = ''): HTMLLIElement {
    const li = document.createElement('li');
    li.setAttribute('data-checked', 'false');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.setAttribute('contenteditable', 'false');
    const span = document.createElement('span');
    span.className = 'cl-text';
    span.appendChild(document.createTextNode(text || '\u200B'));
    li.appendChild(cb);
    li.appendChild(span);
    return li;
  }

  function placeCaretInChecklistSpan(span: Element) {
    const sel = window.getSelection();
    if (!sel) return;
    let textNode = span.firstChild;
    if (!textNode || textNode.nodeType !== 3) {
      textNode = document.createTextNode('\u200B');
      span.appendChild(textNode);
    }
    const len = (textNode.textContent ?? '').length;
    const range = document.createRange();
    range.setStart(textNode, len);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function insertChecklist() {
    if (mode === 'markdown' && markdownEl) {
      wrapMarkdownLine('- [ ] ');
      return;
    }
    if (!visualEl) return;
    visualEl.focus();
    const ul = document.createElement('ul');
    ul.setAttribute('data-checklist', 'true');
    const li = createChecklistItem('');
    ul.appendChild(li);
    visualEl.appendChild(ul);
    const span = li.querySelector('span');
    if (span) placeCaretInChecklistSpan(span);
    syncVisualToMarkdown();
  }

  function insertBulletList() {
    if (mode === 'markdown' && markdownEl) {
      wrapMarkdownLine('- ');
      return;
    }
    if (!visualEl) return;
    visualEl.focus();
    const ul = document.createElement('ul');
    const li = document.createElement('li');
    li.appendChild(document.createTextNode('\u200B'));
    ul.appendChild(li);
    visualEl.appendChild(ul);
    placeCaretInside(li, true);
    syncVisualToMarkdown();
  }

  function insertNumberedList() {
    if (mode === 'markdown' && markdownEl) {
      wrapMarkdownLine('1. ');
      return;
    }
    if (!visualEl) return;
    visualEl.focus();
    const ol = document.createElement('ol');
    const li = document.createElement('li');
    li.appendChild(document.createTextNode('\u200B'));
    ol.appendChild(li);
    visualEl.appendChild(ol);
    placeCaretInside(li, true);
    syncVisualToMarkdown();
  }

  function insertCollapsible() {
    const md = `<details>\n<summary>${i18n.t('collapsibleTitle')}</summary>\n\n${i18n.t('collapsibleBody')}\n</details>`;
    if (mode === 'markdown') {
      onchange((value ? value + '\n\n' : '') + md);
      return;
    }
    if (!visualEl) return;
    const nextMd = (htmlToMarkdown(visualEl.innerHTML) + '\n\n' + md).trim();
    onchange(nextMd);
    visualEl.innerHTML = markdownToHtml(nextMd);
  }

  function insertTable() {
    const tableMd = `| ${i18n.t('colA')} | ${i18n.t('colB')} |\n| --- | --- |\n| ${i18n.t('val1')} | ${i18n.t('val2')} |`;
    if (mode === 'markdown') {
      onchange((value ? value + '\n\n' : '') + tableMd);
      return;
    }
    if (!visualEl) return;
    const nextMd = (htmlToMarkdown(visualEl.innerHTML) + '\n\n' + tableMd).trim();
    onchange(nextMd);
    visualEl.innerHTML = markdownToHtml(nextMd);
    const tables = visualEl.querySelectorAll('table');
    const lastTbl = tables[tables.length - 1] as HTMLTableElement | undefined;
    if (lastTbl) {
      const firstCell = lastTbl.querySelector('tbody td') ?? lastTbl.querySelector('th');
      if (firstCell) placeCaretInside(firstCell, true);
      refreshActiveTable();
    }
  }

  function insertCodeBlock() {
    const md = '```\nM104 S215\n```';
    if (mode === 'markdown') {
      onchange((value ? value + '\n\n' : '') + md);
      return;
    }
    if (!visualEl) return;
    visualEl.focus();
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = '\u200B';
    pre.appendChild(code);
    visualEl.appendChild(pre);
    placeCaretInside(code, true);
    syncVisualToMarkdown();
  }

  function insertBlockquote() {
    if (mode === 'markdown' && markdownEl) {
      wrapMarkdownLine('> ');
      return;
    }
    if (!visualEl) return;
    visualEl.focus();
    const bq = document.createElement('blockquote');
    const p = document.createElement('p');
    p.textContent = i18n.t('blockquotePlaceholder');
    bq.appendChild(p);
    visualEl.appendChild(bq);
    placeCaretInside(p, true);
    syncVisualToMarkdown();
  }

  function insertDivider() {
    if (mode === 'markdown') {
      onchange((value ? value + '\n\n' : '') + '---');
      return;
    }
    if (!visualEl) return;
    visualEl.focus();
    const hr = document.createElement('hr');
    const p = document.createElement('p');
    p.innerHTML = '<br />';
    visualEl.appendChild(hr);
    visualEl.appendChild(p);
    placeCaretInside(p, false);
    syncVisualToMarkdown();
  }

  function handleResetChecklist() {
    const next = resetChecklistsInMarkdown(value);
    onchange(next);
    if (mode === 'visual' && visualEl) {
      visualEl.innerHTML = markdownToHtml(next);
    }
  }

  // --- Visual table editing (+Row, +Col, -Row, -Col) ---
  function tableAddRow() {
    if (!activeTable) return;
    const tbody = activeTable.querySelector('tbody') ?? activeTable;
    const colCount = activeTable.querySelectorAll('thead tr th').length || activeTable.rows[0]?.cells.length || 2;
    const tr = document.createElement('tr');
    for (let c = 0; c < colCount; c++) {
      const td = document.createElement('td');
      td.textContent = '\u200B';
      tr.appendChild(td);
    }
    if (activeRow && activeRow.parentElement === tbody) {
      activeRow.after(tr);
    } else {
      tbody.appendChild(tr);
    }
    if (tr.cells[0]) placeCaretInside(tr.cells[0], true);
    syncVisualToMarkdown();
    refreshActiveTable();
  }

  function tableAddCol() {
    if (!activeTable) return;
    const headRow = activeTable.querySelector('thead tr');
    if (headRow) {
      const th = document.createElement('th');
      th.textContent = `${i18n.t('colB')}`;
      headRow.appendChild(th);
    }
    for (const tr of Array.from(activeTable.querySelectorAll('tbody tr'))) {
      const td = document.createElement('td');
      td.textContent = '\u200B';
      tr.appendChild(td);
    }
    syncVisualToMarkdown();
    refreshActiveTable();
  }

  function tableRemoveRow() {
    if (!activeTable || !activeRow) return;
    const tbody = activeTable.querySelector('tbody');
    if (!tbody || tbody.rows.length <= 1 || activeRow.parentElement !== tbody) return;
    activeRow.remove();
    const firstCell = tbody.rows[0]?.cells[0];
    if (firstCell) placeCaretInside(firstCell, true);
    syncVisualToMarkdown();
    refreshActiveTable();
  }

  function tableRemoveCol() {
    if (!activeTable) return;
    const headRow = activeTable.querySelector<HTMLTableRowElement>('thead tr');
    if (!headRow || headRow.cells.length <= 1) return;
    const idx = Math.min(activeColIdx, headRow.cells.length - 1);
    headRow.deleteCell(idx);
    for (const tr of Array.from(activeTable.querySelectorAll<HTMLTableRowElement>('tbody tr'))) {
      if (idx < tr.cells.length) tr.deleteCell(idx);
    }
    syncVisualToMarkdown();
    refreshActiveTable();
  }

  // --- Smart-Paste for Links (Ctrl+V URL onto selected text) ---
  function handleVisualPaste(e: ClipboardEvent) {
    if (!visualEl) return;
    const clip = e.clipboardData?.getData('text/plain')?.trim() ?? '';
    const safe = sanitizeUrl(clip);
    if (!safe) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    if (!visualEl.contains(range.commonAncestorContainer)) return;
    const selectedText = range.toString().trim();
    if (!selectedText) return;

    e.preventDefault();
    const a = document.createElement('a');
    a.setAttribute('href', safe);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
    a.textContent = selectedText;
    range.deleteContents();
    range.insertNode(a);
    placeCaretInside(a, true);
    syncVisualToMarkdown();
  }

  function handleMarkdownPaste(e: ClipboardEvent) {
    if (!markdownEl) return;
    const clip = e.clipboardData?.getData('text/plain')?.trim() ?? '';
    const safe = sanitizeUrl(clip);
    if (!safe) return;
    const start = markdownEl.selectionStart;
    const end = markdownEl.selectionEnd;
    if (start === end) return;
    const selected = value.slice(start, end);
    if (!selected.trim()) return;

    e.preventDefault();
    const inserted = `[${selected}](${safe})`;
    const next = value.slice(0, start) + inserted + value.slice(end);
    onchange(next);
    tick().then(() => {
      if (!markdownEl) return;
      const pos = start + inserted.length;
      markdownEl.setSelectionRange(pos, pos);
    });
  }

  // --- Notion-style Slash Menu detection in Visual mode ---
  function detectSlashTrigger() {
    if (mode !== 'visual' || !visualEl) {
      slashOpen = false;
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) {
      slashOpen = false;
      return;
    }
    const range = sel.getRangeAt(0);
    if (!visualEl.contains(range.startContainer) || range.startContainer.nodeType !== 3) {
      slashOpen = false;
      return;
    }
    const textBefore = (range.startContainer.textContent ?? '').slice(0, range.startOffset);
    const match = /(?:^|\s)\/([a-zA-Z0-9äöüÄÖÜß-]*)$/.exec(textBefore);
    if (!match) {
      slashOpen = false;
      return;
    }
    slashQuery = match[1] ?? '';
    slashIndex = 0;

    const rect = range.getBoundingClientRect();
    const menuWidth = 210;
    const left = Math.max(8, Math.min(rect.left || visualEl.getBoundingClientRect().left + 16, window.innerWidth - menuWidth - 8));
    const top = (rect.bottom || visualEl.getBoundingClientRect().top + 40) + 6;
    slashStyle = `top: ${Math.min(top, window.innerHeight - 260)}px; left: ${left}px; width: ${menuWidth}px;`;
    slashOpen = true;
  }

  function executeSlashCommand(cmd: SlashCommand) {
    // Strip the `/query` text before executing the block command
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (range.startContainer.nodeType === 3) {
        const textNode = range.startContainer as Text;
        const before = textNode.data.slice(0, range.startOffset);
        const match = /(\/[a-zA-Z0-9äöüÄÖÜß-]*)$/.exec(before);
        if (match) {
          const slashStart = range.startOffset - match[1].length;
          textNode.deleteData(slashStart, match[1].length);
          const nextRange = document.createRange();
          nextRange.setStart(textNode, slashStart);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
      }
    }
    slashOpen = false;
    slashQuery = '';
    cmd.run();
  }

  function openLinkDialog() {
    linkError = '';
    editingAnchor = null;
    if (mode === 'markdown' && markdownEl) {
      mdSelectionStart = markdownEl.selectionStart;
      mdSelectionEnd = markdownEl.selectionEnd;
      linkText = value.slice(mdSelectionStart, mdSelectionEnd) || i18n.t('linkTextPlaceholder');
      linkUrl = 'https://';
      linkModalOpen = true;
      return;
    }
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0).cloneRange();
      savedRange = range;
      const anchor = (range.commonAncestorContainer.nodeType === 1
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement
      )?.closest('a');
      if (anchor && visualEl?.contains(anchor)) {
        editingAnchor = anchor;
        linkText = anchor.textContent ?? '';
        linkUrl = anchor.getAttribute('href') ?? 'https://';
      } else {
        linkText = range.toString() || i18n.t('linkTextPlaceholder');
        linkUrl = 'https://';
      }
    }
    linkModalOpen = true;
  }

  function applyLink(e: SubmitEvent) {
    e.preventDefault();
    const safe = sanitizeUrl(linkUrl);
    if (!safe) {
      linkError = i18n.t('linkError');
      return;
    }
    const label = linkText.trim() || safe;

    if (mode === 'markdown') {
      const next = value.slice(0, mdSelectionStart) + `[${label}](${safe})` + value.slice(mdSelectionEnd);
      onchange(next);
      linkModalOpen = false;
      return;
    }

    if (editingAnchor) {
      editingAnchor.setAttribute('href', safe);
      editingAnchor.setAttribute('target', '_blank');
      editingAnchor.setAttribute('rel', 'noopener noreferrer');
      editingAnchor.textContent = label;
    } else if (visualEl) {
      const a = document.createElement('a');
      a.setAttribute('href', safe);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      a.textContent = label;
      if (savedRange && visualEl.contains(savedRange.commonAncestorContainer)) {
        savedRange.deleteContents();
        savedRange.insertNode(a);
      } else {
        visualEl.appendChild(a);
      }
    }
    syncVisualToMarkdown();
    linkModalOpen = false;
  }

  function removeLink() {
    if (editingAnchor) {
      const textNode = document.createTextNode(editingAnchor.textContent ?? '');
      editingAnchor.replaceWith(textNode);
      syncVisualToMarkdown();
    }
    linkModalOpen = false;
  }

  function wrapMarkdownSelection(before: string, after: string, fallback: string) {
    if (!markdownEl) return;
    const start = markdownEl.selectionStart;
    const end = markdownEl.selectionEnd;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onchange(next);
    tick().then(() => {
      if (!markdownEl) return;
      markdownEl.focus();
      markdownEl.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  function wrapMarkdownLine(prefix: string) {
    if (!markdownEl) return;
    const start = markdownEl.selectionStart;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
    onchange(next);
    tick().then(() => {
      if (!markdownEl) return;
      const pos = start + prefix.length;
      markdownEl.focus();
      markdownEl.setSelectionRange(pos, pos);
    });
  }

  function handleVisualKeydown(e: KeyboardEvent) {
    // Handle Slash Menu keyboard navigation
    if (slashOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        slashIndex = (slashIndex + 1) % Math.max(1, filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const len = Math.max(1, filteredSlashCommands.length);
        slashIndex = (slashIndex - 1 + len) % len;
        return;
      }
      if (e.key === 'Enter') {
        if (filteredSlashCommands.length > 0) {
          e.preventDefault();
          executeSlashCommand(filteredSlashCommands[slashIndex] ?? filteredSlashCommands[0]);
          return;
        }
        slashOpen = false;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        slashOpen = false;
        return;
      }
    }

    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        openLinkDialog();
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        toggleBold();
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        toggleItalic();
        return;
      }
      if (key === 'e') {
        e.preventDefault();
        toggleInlineCode();
        return;
      }
      if (key === 'h' && e.shiftKey) {
        e.preventDefault();
        toggleHighlight();
        return;
      }
      if (key === 'x' && e.shiftKey) {
        e.preventDefault();
        toggleStrike();
        return;
      }
    }

    // Live Markdown shortcuts while typing in Visual mode (Space after ##, [], -, 1., >, ---)
    if (e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && visualEl) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        if (range.startContainer.nodeType === 3 && visualEl.contains(range.startContainer)) {
          const textNode = range.startContainer as Text;
          const el = textNode.parentElement;
          const block = el?.closest('p, div');
          const inSpecial = Boolean(el?.closest('pre, code, li, h1, h2, h3, blockquote, summary, table'));
          if (!inSpecial && (!block || block === visualEl || visualEl.contains(block))) {
            const before = textNode.data.slice(0, range.startOffset);
            const after = textNode.data.slice(range.startOffset);
            const isBlockStart =
              !block ||
              block === visualEl ||
              (block.textContent ?? '').replace(/\u200B/g, '').startsWith(before);

            if (isBlockStart && /^(#{1,3}|-|\*|1\.|>|---|\[\]|\[ \]|-\s*\[\])$/.test(before)) {
              e.preventDefault();
              const replaceTarget = block && block !== visualEl ? block : null;

              const insertReplacement = (node: HTMLElement, focusTarget: Node, atEnd = true) => {
                if (replaceTarget) {
                  replaceTarget.replaceWith(node);
                } else {
                  textNode.data = after;
                  visualEl?.appendChild(node);
                }
                placeCaretInside(focusTarget, atEnd);
                syncVisualToMarkdown();
              };

              if (before === '#' || before === '##' || before === '###') {
                const h = document.createElement(`h${before.length}`);
                h.textContent = after || '\u200B';
                insertReplacement(h, h, true);
                return;
              }
              if (before === '[]' || before === '[ ]' || /^-\s*\[\]$/.test(before)) {
                const ul = document.createElement('ul');
                ul.setAttribute('data-checklist', 'true');
                const li = createChecklistItem(after.trim());
                ul.appendChild(li);
                if (replaceTarget) {
                  replaceTarget.replaceWith(ul);
                } else {
                  textNode.data = '';
                  visualEl.appendChild(ul);
                }
                const span = li.querySelector('span');
                if (span) placeCaretInChecklistSpan(span);
                syncVisualToMarkdown();
                return;
              }
              if (before === '-' || before === '*') {
                const ul = document.createElement('ul');
                const li = document.createElement('li');
                li.textContent = after || '\u200B';
                ul.appendChild(li);
                insertReplacement(ul, li, true);
                return;
              }
              if (before === '1.') {
                const ol = document.createElement('ol');
                const li = document.createElement('li');
                li.textContent = after || '\u200B';
                ol.appendChild(li);
                insertReplacement(ol, li, true);
                return;
              }
              if (before === '>') {
                const bq = document.createElement('blockquote');
                const p = document.createElement('p');
                p.textContent = after || '\u200B';
                bq.appendChild(p);
                insertReplacement(bq, p, true);
                return;
              }
              if (before === '---') {
                const hr = document.createElement('hr');
                const p = document.createElement('p');
                p.innerHTML = after || '<br />';
                if (replaceTarget) {
                  replaceTarget.replaceWith(hr);
                  hr.after(p);
                } else {
                  textNode.data = '';
                  visualEl.appendChild(hr);
                  visualEl.appendChild(p);
                }
                placeCaretInside(p, false);
                syncVisualToMarkdown();
                return;
              }
            }
          }
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && visualEl) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const node = sel.anchorNode;
        const el = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
        const li = el?.closest('li');
        const ul = li?.closest('ul[data-checklist="true"]');
        if (li && ul && visualEl.contains(ul)) {
          e.preventDefault();
          const span = li.querySelector('span');
          const text = (span?.textContent ?? li.textContent ?? '').replace(/\u200B/g, '').trim();
          if (text === '') {
            const p = document.createElement('p');
            p.innerHTML = '<br />';
            ul.after(p);
            li.remove();
            if (ul.children.length === 0) ul.remove();
            placeCaretInside(p, false);
          } else {
            const nextLi = createChecklistItem('');
            li.after(nextLi);
            const nextSpan = nextLi.querySelector('span');
            if (nextSpan) placeCaretInChecklistSpan(nextSpan);
          }
          syncVisualToMarkdown();
        }
      }
    }
  }

  function handleMarkdownKeydown(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        openLinkDialog();
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        toggleBold();
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        toggleItalic();
        return;
      }
      if (key === 'e') {
        e.preventDefault();
        toggleInlineCode();
        return;
      }
      if (key === 'h' && e.shiftKey) {
        e.preventDefault();
        toggleHighlight();
        return;
      }
      if (key === 'x' && e.shiftKey) {
        e.preventDefault();
        toggleStrike();
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && markdownEl) {
      const start = markdownEl.selectionStart;
      const end = markdownEl.selectionEnd;
      if (start !== end) return;
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const currentLine = value.slice(lineStart, start);

      const checkMatch = /^(\s*[-*]\s+)\[[ xX]\]\s+(.*)$/.exec(currentLine);
      if (checkMatch) {
        e.preventDefault();
        if (checkMatch[2].trim() === '') {
          const next = value.slice(0, lineStart) + value.slice(start);
          onchange(next);
          tick().then(() => markdownEl?.setSelectionRange(lineStart, lineStart));
        } else {
          const insert = `\n${checkMatch[1]}[ ] `;
          const next = value.slice(0, start) + insert + value.slice(start);
          onchange(next);
          const pos = start + insert.length;
          tick().then(() => markdownEl?.setSelectionRange(pos, pos));
        }
        return;
      }

      const bulletMatch = /^(\s*[-*]\s+)(.*)$/.exec(currentLine);
      if (bulletMatch) {
        e.preventDefault();
        if (bulletMatch[2].trim() === '') {
          const next = value.slice(0, lineStart) + value.slice(start);
          onchange(next);
          tick().then(() => markdownEl?.setSelectionRange(lineStart, lineStart));
        } else {
          const insert = `\n${bulletMatch[1]}`;
          const next = value.slice(0, start) + insert + value.slice(start);
          onchange(next);
          const pos = start + insert.length;
          tick().then(() => markdownEl?.setSelectionRange(pos, pos));
        }
      }
    }
  }
</script>

<svelte:window
  onclick={(e) => {
    const target = e.target as HTMLElement | null;
    if (insertMenuOpen && !target?.closest('.insert-menu-wrap')) {
      insertMenuOpen = false;
    }
    if (slashOpen && !slashMenuEl?.contains(target)) {
      slashOpen = false;
    }
  }}
  onkeydown={(e) => {
    if (insertMenuOpen && e.key === 'Escape') {
      insertMenuOpen = false;
    }
  }}
/>

<div class="dual-editor" class:compact>
  <div class="editor-topbar">
    <div class="mode-tabs" role="tablist" aria-label="Editor mode">
      <span class="tab-glider" class:right={mode === 'markdown'} aria-hidden="true"></span>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'visual'}
        class:active={mode === 'visual'}
        onclick={() => switchMode('visual')}
      >
        {i18n.t('modeVisual')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'markdown'}
        class:active={mode === 'markdown'}
        onclick={() => switchMode('markdown')}
      >
        {i18n.t('modeMarkdown')}
      </button>
    </div>

    {#if !compact && task}
      {#if mode === 'visual'}
        <div class="preview-toggle">
          <span>{i18n.t('cardPreview')}</span>
          <ToggleSwitch
            checked={showVisualCardPreview}
            ariaLabel={i18n.t('cardPreview')}
            onchange={(v) => (showVisualCardPreview = v)}
          />
        </div>
      {:else}
        <div class="mode-tabs" role="tablist" aria-label="Preview mode">
          <span class="tab-glider" class:right={mdPreviewTab === 'card'} aria-hidden="true"></span>
          <button
            type="button"
            role="tab"
            aria-selected={mdPreviewTab === 'live'}
            class:active={mdPreviewTab === 'live'}
            onclick={() => (mdPreviewTab = 'live')}
          >
            {i18n.t('livePreview')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mdPreviewTab === 'card'}
            class:active={mdPreviewTab === 'card'}
            onclick={() => (mdPreviewTab = 'card')}
          >
            {i18n.t('cardPreview')}
          </button>
        </div>
      {/if}
    {/if}
  </div>

  <div class="toolbar" role="toolbar" aria-label="Formatting">
    <button type="button" title={i18n.t('heading1')} onmousedown={(e) => e.preventDefault()} onclick={() => toggleHeading(1)}>
      H1
    </button>
    <button type="button" title={i18n.t('heading2')} onmousedown={(e) => e.preventDefault()} onclick={() => toggleHeading(2)}>
      H2
    </button>
    <button type="button" title={i18n.t('heading3')} onmousedown={(e) => e.preventDefault()} onclick={() => toggleHeading(3)}>
      H3
    </button>
    <span class="divider"></span>
    <button type="button" title={`${i18n.t('bold')} (Ctrl+B)`} onmousedown={(e) => e.preventDefault()} onclick={toggleBold}>
      <strong>B</strong>
    </button>
    <button type="button" title={`${i18n.t('italic')} (Ctrl+I)`} onmousedown={(e) => e.preventDefault()} onclick={toggleItalic}>
      <em>I</em>
    </button>
    <button type="button" title={`${i18n.t('strikethrough')} (Ctrl+Shift+X)`} onmousedown={(e) => e.preventDefault()} onclick={toggleStrike}>
      <del>S</del>
    </button>
    <button type="button" class="code-btn" title={`${i18n.t('inlineCode')} (Ctrl+E)`} onmousedown={(e) => e.preventDefault()} onclick={toggleInlineCode}>
      &lt;/&gt;
    </button>

    <div class="marker-group">
      <button
        type="button"
        class="marker-btn"
        style="color: {markerDisplayColor}"
        title={i18n.t('markerTooltip')}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => toggleHighlight(markerColor)}
      >
        {i18n.t('marker')}
      </button>
      <div class="marker-swatches" role="group" aria-label={i18n.t('markerColorTooltip')}>
        {#each HIGHLIGHT_PRESETS as hc}
          <button
            type="button"
            class="marker-dot"
            class:active={markerColor === hc}
            style="background: {MARKER_SWATCH[hc]}"
            title={`${i18n.t('marker')} (${hc})`}
            aria-label={`${i18n.t('marker')} ${hc}`}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => toggleHighlight(hc)}
          ></button>
        {/each}
        <ColorPopover
          size="sm"
          value={isCustomMarker ? markerColor : customMarkerColor}
          active={isCustomMarker}
          onchange={(hex) => {
            customMarkerColor = hex;
            toggleHighlight(hex as `#${string}`);
          }}
        />
      </div>
    </div>

    <span class="divider"></span>
    <button type="button" title={i18n.t('linkTooltip')} onmousedown={(e) => e.preventDefault()} onclick={openLinkDialog}>
      {compact ? i18n.t('link') : i18n.t('linkShortcut')}
    </button>

    <div class="insert-menu-wrap">
      <button
        type="button"
        class="insert-menu-trigger"
        class:open={insertMenuOpen}
        title={i18n.t('insertMenuTooltip')}
        aria-haspopup="menu"
        aria-expanded={insertMenuOpen}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => (insertMenuOpen = !insertMenuOpen)}
      >
        <span>{i18n.t('insertMenu')}</span>
        <svg class="chev" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      {#if insertMenuOpen}
        <div class="insert-dropdown" role="menu">
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertChecklist(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="11" rx="2.2" stroke="currentColor" stroke-width="1.4" />
              <path d="M5 8.2L7 10.2L11 5.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>{i18n.t('checklist')}</span>
          </button>
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertBulletList(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="3.2" cy="4.2" r="1.1" fill="currentColor" />
              <circle cx="3.2" cy="8" r="1.1" fill="currentColor" />
              <circle cx="3.2" cy="11.8" r="1.1" fill="currentColor" />
              <path d="M6.2 4.2h7.3M6.2 8h7.3M6.2 11.8h7.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
            <span>{i18n.t('bulletList')}</span>
          </button>
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertNumberedList(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 4.8V3.2L1.8 3.6M2 8.5h1.5M2 12h1.5M6.2 4.2h7.3M6.2 8h7.3M6.2 11.8h7.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
            <span>{i18n.t('numberedList')}</span>
          </button>
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertCollapsible(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4.5 5.5L8 9L11.5 5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M3 11.5h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
            <span>{i18n.t('collapsible')}</span>
          </button>
          <div class="menu-sep"></div>
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertTable(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="11" rx="1.8" stroke="currentColor" stroke-width="1.35" />
              <path d="M2 6.2h12M7.5 2.5v11" stroke="currentColor" stroke-width="1.3" />
            </svg>
            <span>{i18n.t('table')}</span>
          </button>
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertCodeBlock(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>{i18n.t('codeBlock')}</span>
          </button>
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertBlockquote(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 3.5v9M6.2 5.2h7M6.2 8h5.5M6.2 10.8h6.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
            <span>{i18n.t('blockquote')}</span>
          </button>
          <button type="button" role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => { insertMenuOpen = false; insertDivider(); }}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 8h11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
            <span>{i18n.t('dividerLine')}</span>
          </button>
        </div>
      {/if}
    </div>

    {#if hasCheckedItems}
      <button
        type="button"
        class="reset-cl-btn"
        title={i18n.t('resetChecklist')}
        aria-label={i18n.t('resetChecklist')}
        onmousedown={(e) => e.preventDefault()}
        onclick={handleResetChecklist}
      >
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M3 8a5 5 0 1 1 1.4 3.5M3 4.5V8h3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    {/if}
  </div>

  <!-- Contextual Visual Table Controls (only shown when cursor is inside a table) -->
  {#if mode === 'visual' && activeTable}
    <div class="table-context-bar" role="toolbar" aria-label={i18n.t('table')}>
      <span class="table-ctx-label">{i18n.t('table')}:</span>
      <button type="button" onmousedown={(e) => e.preventDefault()} onclick={tableAddRow}>
        {i18n.t('tableAddRow')}
      </button>
      <button type="button" onmousedown={(e) => e.preventDefault()} onclick={tableAddCol}>
        {i18n.t('tableAddCol')}
      </button>
      <button type="button" onmousedown={(e) => e.preventDefault()} onclick={tableRemoveRow}>
        {i18n.t('tableDelRow')}
      </button>
      <button type="button" onmousedown={(e) => e.preventDefault()} onclick={tableRemoveCol}>
        {i18n.t('tableDelCol')}
      </button>
    </div>
  {/if}

  {#if linkModalOpen}
    <form class="link-popover" onsubmit={applyLink}>
      <div class="link-fields">
        <input
          type="text"
          placeholder={i18n.t('linkTextPlaceholder')}
          bind:value={linkText}
          aria-label={i18n.t('linkTextPlaceholder')}
        />
        <input type="url" placeholder="https://..." bind:value={linkUrl} aria-label="URL" />
      </div>
      {#if linkError}
        <p class="link-error">{linkError}</p>
      {/if}
      <div class="link-actions">
        {#if editingAnchor}
          <button type="button" class="btn-danger push-left" onclick={removeLink}>
            {i18n.t('removeLink')}
          </button>
        {/if}
        <button type="button" class="btn-neutral" onclick={() => (linkModalOpen = false)}>
          {i18n.t('cancel')}
        </button>
        <button type="submit" class="btn-accent">{i18n.t('apply')}</button>
      </div>
    </form>
  {/if}

  {#if mode === 'visual'}
    <div class="editor-grid" class:with-card-preview={!compact && task && showVisualCardPreview}>
      <div
        bind:this={visualEl}
        class="visual-surface prose"
        contenteditable="true"
        role="textbox"
        tabindex="0"
        aria-multiline="true"
        aria-label={i18n.t('modeVisual')}
        oninput={() => {
          syncVisualToMarkdown();
          detectSlashTrigger();
        }}
        onclick={handleVisualClick}
        onkeyup={() => {
          refreshActiveTable();
          detectSlashTrigger();
        }}
        onkeydown={handleVisualKeydown}
        onpaste={handleVisualPaste}
      ></div>

      {#if !compact && task && showVisualCardPreview}
        <aside class="card-preview-pane" aria-label={i18n.t('cardPreview')}>
          <div class="preview-card-frame">
            <div class="preview-title">
              {task.title || i18n.t('unnamedTask')}
            </div>
            <div class="preview-meta">
              <DueDateChip dueDate={task.dueDate} completed={task.completed} {timezone} compact />
              {#if task.printerName}
                <span class="preview-chip">{task.printerName}</span>
              {/if}
            </div>
            {#if value.trim()}
              <div class="preview-desc prose compact">
                {@html renderedHtml}
              </div>
            {/if}
          </div>
        </aside>
      {/if}
    </div>
  {:else if compact}
    <textarea
      bind:this={markdownEl}
      class="markdown-textarea compact-ta"
      value={value}
      oninput={(e) => onchange((e.currentTarget as HTMLTextAreaElement).value)}
      onkeydown={handleMarkdownKeydown}
      onpaste={handleMarkdownPaste}
      placeholder={i18n.t('markdownPlaceholder')}
      aria-label={i18n.t('modeMarkdown')}
    ></textarea>
  {:else}
    <div class="markdown-split" class:card-preview-layout={mdPreviewTab === 'card'}>
      <textarea
        bind:this={markdownEl}
        class="markdown-textarea"
        value={value}
        oninput={(e) => onchange((e.currentTarget as HTMLTextAreaElement).value)}
        onkeydown={handleMarkdownKeydown}
        onpaste={handleMarkdownPaste}
        placeholder={i18n.t('markdownPlaceholder')}
        aria-label={i18n.t('modeMarkdown')}
      ></textarea>

      {#if mdPreviewTab === 'live'}
        <div class="markdown-live-preview">
          <div class="pane-label">{i18n.t('livePreview')}</div>
          <div class="prose">
            {@html renderedHtml}
          </div>
        </div>
      {:else if task}
        <aside class="card-preview-pane" aria-label={i18n.t('cardPreview')}>
          <div class="preview-card-frame">
            <div class="preview-title">
              {task.title || i18n.t('unnamedTask')}
            </div>
            <div class="preview-meta">
              <DueDateChip dueDate={task.dueDate} completed={task.completed} {timezone} compact />
              {#if task.printerName}
                <span class="preview-chip">{task.printerName}</span>
              {/if}
            </div>
            {#if value.trim()}
              <div class="preview-desc prose compact">
                {@html renderedHtml}
              </div>
            {/if}
          </div>
        </aside>
      {/if}
    </div>
  {/if}
</div>

<!-- Notion-style Slash Menu Popover -->
{#if slashOpen && filteredSlashCommands.length > 0}
  <div
    bind:this={slashMenuEl}
    use:portal={visualEl}
    class="slash-popover"
    role="listbox"
    aria-label={i18n.t('slashHint')}
    style={slashStyle}
  >
    <div class="slash-header">{i18n.t('slashHint')}</div>
    {#each filteredSlashCommands as cmd, idx (cmd.id)}
      <button
        type="button"
        role="option"
        aria-selected={idx === slashIndex}
        class="slash-item"
        class:active={idx === slashIndex}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => executeSlashCommand(cmd)}
      >
        {cmd.label}
      </button>
    {/each}
  </div>
{/if}

<style>
  .dual-editor {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    flex: 1;
    min-height: 0;
  }

  .editor-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .mode-tabs {
    position: relative;
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    background: var(--muted, #101013);
    border: 1px solid var(--border, #2a2a32);
    border-radius: 0.5rem;
    padding: 0.18rem;
  }
  .tab-glider {
    position: absolute;
    top: 0.18rem;
    bottom: 0.18rem;
    left: 0.18rem;
    width: calc(50% - 0.18rem);
    border-radius: 0.36rem;
    background: color-mix(in srgb, var(--primary, #fa6831) 18%, var(--card, #272730));
    border: 1px solid color-mix(in srgb, var(--primary, #fa6831) 60%, transparent);
    box-sizing: border-box;
    pointer-events: none;
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .tab-glider.right {
    transform: translateX(100%);
  }
  .mode-tabs button {
    position: relative;
    z-index: 1;
    background: transparent;
    border: 1px solid transparent;
    color: var(--muted-foreground, #a1a1aa);
    padding: 0.32rem 0.85rem;
    border-radius: 0.36rem;
    font-size: 0.84rem;
    cursor: pointer;
    white-space: nowrap;
    transition: color 140ms ease;
  }
  .mode-tabs button:hover:not(.active) {
    color: var(--foreground, #f4f4f5);
  }
  .mode-tabs button.active {
    color: var(--foreground, #ffffff);
    font-weight: 600;
  }
  .preview-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.84rem;
    color: var(--foreground, #d4d4d8);
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 0.18rem;
    flex-wrap: wrap;
    padding: 0.32rem 0.45rem;
    background: var(--muted, #121216);
    border: 1px solid var(--border, #27272f);
    border-radius: 0.5rem;
  }
  .toolbar button {
    background: transparent;
    border: 1px solid transparent;
    color: var(--foreground, #d4d4d8);
    padding: 0.28rem 0.52rem;
    border-radius: 0.36rem;
    font-size: 0.83rem;
    cursor: pointer;
  }
  .toolbar button:hover {
    background: var(--card, #22222a);
    border-color: var(--border, #343440);
  }
  .toolbar .code-btn {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.78rem;
  }
  .marker-group {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding-right: 0.18rem;
  }
  .toolbar .marker-btn {
    font-weight: 600;
  }
  .marker-swatches {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0 0.12rem;
  }
  .toolbar .marker-dot {
    width: 14px;
    height: 14px;
    padding: 0;
    border-radius: 50%;
    border: none;
    cursor: pointer;
    opacity: 0.72;
    overflow: hidden;
    flex-shrink: 0;
    transition: transform 0.1s ease, opacity 0.1s ease, box-shadow 0.1s ease;
  }
  .toolbar .marker-dot:hover {
    opacity: 1;
    transform: scale(1.12);
    border-color: transparent;
  }
  .toolbar .marker-dot.active {
    opacity: 1;
    box-shadow: 0 0 0 1.5px var(--card, #18181b), 0 0 0 2.6px var(--foreground, #ffffff);
  }
  .divider {
    width: 1px;
    height: 1.05rem;
    background: var(--border, #2c2c35);
    margin: 0 0.14rem;
  }

  .insert-menu-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  .toolbar .insert-menu-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  .toolbar .insert-menu-trigger svg {
    width: 13px;
    height: 13px;
    flex-shrink: 0;
  }
  .toolbar .insert-menu-trigger .chev {
    width: 11px;
    height: 11px;
    opacity: 0.7;
    transition: transform 0.12s ease;
  }
  .toolbar .insert-menu-trigger.open .chev {
    transform: rotate(180deg);
  }
  .insert-dropdown {
    position: absolute;
    top: calc(100% + 0.35rem);
    left: 0;
    z-index: 40;
    min-width: 168px;
    padding: 0.28rem;
    background: var(--popover, var(--card, #1c1c22));
    border: 1px solid var(--border, #353540);
    border-radius: 0.55rem;
    box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    transform-origin: top left;
    animation: menu-pop-in 145ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes menu-pop-in {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  .menu-sep {
    height: 1px;
    background: var(--border, rgba(128, 128, 128, 0.22));
    margin: 0.2rem 0.3rem;
  }
  .toolbar .insert-dropdown button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.52rem;
    padding: 0.42rem 0.6rem;
    text-align: left;
    border-radius: 0.36rem;
    font-size: 0.84rem;
    border-color: transparent;
  }
  .toolbar .insert-dropdown button:hover {
    background: color-mix(in srgb, var(--foreground, #ffffff) 10%, transparent);
    border-color: transparent;
    color: var(--foreground, #ffffff);
  }
  .toolbar .insert-dropdown button svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    opacity: 0.82;
  }
  .toolbar .reset-cl-btn {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--muted-foreground, #a1a1aa);
    padding: 0.3rem 0.45rem;
  }
  .toolbar .reset-cl-btn svg {
    width: 14px;
    height: 14px;
  }

  .table-context-bar {
    display: flex;
    align-items: center;
    gap: 0.32rem;
    flex-wrap: wrap;
    padding: 0.26rem 0.5rem;
    background: color-mix(in srgb, var(--primary, #fa6831) 8%, var(--muted, #121216));
    border: 1px solid color-mix(in srgb, var(--primary, #fa6831) 30%, var(--border, #27272f));
    border-radius: 0.45rem;
    font-size: 0.78rem;
  }
  .table-ctx-label {
    color: var(--muted-foreground, #a1a1aa);
    font-weight: 600;
    margin-right: 0.15rem;
  }
  .table-context-bar button {
    background: var(--card, rgba(128, 128, 128, 0.14));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    color: var(--foreground, #f4f4f5);
    border-radius: 0.34rem;
    padding: 0.2rem 0.5rem;
    font-size: 0.78rem;
    cursor: pointer;
  }
  .table-context-bar button:hover {
    border-color: var(--primary, #fa6831);
  }

  .link-popover {
    background: var(--popover, var(--card, #1c1c22));
    border: 1px solid var(--border, #353540);
    border-radius: 0.5rem;
    padding: 0.7rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .link-fields {
    display: grid;
    grid-template-columns: 1fr 1.4fr;
    gap: 0.45rem;
  }
  .link-fields input {
    background: var(--background, #101013);
    border: 1px solid var(--border, #2f2f38);
    border-radius: 0.4rem;
    padding: 0.42rem 0.6rem;
    color: var(--foreground, #f4f4f5);
    font-size: 0.86rem;
  }
  .link-error {
    margin: 0;
    color: var(--destructive-text, #ef4444);
    font-size: 0.8rem;
  }
  .link-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.45rem;
  }
  .push-left {
    margin-right: auto;
  }
  .btn-accent {
    background: var(--primary, #fa6831);
    color: var(--primary-foreground, #ffffff);
    border: none;
    border-radius: 0.4rem;
    padding: 0.38rem 0.82rem;
    font-size: 0.84rem;
    font-weight: 500;
    cursor: pointer;
  }
  .btn-danger {
    background: var(--destructive-surface, rgba(239, 68, 68, 0.2));
    color: var(--destructive-text, #ef4444);
    border: 1px solid rgba(239, 68, 68, 0.4);
    border-radius: 0.4rem;
    padding: 0.38rem 0.75rem;
    font-size: 0.84rem;
    cursor: pointer;
  }
  .btn-neutral {
    background: var(--muted, #25252d);
    color: var(--foreground, #d4d4d8);
    border: 1px solid var(--border, #34343e);
    border-radius: 0.4rem;
    padding: 0.38rem 0.75rem;
    font-size: 0.84rem;
    cursor: pointer;
  }

  .slash-popover {
    position: fixed;
    z-index: 10160;
    pointer-events: auto;
    max-height: 250px;
    overflow-y: auto;
    scrollbar-width: none;
    padding: 0.3rem;
    background: var(--popover, var(--card, #1c1c22));
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #353540);
    border-radius: 0.55rem;
    box-shadow: 0 14px 34px rgba(0, 0, 0, 0.48);
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    transform-origin: top left;
    animation: menu-pop-in 140ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  @media (prefers-reduced-motion: reduce) {
    .tab-glider {
      transition: none;
    }
    .insert-dropdown,
    .slash-popover {
      animation: none;
    }
  }
  :global([data-tasks-no-motion='true']) .tab-glider {
    transition: none;
  }
  :global([data-tasks-no-motion='true']) .insert-dropdown,
  :global([data-tasks-no-motion='true']) .slash-popover {
    animation: none;
  }
  .slash-popover::-webkit-scrollbar {
    display: none;
  }
  .slash-header {
    font-size: 0.72rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted-foreground, #8e8e98);
    padding: 0.25rem 0.5rem 0.3rem;
  }
  .slash-item {
    background: transparent;
    border: none;
    color: inherit;
    padding: 0.4rem 0.55rem;
    border-radius: 0.36rem;
    font-size: 0.84rem;
    text-align: left;
    cursor: pointer;
  }
  .slash-item:hover,
  .slash-item.active {
    background: color-mix(in srgb, var(--primary, #fa6831) 18%, transparent);
    color: var(--foreground, #ffffff);
  }

  .editor-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.85rem;
    flex: 1;
    min-height: 360px;
  }
  .editor-grid.with-card-preview {
    grid-template-columns: minmax(0, 1fr) 290px;
  }

  .visual-surface {
    height: 100%;
    min-height: 360px;
    max-height: calc(100vh - 340px);
    box-sizing: border-box;
    padding: 0.95rem 1.05rem;
    background: var(--background, #101013);
    border: 1px solid var(--border, #27272f);
    border-radius: 0.55rem;
    color: var(--foreground, #f4f4f5);
    outline: none;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .visual-surface::-webkit-scrollbar,
  .markdown-textarea::-webkit-scrollbar,
  .markdown-live-preview::-webkit-scrollbar {
    display: none;
  }
  .dual-editor.compact .editor-grid {
    min-height: 300px;
  }
  .dual-editor.compact .visual-surface {
    height: 300px;
    min-height: 300px;
    max-height: 300px;
    box-sizing: border-box;
  }
  .visual-surface:focus {
    border-color: var(--primary, #fa6831);
  }

  .markdown-split {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.85rem;
    flex: 1;
    min-height: 360px;
  }
  .markdown-split.card-preview-layout {
    grid-template-columns: minmax(0, 1fr) 290px;
  }
  .markdown-textarea {
    height: 100%;
    min-height: 360px;
    max-height: calc(100vh - 340px);
    resize: none;
    padding: 0.9rem;
    background: var(--background, #101013);
    border: 1px solid var(--border, #27272f);
    border-radius: 0.55rem;
    color: var(--foreground, #f4f4f5);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.9rem;
    line-height: 1.55;
    width: 100%;
    box-sizing: border-box;
    scrollbar-width: none;
  }
  .markdown-textarea.compact-ta {
    height: 300px;
    min-height: 300px;
    max-height: 300px;
    resize: none;
    box-sizing: border-box;
  }
  .markdown-textarea:focus {
    outline: none;
    border-color: var(--primary, #fa6831);
  }
  .markdown-live-preview {
    height: 100%;
    min-height: 360px;
    max-height: calc(100vh - 340px);
    box-sizing: border-box;
    padding: 0.9rem 1rem;
    background: var(--background, #131317);
    border: 1px solid var(--border, #27272f);
    border-radius: 0.55rem;
    overflow: auto;
    scrollbar-width: none;
  }

  .pane-label {
    font-size: 0.76rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted-foreground, #a1a1aa);
    margin-bottom: 0.5rem;
  }

  .card-preview-pane {
    display: flex;
    flex-direction: column;
  }
  .preview-card-frame {
    width: 100%;
    max-width: 290px;
    padding: 0.85rem;
    background: var(--card, #161619);
    border: 1px solid var(--border, #27272f);
    border-radius: 0.6rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .preview-title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--foreground, #f4f4f5);
  }
  .preview-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .preview-chip {
    font-size: 0.74rem;
    padding: 0.1rem 0.45rem;
    border-radius: 0.35rem;
    background: var(--muted, #272730);
    color: var(--foreground, #d4d4d8);
  }

  .prose :global(h1) {
    font-size: 1.35rem;
    margin: 0.25rem 0 0.5rem;
  }
  .prose :global(h2) {
    font-size: 1.15rem;
    margin: 0.25rem 0 0.45rem;
  }
  .prose :global(h3) {
    font-size: 1.02rem;
    font-weight: 600;
    margin: 0.25rem 0 0.4rem;
  }
  .prose :global(p) {
    margin: 0.35rem 0;
    font-size: 0.96rem;
    line-height: 1.6;
  }
  .prose.compact :global(p),
  .prose.compact :global(li) {
    font-size: 0.86rem;
  }
  .prose :global(del) {
    text-decoration: line-through;
    opacity: 0.7;
  }
  .prose :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.85em;
    padding: 0.1rem 0.34rem;
    border-radius: 0.3rem;
    background: var(--muted, rgba(128, 128, 128, 0.18));
    color: var(--foreground, #f4f4f5);
  }
  .prose :global(pre) {
    margin: 0.5rem 0;
    padding: 0.7rem 0.85rem;
    border-radius: 0.5rem;
    background: var(--muted, rgba(128, 128, 128, 0.14));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
    overflow-x: auto;
  }
  .prose :global(pre code) {
    padding: 0;
    background: transparent;
    font-size: 0.84rem;
    line-height: 1.5;
  }
  .prose :global(blockquote) {
    margin: 0.5rem 0;
    padding: 0.45rem 0.8rem;
    border-left: 3px solid var(--primary, #fa6831);
    background: color-mix(in srgb, var(--primary, #fa6831) 8%, transparent);
    border-radius: 0 0.45rem 0.45rem 0;
  }
  .prose :global(blockquote p) {
    margin: 0.15rem 0;
  }
  .prose :global(hr) {
    border: none;
    border-top: 1px solid var(--border, rgba(128, 128, 128, 0.3));
    margin: 0.75rem 0;
  }
  .prose :global(ul:not([data-checklist='true'])) {
    list-style: disc;
    padding-left: 1.35rem;
    margin: 0.35rem 0;
  }
  .prose :global(ol) {
    list-style: decimal;
    padding-left: 1.4rem;
    margin: 0.35rem 0;
  }
  .prose :global(details) {
    border: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    border-radius: 0.48rem;
    padding: 0.45rem 0.7rem;
    margin: 0.45rem 0;
    background: var(--muted, rgba(128, 128, 128, 0.08));
  }
  .prose :global(summary) {
    cursor: pointer;
    font-weight: 500;
    user-select: none;
  }
  .prose :global(.details-body) {
    padding-top: 0.4rem;
  }
  .prose :global(mark) {
    background: rgba(234, 179, 8, 0.3);
    color: inherit;
    padding: 0.06rem 0.28rem;
    border-radius: 0.25rem;
  }
  .prose :global(mark[data-task-highlight='green']) {
    background: rgba(34, 197, 94, 0.28);
  }
  .prose :global(mark[data-task-highlight='blue']) {
    background: rgba(59, 130, 246, 0.28);
  }
  .prose :global(mark[data-task-highlight='pink']) {
    background: rgba(236, 72, 153, 0.28);
  }
  .prose :global(mark[data-task-highlight='orange']) {
    background: rgba(250, 104, 49, 0.3);
  }
  .prose :global(mark[style*='--mark-color']) {
    background: color-mix(in srgb, var(--mark-color) 32%, transparent);
  }
  .prose :global(a) {
    color: var(--primary, #fa6831);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .prose :global(ul[data-checklist='true']) {
    list-style: none;
    padding-left: 0;
    margin: 0.4rem 0;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }
  .prose :global(ul[data-checklist='true'] li) {
    display: flex;
    align-items: center;
    gap: 0.58rem;
    font-size: 0.96rem;
    line-height: 1.5;
    transition: opacity 0.14s ease;
  }
  .prose :global(ul[data-checklist='true'] li:has(input:checked)),
  .prose :global(ul[data-checklist='true'] li[data-checked='true']) {
    opacity: 0.48;
  }
  .prose :global(ul[data-checklist='true'] li:has(input:checked) .cl-text),
  .prose :global(ul[data-checklist='true'] li[data-checked='true'] .cl-text) {
    text-decoration: line-through;
  }
  .prose :global(ul[data-checklist='true'] .cl-text) {
    flex: 1;
    min-width: 2rem;
    display: inline-block;
  }
  .prose :global(ul[data-checklist='true'] input[type='checkbox']) {
    appearance: none;
    -webkit-appearance: none;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    border: 1.5px solid var(--muted-foreground, #6b6b78);
    background: transparent;
    cursor: pointer;
    flex-shrink: 0;
    position: relative;
  }
  .prose :global(ul[data-checklist='true'] input[type='checkbox']:checked) {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
  }
  .prose :global(ul[data-checklist='true'] input[type='checkbox']:checked::after) {
    content: '';
    position: absolute;
    left: 4.5px;
    top: 1.5px;
    width: 4.5px;
    height: 9px;
    border: solid #ffffff;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
  }
  .prose :global(table) {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    margin: 0.55rem 0;
    font-size: 0.88rem;
    border: 1px solid var(--border, #2f2f38);
    border-radius: 0.52rem;
    overflow: hidden;
  }
  .prose :global(th),
  .prose :global(td) {
    border-right: 1px solid var(--border, #2f2f38);
    border-bottom: 1px solid var(--border, #2f2f38);
    padding: 0.4rem 0.65rem;
    text-align: left;
  }
  .prose :global(th:last-child),
  .prose :global(td:last-child) {
    border-right: none;
  }
  .prose :global(tbody tr:last-child td) {
    border-bottom: none;
  }
  .prose :global(th) {
    background: var(--muted, #1c1c22);
    font-weight: 600;
  }

  @media (max-width: 960px) {
    .editor-grid.with-card-preview,
    .markdown-split {
      grid-template-columns: 1fr;
    }
  }
</style>
