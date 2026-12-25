import type { Priority } from './types';

export interface ImportedTaskInput {
  title: string;
  completed: boolean;
  pinned?: boolean;
  priority: Priority;
  dueDate?: string;
  printerName?: string;
  project?: string;
  descriptionMarkdown: string;
}

/**
 * Parses a Markdown file (either exported by Prusa Connect Tasks or a generic
 * Markdown checklist / heading document) into task creation payloads.
 */
export function parseMarkdownImport(markdown: string): ImportedTaskInput[] {
  const normalized = (markdown ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');

  // Format A: Exported Tasks format (`## [ ] Title` or `## [x] Title`)
  const hasH2Tasks = lines.some((l) => /^##\s+/.test(l));
  if (hasH2Tasks) {
    const out: ImportedTaskInput[] = [];
    let current: ImportedTaskInput | null = null;
    let bodyLines: string[] = [];

    const flush = () => {
      if (!current) return;
      current.descriptionMarkdown = bodyLines.join('\n').trim();
      out.push(current);
      current = null;
      bodyLines = [];
    };

    for (const line of lines) {
      const h2 = /^##\s+(?:\[([ xX])\]\s+)?(.+)$/.exec(line);
      if (h2) {
        flush();
        const completed = (h2[1] ?? '').toLowerCase() === 'x';
        let title = h2[2].trim();
        let pinned = false;
        if (title.endsWith('📌')) {
          pinned = true;
          title = title.replace(/📌$/, '').trim();
        }
        current = {
          title,
          completed,
          pinned,
          priority: 'medium',
          descriptionMarkdown: ''
        };
        continue;
      }

      if (!current) continue;

      // Optional exported metadata line: _Priorität: high · Fällig: 2026-12-20 · Drucker: MK4 · Projekt: Midea_
      const metaLine = /^_(.+)_$/.exec(line.trim());
      if (metaLine && bodyLines.every((b) => b.trim() === '')) {
        const parts = metaLine[1].split('·').map((s) => s.trim());
        let matchedMeta = false;
        for (const p of parts) {
          const prioM = /^(?:Priorität|Priority):\s*(low|medium|high)$/i.exec(p);
          if (prioM) {
            current.priority = prioM[1].toLowerCase() as Priority;
            matchedMeta = true;
            continue;
          }
          const dueM = /^(?:Fällig|Due):\s*(\d{4}-\d{2}-\d{2})$/i.exec(p);
          if (dueM) {
            current.dueDate = dueM[1];
            matchedMeta = true;
            continue;
          }
          const prM = /^(?:Drucker|Printer):\s*(.+)$/i.exec(p);
          if (prM) {
            current.printerName = prM[1].trim();
            matchedMeta = true;
            continue;
          }
          const projM = /^(?:Projekt|Project):\s*(.+)$/i.exec(p);
          if (projM) {
            current.project = projM[1].trim();
            matchedMeta = true;
          }
        }
        if (matchedMeta) continue;
      }

      bodyLines.push(line);
    }
    flush();
    return out.filter((t) => t.title.length > 0);
  }

  // Format B: Simple checklist / bullet list (`- [ ] Task` / `- Task`)
  const simpleTasks: ImportedTaskInput[] = [];
  for (const line of lines) {
    const cl = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line);
    if (cl) {
      simpleTasks.push({
        title: cl[2].trim(),
        completed: cl[1].toLowerCase() === 'x',
        priority: 'medium',
        descriptionMarkdown: ''
      });
      continue;
    }
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bullet) {
      simpleTasks.push({
        title: bullet[1].trim(),
        completed: false,
        priority: 'medium',
        descriptionMarkdown: ''
      });
    }
  }
  return simpleTasks;
}
