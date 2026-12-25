import { describe, expect, it } from 'vitest';
import { getDueChip } from '../dueDate';

describe('getDueChip', () => {
  // 2026-12-13 12:00 UTC = 2026-12-13 13:00 Europe/Berlin
  const now = new Date('2026-12-13T12:00:00Z');

  it('returns neutral none when no due date is set', () => {
    const chip = getDueChip(undefined, false, 'Europe/Berlin', now);
    expect(chip.tone).toBe('none');
    expect(chip.label).toBe('');
  });

  it('returns orange "Heute" for today', () => {
    const chip = getDueChip('2026-12-13', false, 'Europe/Berlin', now);
    expect(chip.tone).toBe('today');
    expect(chip.label).toBe('Heute');
  });

  it('returns yellow "Morgen" and "In 3 Tagen" for the next 3 calendar days', () => {
    expect(getDueChip('2026-12-14', false, 'Europe/Berlin', now)).toMatchObject({
      tone: 'soon',
      label: 'Morgen'
    });
    expect(getDueChip('2026-12-16', false, 'Europe/Berlin', now)).toMatchObject({
      tone: 'soon',
      label: 'In 3 Tagen'
    });
  });

  it('returns gray "later" for > 3 days away', () => {
    const chip = getDueChip('2026-12-18', false, 'Europe/Berlin', now);
    expect(chip.tone).toBe('later');
    expect(chip.label).toContain('18');
  });

  it('returns red overdue with German relative text', () => {
    expect(getDueChip('2026-12-11', false, 'Europe/Berlin', now)).toMatchObject({
      tone: 'overdue',
      label: '2 Tage überfällig'
    });
    expect(getDueChip('2026-12-12', false, 'Europe/Berlin', now)).toMatchObject({
      tone: 'overdue',
      label: '1 Tag überfällig'
    });
  });

  it('suppresses active warning when task is completed', () => {
    const chip = getDueChip('2026-12-10', true, 'Europe/Berlin', now);
    expect(chip.tone).toBe('completed');
    expect(chip.label).not.toContain('überfällig');
  });

  it('respects configured timezone calendar-day boundaries', () => {
    // 2026-12-13 23:30 UTC is already 2026-12-14 00:30 in Europe/Berlin!
    const lateUtc = new Date('2026-12-13T23:30:00Z');
    expect(getDueChip('2026-12-14', false, 'Europe/Berlin', lateUtc).tone).toBe('today');
    expect(getDueChip('2026-12-14', false, 'UTC', lateUtc).tone).toBe('soon');
  });

  it('supports English labels when lang="en"', () => {
    expect(getDueChip('2026-12-13', false, 'Europe/Berlin', now, 'en').label).toBe('Today');
    expect(getDueChip('2026-12-14', false, 'Europe/Berlin', now, 'en').label).toBe('Tomorrow');
    expect(getDueChip('2026-12-15', false, 'Europe/Berlin', now, 'en').label).toBe('In 2 days');
    expect(getDueChip('2026-12-11', false, 'Europe/Berlin', now, 'en').label).toBe('2 days overdue');
    expect(getDueChip('2026-12-12', false, 'Europe/Berlin', now, 'en').label).toBe('1 day overdue');
  });
});
