<script lang="ts">
  import { i18n } from '../lib/i18n.svelte';
  import { portal } from '../lib/portal';

  interface Props {
    message: string | null;
    onundo?: (() => unknown) | null;
    ondismiss: () => void;
  }

  let { message, onundo = null, ondismiss }: Props = $props();

  let busy = $state(false);

  async function handleUndo() {
    if (!onundo || busy) return;
    busy = true;
    try {
      await onundo();
    } finally {
      busy = false;
      ondismiss();
    }
  }
</script>

{#if message}
  <div use:portal class="undo-toast" role="status" aria-live="polite">
    <span class="toast-msg">{message}</span>
    {#if onundo}
      <button type="button" class="toast-undo-btn" disabled={busy} onclick={handleUndo}>
        {i18n.t('undo')}
      </button>
    {/if}
    <button type="button" class="toast-close" aria-label={i18n.t('close')} onclick={ondismiss}>
      ×
    </button>
  </div>
{/if}

<style>
  .undo-toast {
    position: fixed;
    right: 1.25rem;
    bottom: 1.25rem;
    z-index: 10200;
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.58rem 0.85rem;
    border-radius: 0.6rem;
    background: var(--popover, var(--card, #1c1c22));
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #353540);
    box-shadow: 0 14px 34px rgba(0, 0, 0, 0.45);
    font-size: 0.86rem;
    transform-origin: bottom right;
    animation: toast-in 170ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .toast-msg {
    font-weight: 500;
  }
  .toast-undo-btn {
    background: color-mix(in srgb, var(--primary, #fa6831) 16%, transparent);
    border: 1px solid color-mix(in srgb, var(--primary, #fa6831) 55%, transparent);
    color: var(--primary, #fa6831);
    border-radius: 0.4rem;
    padding: 0.26rem 0.62rem;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }
  .toast-undo-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--primary, #fa6831) 24%, transparent);
  }
  .toast-close {
    background: none;
    border: none;
    color: var(--muted-foreground, #8e8e98);
    font-size: 1.05rem;
    line-height: 1;
    padding: 0 0.15rem;
    cursor: pointer;
  }
  .toast-close:hover {
    color: var(--foreground, #ffffff);
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .undo-toast {
      animation: none;
    }
  }
  :global([data-tasks-no-motion='true']) .undo-toast {
    animation: none;
  }
</style>
