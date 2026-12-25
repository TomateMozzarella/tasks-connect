export type DueTone = 'none' | 'completed' | 'later' | 'soon' | 'today' | 'overdue';

export interface DueChipInfo {
  tone: DueTone;
  label: string;
  diffDays: number | null;
}

/**
 * Returns the YYYY-MM-DD calendar date for a given Date in the specified IANA timezone.
 */
export function calendarDateInTimezone(date: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function parseYmdToUtcDayNumber(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function formatShortDate(ymd: string, lang: 'de' | 'en'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'de-DE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  }).format(dt);
}

/**
 * Computes the due-date chip tone and localized label using calendar days
 * in the configured timezone.
 *
 * Rules:
 * - No dueDate -> neutral ('none'), no chip.
 * - Completed task -> neutral ('completed'), no active warning.
 * - diff < 0 -> 'overdue' (red), e.g. "2 Tage überfällig" / "2 days overdue"
 * - diff === 0 -> 'today' (orange), "Heute" / "Today"
 * - 1 <= diff <= 3 -> 'soon' (yellow), "Morgen" / "Tomorrow" / "In 2 Tagen" / "In 2 days"
 * - diff > 3 -> 'later' (gray), e.g. "18. Dez." / "Dec 18"
 */
export function getDueChip(
  dueDate: string | undefined,
  completed: boolean,
  timezone = 'Europe/Berlin',
  now: Date = new Date(),
  lang: 'de' | 'en' = 'de'
): DueChipInfo {
  if (!dueDate || !dueDate.trim()) {
    return { tone: 'none', label: '', diffDays: null };
  }
  const targetDay = parseYmdToUtcDayNumber(dueDate);
  if (targetDay === null) {
    return { tone: 'none', label: '', diffDays: null };
  }

  if (completed) {
    return {
      tone: 'completed',
      label: formatShortDate(dueDate, lang),
      diffDays: null
    };
  }

  const todayYmd = calendarDateInTimezone(now, timezone);
  const todayDay = parseYmdToUtcDayNumber(todayYmd);
  if (todayDay === null) {
    return { tone: 'later', label: formatShortDate(dueDate, lang), diffDays: null };
  }

  const diff = targetDay - todayDay;
  if (diff < 0) {
    const overdueDays = Math.abs(diff);
    return {
      tone: 'overdue',
      label:
        lang === 'en'
          ? overdueDays === 1
            ? '1 day overdue'
            : `${overdueDays} days overdue`
          : overdueDays === 1
            ? '1 Tag überfällig'
            : `${overdueDays} Tage überfällig`,
      diffDays: diff
    };
  }
  if (diff === 0) {
    return { tone: 'today', label: lang === 'en' ? 'Today' : 'Heute', diffDays: 0 };
  }
  if (diff === 1) {
    return { tone: 'soon', label: lang === 'en' ? 'Tomorrow' : 'Morgen', diffDays: 1 };
  }
  if (diff <= 3) {
    return {
      tone: 'soon',
      label: lang === 'en' ? `In ${diff} days` : `In ${diff} Tagen`,
      diffDays: diff
    };
  }
  return {
    tone: 'later',
    label: formatShortDate(dueDate, lang),
    diffDays: diff
  };
}
