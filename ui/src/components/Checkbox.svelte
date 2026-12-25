<script lang="ts">
  interface Props {
    checked: boolean;
    disabled?: boolean;
    size?: 'sm' | 'md';
    ariaLabel?: string;
    onchange: (checked: boolean) => void;
  }

  let {
    checked,
    disabled = false,
    size = 'md',
    ariaLabel = 'Abhaken',
    onchange
  }: Props = $props();
</script>

<button
  type="button"
  role="checkbox"
  aria-checked={checked}
  aria-label={ariaLabel}
  class="custom-cb size-{size}"
  class:checked
  {disabled}
  onclick={(e) => {
    e.stopPropagation();
    if (!disabled) onchange(!checked);
  }}
>
  {#if checked}
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3.5 8.5L6.5 11.5L12.5 4.5"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  {/if}
</button>

<style>
  .custom-cb {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    padding: 0;
    border-radius: 5px;
    border: 1.5px solid var(--muted-foreground, #6b6b78);
    background: transparent;
    color: #ffffff;
    cursor: pointer;
    transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
  }
  .custom-cb.size-md {
    width: 19px;
    height: 19px;
  }
  .custom-cb.size-sm {
    width: 16px;
    height: 16px;
    border-radius: 4px;
  }
  .custom-cb:hover:not(:disabled) {
    border-color: var(--primary, #fa6831);
  }
  .custom-cb:active:not(:disabled) {
    transform: scale(1.16, 0.82);
  }
  .custom-cb.checked {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
    animation: cb-squash 260ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .custom-cb:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .custom-cb svg {
    width: 12px;
    height: 12px;
    animation: cb-tick 200ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .custom-cb.size-sm svg {
    width: 10px;
    height: 10px;
  }
  @keyframes cb-squash {
    0% {
      transform: scale(1.18, 0.8);
    }
    40% {
      transform: scale(0.86, 1.18);
    }
    72% {
      transform: scale(1.06, 0.95);
    }
    100% {
      transform: scale(1, 1);
    }
  }
  @keyframes cb-tick {
    0% {
      opacity: 0;
      transform: scale(0.4);
    }
    100% {
      opacity: 1;
      transform: scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .custom-cb.checked,
    .custom-cb svg {
      animation: none;
    }
    .custom-cb:active:not(:disabled) {
      transform: none;
    }
  }
  :global([data-tasks-no-motion='true']) .custom-cb.checked,
  :global([data-tasks-no-motion='true']) .custom-cb svg {
    animation: none;
  }
  :global([data-tasks-no-motion='true']) .custom-cb:active:not(:disabled) {
    transform: none;
  }
</style>
