<script lang="ts">
  import { i18n } from '../lib/i18n.svelte';
  import { portal } from '../lib/portal';

  interface Props {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    onconfirm: () => void | Promise<void>;
    oncancel: () => void;
  }

  let {
    open,
    title,
    message,
    confirmLabel,
    onconfirm,
    oncancel
  }: Props = $props();

  const resolvedConfirmLabel = $derived(confirmLabel || i18n.t('delete'));

  let busy = $state(false);

  async function handleConfirm() {
    if (busy) return;
    busy = true;
    try {
      await onconfirm();
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (open && e.key === 'Escape') oncancel();
  }}
/>

{#if open}
  <div
    use:portal
    class="confirm-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) oncancel();
    }}
  >
    <div class="confirm-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
      <h4>{title}</h4>
      <p>{message}</p>
      <div class="confirm-actions">
        <button type="button" class="btn-cancel" disabled={busy} onclick={oncancel}>
          {i18n.t('cancel')}
        </button>
        <button type="button" class="btn-danger" disabled={busy} onclick={handleConfirm}>
          {resolvedConfirmLabel}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .confirm-backdrop {
    position: fixed;
    inset: 0;
    z-index: 10050;
    background: rgba(0, 0, 0, 0.62);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
  }
  .confirm-dialog {
    width: 100%;
    max-width: 400px;
    background: var(--popover, var(--card, #18181c));
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #2e2e37);
    border-radius: 0.8rem;
    padding: 1.25rem;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .confirm-dialog h4 {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
  }
  .confirm-dialog p {
    margin: 0;
    font-size: 0.92rem;
    line-height: 1.5;
    color: var(--muted-foreground, #a1a1aa);
  }
  .confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    padding-top: 0.35rem;
  }
  .btn-cancel {
    background: var(--muted, #23232b);
    color: var(--foreground, #f4f4f5);
    border: 1px solid var(--border, #32323d);
    border-radius: 0.48rem;
    padding: 0.48rem 0.9rem;
    font-size: 0.88rem;
    cursor: pointer;
  }
  .btn-danger {
    background: #dc2626;
    color: #ffffff;
    border: none;
    border-radius: 0.48rem;
    padding: 0.48rem 0.95rem;
    font-size: 0.88rem;
    font-weight: 500;
    cursor: pointer;
  }
  .btn-danger:disabled,
  .btn-cancel:disabled {
    opacity: 0.5;
  }
</style>
