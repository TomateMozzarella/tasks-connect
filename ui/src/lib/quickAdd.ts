import { calendarDateInTimezone } from './dueDate';
import type { Priority } from './types';

export interface QuickAddResult {
  title: string;
  priority?: Priority;
  project?: string;
  dueDate?: string;
}

/**
 * Parses lightweight inline quick-add tokens from a task title:
 * - `#ProjectName` -> project
 * - `!hoch` / `!high` / `!!!` -> high priority
 * - `!mittel` / `!medium` / `!!` -> medium priority
 * - `!niedrig` / `!low` -> low priority
 * - `@heute` / `@today` -> today's YYYY-MM-DD in timezone
 * - `@morgen` / `@tomorrow` -> tomorrow's YYYY-MM-DD in timezone
 */
export function parseQuickAdd(
  rawInput: string,
  timezone = 'Europe/Berlin',
  now: Date = new Date()
): QuickAddResult {
  let text = (rawInput ?? '').trim();
  if (!text) return { title: '' };

  let priority: Priority | undefined;
  let project: string | undefined;
  let dueDate: string | undefined;

  const tokens = text.split(/\s+/);
  const kept: string[] = [];

  for (const tok of tokens) {
    const lower = tok.toLowerCase();

    if (lower === '!hoch' || lower === '!high' || tok === '!!!') {
      priority = 'high';
      continue;
    }
    if (lower === '!mittel' || lower === '!medium' || tok === '!!') {
      priority = 'medium';
      continue;
    }
    if (lower === '!niedrig' || lower === '!low') {
      priority = 'low';
      continue;
    }
    if (lower === '@heute' || lower === '@today') {
      dueDate = calendarDateInTimezone(now, timezone);
      continue;
    }
    if (lower === '@morgen' || lower === '@tomorrow') {
      const tomorrow = new Date(now.getTime() + 86_400_000);
      dueDate = calendarDateInTimezone(tomorrow, timezone);
      continue;
    }
    if (/^#[\p{L}\p{N}_-]{1,40}$/u.test(tok)) {
      project = tok.slice(1);
      continue;
    }

    kept.push(tok);
  }

  const cleanedTitle = kept.join(' ').trim();
  return {
    title: cleanedTitle || text,
    priority,
    project,
    dueDate
  };
}
