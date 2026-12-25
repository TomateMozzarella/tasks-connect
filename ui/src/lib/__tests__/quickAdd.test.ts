import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from '../quickAdd';

describe('parseQuickAdd', () => {
  const now = new Date('2026-12-25T12:00:00Z');

  it('extracts #project, !priority, and @due tokens cleanly', () => {
    const res = parseQuickAdd('Düse reinigen #Voron !hoch @morgen', 'Europe/Berlin', now);
    expect(res).toEqual({
      title: 'Düse reinigen',
      project: 'Voron',
      priority: 'high',
      dueDate: '2026-12-26'
    });
  });

  it('supports English tokens and @today', () => {
    const res = parseQuickAdd('Order PETG #Workshop !low @today', 'Europe/Berlin', now);
    expect(res).toEqual({
      title: 'Order PETG',
      project: 'Workshop',
      priority: 'low',
      dueDate: '2026-12-25'
    });
  });

  it('leaves normal titles untouched', () => {
    const res = parseQuickAdd('Druckbett mit IPA abwischen', 'Europe/Berlin', now);
    expect(res).toEqual({
      title: 'Druckbett mit IPA abwischen',
      project: undefined,
      priority: undefined,
      dueDate: undefined
    });
  });
});
