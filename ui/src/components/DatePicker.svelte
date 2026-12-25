<script lang="ts">
  import { i18n } from '../lib/i18n.svelte';
  import { portal } from '../lib/portal';

  interface Props {
    value: string;
    onchange: (ymd: string) => void;
    compact?: boolean;
    ariaLabel?: string;
  }

  let { value = '', onchange, compact = false, ariaLabel }: Props = $props();

  let open = $state(false);
  let openedUp = $state(false);
  let triggerEl = $state<HTMLButtonElement | null>(null);
  let menuEl = $state<HTMLDivElement | null>(null);
  let menuStyle = $state('');

  const today = new Date();
  let viewYear = $state(today.getFullYear());
  let viewMonth = $state(today.getMonth()); // 0..11

  const todayYmd = $derived(toYmd(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()));

  function toYmd(y: number, m: number, d: number): string {
    const mm = String(m + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return `${y}-${mm}-${dd}`;
  }

  function parseYmd(ymd: string): { y: number; m: number; d: number } | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd ?? '').trim());
    if (!m) return null;
    return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
  }

  const displayLabel = $derived.by(() => {
    const p = parseYmd(value);
    if (!p) return i18n.lang === 'en' ? 'No date' : 'Kein Datum';
    const dt = new Date(Date.UTC(p.y, p.m, p.d));
    return new Intl.DateTimeFormat(i18n.lang === 'en' ? 'en-US' : 'de-DE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(dt);
  });

  const monthTitle = $derived.by(() => {
    const dt = new Date(Date.UTC(viewYear, viewMonth, 1));
    return new Intl.DateTimeFormat(i18n.lang === 'en' ? 'en-US' : 'de-DE', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(dt);
  });

  const weekdays = $derived(
    i18n.lang === 'en'
      ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
      : ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
  );

  interface DayCell {
    ymd: string;
    day: number;
    inMonth: boolean;
  }

  const calendarCells = $derived.by<DayCell[]>(() => {
    const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstOfMonth.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const prevMonthLastDay = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();

    const cells: DayCell[] = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthLastDay - i;
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ ymd: toYmd(py, pm, d), day: d, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ ymd: toYmd(viewYear, viewMonth, d), day: d, inMonth: true });
    }
    const remaining = 42 - cells.length;
    const nm = viewMonth === 11 ? 0 : viewMonth + 1;
    const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
    for (let d = 1; d <= remaining; d++) {
      cells.push({ ymd: toYmd(ny, nm, d), day: d, inMonth: false });
    }
    return cells;
  });

  function positionMenu() {
    if (!triggerEl || typeof window === 'undefined') return;
    const rect = triggerEl.getBoundingClientRect();
    const width = 264;
    const height = 310;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < height && rect.top > spaceBelow;
    openedUp = openUp;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));

    if (openUp) {
      menuStyle = `bottom: ${window.innerHeight - rect.top + 6}px; left: ${left}px; width: ${width}px;`;
    } else {
      menuStyle = `top: ${rect.bottom + 6}px; left: ${left}px; width: ${width}px;`;
    }
  }

  function toggleOpen() {
    if (!open) {
      const parsed = parseYmd(value);
      if (parsed) {
        viewYear = parsed.y;
        viewMonth = parsed.m;
      } else {
        const now = new Date();
        viewYear = now.getFullYear();
        viewMonth = now.getMonth();
      }
      positionMenu();
      open = true;
    } else {
      open = false;
    }
  }

  function prevMonth() {
    if (viewMonth === 0) {
      viewMonth = 11;
      viewYear -= 1;
    } else {
      viewMonth -= 1;
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      viewMonth = 0;
      viewYear += 1;
    } else {
      viewMonth += 1;
    }
  }

  function pick(ymd: string) {
    open = false;
    onchange(ymd);
  }

  function pickOffset(days: number) {
    const dt = new Date();
    dt.setDate(dt.getDate() + days);
    pick(toYmd(dt.getFullYear(), dt.getMonth(), dt.getDate()));
  }
</script>

<svelte:window
  onclick={(e) => {
    if (!open) return;
    const target = e.target as Node | null;
    if (triggerEl?.contains(target) || menuEl?.contains(target)) return;
    open = false;
  }}
  onkeydown={(e) => {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      open = false;
    }
  }}
  onresize={() => {
    if (open) positionMenu();
  }}
/>

<button
  bind:this={triggerEl}
  type="button"
  class="date-trigger"
  class:compact
  class:open
  class:empty={!value}
  aria-haspopup="dialog"
  aria-expanded={open}
  aria-label={ariaLabel || i18n.t('dueDate')}
  onclick={toggleOpen}
>
  <span class="date-label">{displayLabel}</span>
  <svg class="cal-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" stroke-width="1.4" />
    <path d="M5 1.8V4M11 1.8V4M2.2 6.5H13.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
  </svg>
</button>

{#if open}
  <div
    bind:this={menuEl}
    use:portal={triggerEl}
    class="date-popover"
    class:origin-bottom={openedUp}
    role="dialog"
    aria-label={i18n.t('dueDate')}
    style={menuStyle}
  >
    <div class="cal-header">
      <button type="button" class="nav-btn" aria-label="Previous month" onclick={prevMonth}>
        <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M7.5 2.5L4 6L7.5 9.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <span class="month-title">{monthTitle}</span>
      <button type="button" class="nav-btn" aria-label="Next month" onclick={nextMonth}>
        <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M4.5 2.5L8 6L4.5 9.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>

    <div class="weekday-row">
      {#each weekdays as wd}
        <span>{wd}</span>
      {/each}
    </div>

    <div class="days-grid">
      {#each calendarCells as cell (cell.ymd)}
        <button
          type="button"
          class="day-btn"
          class:outside={!cell.inMonth}
          class:today={cell.ymd === todayYmd}
          class:selected={cell.ymd === value}
          onclick={() => pick(cell.ymd)}
        >
          {cell.day}
        </button>
      {/each}
    </div>

    <div class="cal-footer">
      <div class="quick-btns">
        <button type="button" class="foot-btn" onclick={() => pickOffset(0)}>
          {i18n.lang === 'en' ? 'Today' : 'Heute'}
        </button>
        <button type="button" class="foot-btn" onclick={() => pickOffset(1)}>
          {i18n.lang === 'en' ? 'Tomorrow' : 'Morgen'}
        </button>
      </div>
      {#if value}
        <button type="button" class="foot-btn clear" onclick={() => pick('')}>
          {i18n.t('delete')}
        </button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .date-trigger {
    width: 100%;
    height: 36px;
    box-sizing: border-box;
    padding: 0 0.7rem;
    border-radius: 0.5rem;
    background: var(--muted, rgba(128, 128, 128, 0.12));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
    color: var(--foreground, #f4f4f5);
    font-family: inherit;
    font-size: 0.88rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
    min-width: 0;
    transition: background 0.12s ease, border-color 0.12s ease;
  }
  .date-trigger.compact {
    height: 34px;
    padding: 0 0.6rem;
    font-size: 0.84rem;
  }
  .date-trigger.empty .date-label {
    color: var(--muted-foreground, #9b9ba6);
  }
  .date-trigger:hover {
    background: color-mix(in srgb, var(--muted, #272730) 75%, var(--foreground, #ffffff) 6%);
    border-color: color-mix(in srgb, var(--border, #3f3f46) 75%, var(--foreground, #ffffff) 20%);
  }
  .date-trigger.open {
    background: var(--popover, var(--card, #1c1c22));
    border-color: color-mix(in srgb, var(--border, #3f3f46) 65%, var(--foreground, #ffffff) 28%);
  }
  .date-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
  }
  .cal-icon {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    opacity: 0.75;
  }

  .date-popover {
    position: fixed;
    z-index: 10150;
    pointer-events: auto;
    padding: 0.7rem;
    background: var(--popover, var(--card, #1c1c22));
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #353540);
    border-radius: 0.65rem;
    box-shadow: 0 16px 38px rgba(0, 0, 0, 0.48);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    box-sizing: border-box;
    transform-origin: top left;
    animation: date-pop-down 150ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .date-popover.origin-bottom {
    transform-origin: bottom left;
    animation-name: date-pop-up;
  }
  @keyframes date-pop-down {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @keyframes date-pop-up {
    from {
      opacity: 0;
      transform: translateY(4px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .date-popover {
      animation: none;
    }
  }
  :global([data-tasks-no-motion='true']) .date-popover {
    animation: none;
  }
  .cal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .month-title {
    font-size: 0.88rem;
    font-weight: 600;
    text-transform: capitalize;
  }
  .nav-btn {
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 0.4rem;
    background: transparent;
    border: 1px solid transparent;
    color: var(--muted-foreground, #a1a1aa);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .nav-btn:hover {
    background: var(--muted, rgba(128, 128, 128, 0.16));
    color: var(--foreground, #ffffff);
  }
  .nav-btn svg {
    width: 12px;
    height: 12px;
  }

  .weekday-row {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    text-align: center;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--muted-foreground, #8e8e98);
    padding-bottom: 0.15rem;
  }
  .days-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 0.15rem;
  }
  .day-btn {
    height: 30px;
    border-radius: 0.4rem;
    border: 1px solid transparent;
    background: transparent;
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    font-size: 0.82rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .day-btn:hover {
    background: var(--muted, rgba(128, 128, 128, 0.18));
  }
  .day-btn.outside {
    opacity: 0.35;
  }
  .day-btn.today {
    border-color: var(--primary, #fa6831);
    color: var(--primary, #fa6831);
    font-weight: 600;
  }
  .day-btn.selected {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
    color: var(--primary-foreground, #ffffff);
    font-weight: 600;
  }

  .cal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--border, rgba(128, 128, 128, 0.2));
  }
  .quick-btns {
    display: flex;
    gap: 0.3rem;
  }
  .foot-btn {
    background: var(--muted, rgba(128, 128, 128, 0.14));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.22));
    color: var(--foreground, #e4e4e7);
    border-radius: 0.38rem;
    padding: 0.28rem 0.55rem;
    font-size: 0.78rem;
    cursor: pointer;
  }
  .foot-btn:hover {
    border-color: var(--primary, #fa6831);
  }
  .foot-btn.clear {
    background: transparent;
    border-color: transparent;
    color: var(--muted-foreground, #a1a1aa);
  }
  .foot-btn.clear:hover {
    color: var(--destructive-text, #ef4444);
  }
</style>
