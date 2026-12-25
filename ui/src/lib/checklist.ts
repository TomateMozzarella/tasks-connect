import type { Subtask } from './types';

export interface ChecklistCount {
  done: number;
  total: number;
}

/**
 * Counts checklist items directly from Markdown (`- [ ]` / `- [x]`) plus any
 * legacy subtasks so every view shares one unified progress indicator.
 */
export function countChecklists(markdown: string, legacySubtasks: Subtask[] = []): ChecklistCount {
  let done = 0;
  let total = 0;
  const lines = (markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const m = /^\s*[-*]\s+\[([ xX])\]\s+/.exec(line);
    if (m) {
      total++;
      if (m[1].toLowerCase() === 'x') done++;
    }
  }
  for (const st of legacySubtasks ?? []) {
    total++;
    if (st.completed) done++;
  }
  return { done, total };
}
