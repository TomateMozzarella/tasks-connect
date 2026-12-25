<script lang="ts">
  import { portal } from '../lib/portal';

  export interface SelectOption {
    value: string;
    label: string;
  }

  interface Props {
    value: string;
    options: SelectOption[];
    onchange: (value: string) => void;
    ariaLabel?: string;
    compact?: boolean;
    fullWidth?: boolean;
  }

  let {
    value,
    options,
    onchange,
    ariaLabel,
    compact = false,
    fullWidth = true
  }: Props = $props();

  let open = $state(false);
  let openedUp = $state(false);
  let triggerEl = $state<HTMLButtonElement | null>(null);
  let menuEl = $state<HTMLDivElement | null>(null);
  let menuStyle = $state('');

  const selectedLabel = $derived(
    options.find((o) => o.value === value)?.label ?? options[0]?.label ?? ''
  );

  function positionMenu() {
    if (!triggerEl || typeof window === 'undefined') return;
    const rect = triggerEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(options.length * 36 + 16, 260);
    const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    openedUp = openUp;
    const width = rect.width;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));

    if (openUp) {
      menuStyle = `bottom: ${window.innerHeight - rect.top + 5}px; left: ${left}px; width: ${width}px;`;
    } else {
      menuStyle = `top: ${rect.bottom + 5}px; left: ${left}px; width: ${width}px;`;
    }
  }

  function toggleOpen() {
    if (!open) {
      positionMenu();
      open = true;
    } else {
      open = false;
    }
  }

  function selectOption(val: string) {
    open = false;
    if (val !== value) {
      onchange(val);
    }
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
  class="select-trigger"
  class:compact
  class:full-width={fullWidth}
  class:open
  aria-haspopup="listbox"
  aria-expanded={open}
  aria-label={ariaLabel}
  onclick={toggleOpen}
>
  <span class="trigger-label">{selectedLabel}</span>
  <svg class="chev" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M3 4.5L6 7.5L9 4.5"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</button>

{#if open}
  <div
    bind:this={menuEl}
    use:portal={triggerEl}
    class="select-popover"
    class:origin-bottom={openedUp}
    role="listbox"
    aria-label={ariaLabel}
    style={menuStyle}
  >
    {#each options as opt (opt.value)}
      <button
        type="button"
        role="option"
        aria-selected={opt.value === value}
        class="select-option"
        class:selected={opt.value === value}
        onpointerdown={(e) => e.stopPropagation()}
        onclick={(e) => {
          e.stopPropagation();
          selectOption(opt.value);
        }}
      >
        <span class="opt-label">{opt.label}</span>
        {#if opt.value === value}
          <svg class="check-icon" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path
              d="M3 7.3L5.8 10.1L11 4.3"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        {/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .select-trigger {
    height: 36px;
    min-height: 36px;
    flex-shrink: 0;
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
  .select-trigger.full-width {
    width: 100%;
  }
  .select-trigger.compact {
    height: 34px;
    min-height: 34px;
    padding: 0 0.6rem;
    font-size: 0.84rem;
  }
  .select-trigger:hover {
    background: color-mix(in srgb, var(--muted, #272730) 75%, var(--foreground, #ffffff) 6%);
    border-color: color-mix(in srgb, var(--border, #3f3f46) 75%, var(--foreground, #ffffff) 20%);
  }
  .select-trigger.open {
    background: var(--popover, var(--card, #1c1c22));
    border-color: color-mix(in srgb, var(--border, #3f3f46) 65%, var(--foreground, #ffffff) 28%);
  }
  .trigger-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
    flex: 1;
    min-width: 0;
  }
  .chev {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
    opacity: 0.72;
    transition: transform 0.14s ease;
  }
  .select-trigger.open .chev {
    transform: rotate(180deg);
  }

  .select-popover {
    position: fixed;
    z-index: 10150;
    pointer-events: auto;
    max-height: 250px;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
    padding: 0.3rem;
    background: var(--popover, var(--card, #1c1c22));
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #353540);
    border-radius: 0.55rem;
    box-shadow: 0 14px 34px rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
    box-sizing: border-box;
    transform-origin: top center;
    animation: pop-in-down 145ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .select-popover.origin-bottom {
    transform-origin: bottom center;
    animation-name: pop-in-up;
  }
  @keyframes pop-in-down {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @keyframes pop-in-up {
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
    .select-popover {
      animation: none;
    }
  }
  :global([data-tasks-no-motion='true']) .select-popover {
    animation: none;
  }
  .select-popover::-webkit-scrollbar {
    display: none;
  }
  .select-option {
    width: 100%;
    background: transparent;
    border: none;
    color: var(--popover-foreground, var(--foreground, #e4e4e7));
    padding: 0.44rem 0.62rem;
    border-radius: 0.38rem;
    font-family: inherit;
    font-size: 0.86rem;
    text-align: left;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    white-space: nowrap;
  }
  .select-option:hover {
    background: color-mix(in srgb, var(--foreground, #ffffff) 10%, transparent);
    color: var(--foreground, #ffffff);
  }
  .select-option.selected {
    background: color-mix(in srgb, var(--primary, #fa6831) 18%, transparent);
    color: var(--foreground, #ffffff);
    font-weight: 500;
  }
  .select-option.selected:hover {
    background: color-mix(in srgb, var(--primary, #fa6831) 24%, transparent);
  }
  .opt-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .check-icon {
    width: 14px;
    height: 14px;
    color: var(--primary, #fa6831);
    flex-shrink: 0;
  }
</style>
