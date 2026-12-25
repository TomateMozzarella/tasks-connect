<script lang="ts">
  interface Props {
    checked: boolean;
    disabled?: boolean;
    ariaLabel?: string;
    onchange: (checked: boolean) => void;
  }

  let { checked, disabled = false, ariaLabel = 'Toggle', onchange }: Props = $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={checked}
  aria-label={ariaLabel}
  class="toggle-switch"
  class:checked
  {disabled}
  onclick={(e) => {
    e.stopPropagation();
    if (!disabled) onchange(!checked);
  }}
>
  <span class="toggle-thumb" aria-hidden="true"></span>
</button>

<style>
  .toggle-switch {
    position: relative;
    width: 38px;
    height: 22px;
    padding: 2px;
    border-radius: 9999px;
    border: 1px solid var(--border, rgba(128, 128, 128, 0.35));
    background: var(--muted, rgba(128, 128, 128, 0.25));
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    box-sizing: border-box;
    transition: background-color 180ms ease, border-color 180ms ease;
  }
  .toggle-switch.checked {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
  }
  .toggle-switch:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .toggle-thumb {
    width: 16px;
    height: 16px;
    border-radius: 9999px;
    background: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    transform: translateX(0);
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), width 140ms ease;
  }
  .toggle-switch.checked .toggle-thumb {
    transform: translateX(16px);
  }
  /* Toggle squash: thumb stretches slightly on press */
  .toggle-switch:active:not(:disabled) .toggle-thumb {
    width: 20px;
  }
  .toggle-switch.checked:active:not(:disabled) .toggle-thumb {
    transform: translateX(12px);
  }

  @media (prefers-reduced-motion: reduce) {
    .toggle-switch,
    .toggle-thumb {
      transition: none;
    }
    .toggle-switch:active:not(:disabled) .toggle-thumb {
      width: 16px;
    }
    .toggle-switch.checked:active:not(:disabled) .toggle-thumb {
      transform: translateX(16px);
    }
  }
  :global([data-tasks-no-motion='true']) .toggle-switch,
  :global([data-tasks-no-motion='true']) .toggle-thumb {
    transition: none;
  }
  :global([data-tasks-no-motion='true']) .toggle-switch:active:not(:disabled) .toggle-thumb {
    width: 16px;
  }
  :global([data-tasks-no-motion='true']) .toggle-switch.checked:active:not(:disabled) .toggle-thumb {
    transform: translateX(16px);
  }
</style>
