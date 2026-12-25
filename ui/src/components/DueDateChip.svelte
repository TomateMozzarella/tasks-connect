<script lang="ts">
  import { getDueChip } from '../lib/dueDate';
  import { i18n } from '../lib/i18n.svelte';

  interface Props {
    dueDate?: string;
    completed?: boolean;
    timezone?: string;
    compact?: boolean;
  }

  let { dueDate, completed = false, timezone = 'Europe/Berlin', compact = false }: Props = $props();

  const chip = $derived(getDueChip(dueDate, completed, timezone, new Date(), i18n.lang));
</script>

{#if chip.tone !== 'none'}
  <span class="due-chip tone-{chip.tone}" class:compact title={dueDate}>
    {chip.label}
  </span>
{/if}

<style>
  .due-chip {
    display: inline-flex;
    align-items: center;
    padding: 0.2rem 0.62rem;
    border-radius: 9999px;
    font-size: 0.78rem;
    font-weight: 500;
    line-height: 1.3;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .due-chip.compact {
    font-size: 0.76rem;
    padding: 0.16rem 0.55rem;
  }
  .tone-later {
    background: var(--state-quiet, rgba(161, 161, 170, 0.18));
    color: var(--state-quiet-text, var(--foreground, #e4e4e7));
    border: 1px solid var(--state-quiet-edge, rgba(161, 161, 170, 0.35));
  }
  .tone-soon {
    background: var(--state-idle, rgba(234, 179, 8, 0.2));
    color: var(--state-idle-text, #fde047);
    border: 1px solid var(--state-idle-edge, rgba(234, 179, 8, 0.45));
  }
  .tone-today {
    background: var(--state-attention, rgba(250, 104, 49, 0.22));
    color: var(--state-attention-text, #fdba74);
    border: 1px solid var(--state-attention-edge, rgba(250, 104, 49, 0.5));
  }
  .tone-overdue {
    background: var(--state-fault, rgba(239, 68, 68, 0.22));
    color: var(--state-fault-text, #fca5a5);
    border: 1px solid var(--state-fault-edge, rgba(239, 68, 68, 0.5));
  }
  .tone-completed {
    background: var(--muted, rgba(113, 113, 122, 0.14));
    color: var(--muted-foreground, #a1a1aa);
    border: 1px solid var(--border, rgba(113, 113, 122, 0.24));
  }
</style>
