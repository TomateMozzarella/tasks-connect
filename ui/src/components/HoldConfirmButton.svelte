<script lang="ts">
  import { i18n } from '../lib/i18n.svelte';

  interface Props {
    label: string;
    holdLabel?: string;
    durationMs?: number;
    disabled?: boolean;
    fullWidth?: boolean;
    onconfirm: () => void | Promise<void>;
  }

  let {
    label,
    holdLabel,
    durationMs = 850,
    disabled = false,
    fullWidth = false,
    onconfirm
  }: Props = $props();

  let holding = $state(false);
  let busy = $state(false);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const activeHoldLabel = $derived(holdLabel || i18n.t('holdToConfirm'));

  function cancelHold() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    holding = false;
  }

  function startHold(e: PointerEvent) {
    if (disabled || busy || e.button !== 0) return;
    cancelHold();
    holding = true;
    timer = setTimeout(async () => {
      timer = null;
      holding = false;
      busy = true;
      try {
        await onconfirm();
      } finally {
        busy = false;
      }
    }, durationMs);
  }
</script>

<button
  type="button"
  class="hold-btn"
  class:holding
  class:full-width={fullWidth}
  style="--hold-duration: {durationMs}ms"
  disabled={disabled || busy}
  title={activeHoldLabel}
  onpointerdown={startHold}
  onpointerup={cancelHold}
  onpointerleave={cancelHold}
  onpointercancel={cancelHold}
>
  <span class="hold-fill" aria-hidden="true"></span>
  <span class="hold-label">{holding ? activeHoldLabel : label}</span>
</button>

<style>
  .hold-btn {
    position: relative;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--destructive-surface, rgba(239, 68, 68, 0.14));
    color: var(--destructive-text, #ef4444);
    border: 1px solid rgba(239, 68, 68, 0.36);
    border-radius: 0.48rem;
    padding: 0.45rem 0.85rem;
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
    user-select: none;
    touch-action: none;
    transition: transform 100ms ease, border-color 120ms ease;
  }
  .hold-btn.full-width {
    width: 100%;
    padding: 0.52rem 0.85rem;
    font-size: 0.88rem;
  }
  .hold-btn:hover:not(:disabled) {
    border-color: rgba(239, 68, 68, 0.65);
  }
  .hold-btn.holding {
    transform: scale(0.97);
    border-color: #ef4444;
    color: #ffffff;
  }
  .hold-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .hold-fill {
    position: absolute;
    inset: 0;
    background: #dc2626;
    transform-origin: left center;
    transform: scaleX(0);
    transition: transform 120ms ease-out;
    pointer-events: none;
  }
  .hold-btn.holding .hold-fill {
    transform: scaleX(1);
    transition: transform var(--hold-duration, 850ms) linear;
  }
  .hold-label {
    position: relative;
    z-index: 1;
    white-space: nowrap;
  }
  :global([data-tasks-no-motion='true']) .hold-btn.holding {
    transform: none;
  }
</style>
