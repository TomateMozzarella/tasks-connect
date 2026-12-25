<script lang="ts">
  import { i18n } from '../lib/i18n.svelte';
  import ColorPopover from './ColorPopover.svelte';

  interface Props {
    value: string;
    onchange: (color: string) => void;
    compact?: boolean;
  }

  let { value, onchange, compact = false }: Props = $props();

  const PRESETS = ['#fa6831', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ef4444', '#71717a'];
  const isCustom = $derived(!PRESETS.includes(value.toLowerCase()));
</script>

<div class="color-picker-row" class:compact>
  {#each PRESETS as c}
    <button
      type="button"
      class="swatch"
      class:active={value.toLowerCase() === c}
      style="background: {c}"
      aria-label={`${i18n.t('colorLabel')} ${c}`}
      onclick={() => onchange(c)}
    ></button>
  {/each}

  <ColorPopover {value} active={isCustom} {onchange} />
</div>

<style>
  .color-picker-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    width: 100%;
    padding: 0.15rem 0.15rem;
    box-sizing: border-box;
  }
  .color-picker-row.compact {
    justify-content: flex-start;
    width: auto;
  }
  .swatch {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: none;
    padding: 0;
    cursor: pointer;
    flex-shrink: 0;
    overflow: hidden;
    appearance: none;
    -webkit-appearance: none;
    transition: transform 0.12s ease, box-shadow 0.12s ease;
  }
  .swatch:hover {
    transform: scale(1.12);
  }
  .swatch.active {
    box-shadow: 0 0 0 2px var(--card, #18181c), 0 0 0 4px var(--foreground, #ffffff);
    transform: scale(1.1);
  }
</style>
