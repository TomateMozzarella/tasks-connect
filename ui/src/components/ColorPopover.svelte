<script lang="ts">
  import { i18n } from '../lib/i18n.svelte';
  import { portal } from '../lib/portal';

  interface Props {
    value: string;
    onchange: (hex: string) => void;
    active?: boolean;
    size?: 'sm' | 'md';
  }

  let { value = '#3b82f6', onchange, active = false, size = 'md' }: Props = $props();

  const EXTRA_SWATCHES = [
    '#14b8a6',
    '#06b6d4',
    '#6366f1',
    '#ec4899',
    '#f43f5e',
    '#f97316',
    '#84cc16',
    '#8b5cf6'
  ];

  let open = $state(false);
  let openedUp = $state(false);
  let triggerEl = $state<HTMLButtonElement | null>(null);
  let popEl = $state<HTMLDivElement | null>(null);
  let svBoxEl = $state<HTMLDivElement | null>(null);
  let menuStyle = $state('');

  let hue = $state(215);
  let sat = $state(76);
  let val = $state(96);
  let hexInput = $state('#3b82f6');
  let draggingSv = $state(false);

  function clamp(n: number, min: number, max: number) {
    return Math.max(min, Math.min(max, n));
  }

  function hsvToHex(h: number, s: number, v: number): string {
    const sf = s / 100;
    const vf = v / 100;
    const c = vf * sf;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = vf - c;
    let r = 0,
      g = 0,
      b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const toByte = (u: number) => Math.round((u + m) * 255).toString(16).padStart(2, '0');
    return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
  }

  function hexToHsv(hex: string): { h: number; s: number; v: number } | null {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : (d / max) * 100;
    const v = max * 100;
    return { h: Math.round(h), s: Math.round(s), v: Math.round(v) };
  }

  function syncFromHex(hex: string) {
    const parsed = hexToHsv(hex);
    if (parsed) {
      hue = parsed.h;
      sat = parsed.s;
      val = parsed.v;
      hexInput = hex.startsWith('#') ? hex.toLowerCase() : `#${hex.toLowerCase()}`;
    }
  }

  function emitCurrent() {
    const hex = hsvToHex(hue, sat, val);
    hexInput = hex;
    onchange(hex);
  }

  function positionPopover() {
    if (!triggerEl || typeof window === 'undefined') return;
    const rect = triggerEl.getBoundingClientRect();
    const width = 236;
    const height = 250;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < height && rect.top > spaceBelow;
    openedUp = openUp;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    if (openUp) {
      menuStyle = `bottom: ${window.innerHeight - rect.top + 8}px; left: ${left}px; width: ${width}px;`;
    } else {
      menuStyle = `top: ${rect.bottom + 8}px; left: ${left}px; width: ${width}px;`;
    }
  }

  function toggleOpen() {
    if (!open) {
      syncFromHex(value);
      positionPopover();
      open = true;
    } else {
      open = false;
    }
  }

  function updateSvFromPointer(clientX: number, clientY: number) {
    if (!svBoxEl) return;
    const rect = svBoxEl.getBoundingClientRect();
    sat = Math.round(clamp(((clientX - rect.left) / rect.width) * 100, 0, 100));
    val = Math.round(clamp(100 - ((clientY - rect.top) / rect.height) * 100, 0, 100));
    emitCurrent();
  }

  function handleHexInput(raw: string) {
    hexInput = raw;
    if (/^#[0-9a-f]{6}$/i.test(raw.trim())) {
      const normalized = raw.trim().toLowerCase();
      syncFromHex(normalized);
      onchange(normalized);
    }
  }
</script>

<svelte:window
  onclick={(e) => {
    if (!open) return;
    const target = e.target as Node | null;
    if (triggerEl?.contains(target) || popEl?.contains(target)) return;
    open = false;
  }}
  onpointermove={(e) => {
    if (draggingSv) {
      updateSvFromPointer(e.clientX, e.clientY);
    }
  }}
  onpointerup={() => {
    draggingSv = false;
  }}
  onkeydown={(e) => {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      open = false;
    }
  }}
  onresize={() => {
    if (open) positionPopover();
  }}
/>

<button
  bind:this={triggerEl}
  type="button"
  class="wheel-btn"
  class:sm={size === 'sm'}
  class:active
  style={active
    ? `box-shadow: 0 0 0 ${size === 'sm' ? '1.5px' : '2px'} var(--card, #18181c), 0 0 0 ${size === 'sm' ? '2.8px' : '4px'} ${value}`
    : ''}
  title={i18n.t('customColorTitle')}
  aria-label={i18n.t('customColorTitle')}
  onmousedown={(e) => e.preventDefault()}
  onclick={toggleOpen}
></button>

{#if open}
  <div
    bind:this={popEl}
    use:portal={triggerEl}
    class="color-popover"
    class:origin-bottom={openedUp}
    role="dialog"
    aria-label={i18n.t('customColorTitle')}
    style={menuStyle}
  >
    <div
      bind:this={svBoxEl}
      class="sv-box"
      style="background-color: hsl({hue}, 100%, 50%)"
      role="presentation"
      onpointerdown={(e) => {
        draggingSv = true;
        updateSvFromPointer(e.clientX, e.clientY);
      }}
    >
      <div class="sv-white"></div>
      <div class="sv-black"></div>
      <div
        class="sv-thumb"
        style="left: {sat}%; top: {100 - val}%; background: {hsvToHex(hue, sat, val)}"
      ></div>
    </div>

    <input
      type="range"
      class="hue-slider"
      min="0"
      max="359"
      value={hue}
      aria-label="Hue"
      oninput={(e) => {
        hue = Number((e.currentTarget as HTMLInputElement).value);
        emitCurrent();
      }}
    />

    <div class="hex-row">
      <span class="preview-dot" style="background: {hsvToHex(hue, sat, val)}"></span>
      <input
        type="text"
        class="hex-input"
        value={hexInput}
        maxlength="7"
        spellcheck="false"
        aria-label="Hex color"
        oninput={(e) => handleHexInput((e.currentTarget as HTMLInputElement).value)}
      />
    </div>

    <div class="extra-swatches">
      {#each EXTRA_SWATCHES as c}
        <button
          type="button"
          class="mini-swatch"
          style="background: {c}"
          aria-label={c}
          onclick={() => {
            syncFromHex(c);
            onchange(c);
          }}
        ></button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .wheel-btn {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: none;
    padding: 0;
    cursor: pointer;
    flex-shrink: 0;
    overflow: hidden;
    background-image: conic-gradient(
      from 0deg,
      #ef4444,
      #f97316,
      #eab308,
      #22c55e,
      #06b6d4,
      #3b82f6,
      #a855f7,
      #ec4899,
      #ef4444
    );
    background-origin: border-box;
    background-clip: border-box;
    transition: transform 0.12s ease, box-shadow 0.12s ease;
  }
  .wheel-btn.sm {
    width: 14px;
    height: 14px;
  }
  .wheel-btn:hover {
    transform: scale(1.12);
  }

  .color-popover {
    position: fixed;
    z-index: 10150;
    pointer-events: auto;
    padding: 0.65rem;
    background: var(--popover, var(--card, #1c1c22));
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #353540);
    border-radius: 0.65rem;
    box-shadow: 0 16px 38px rgba(0, 0, 0, 0.48);
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    box-sizing: border-box;
    user-select: none;
    transform-origin: top left;
    animation: color-pop-down 150ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .color-popover.origin-bottom {
    transform-origin: bottom left;
    animation-name: color-pop-up;
  }
  @keyframes color-pop-down {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @keyframes color-pop-up {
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
    .color-popover {
      animation: none;
    }
  }
  :global([data-tasks-no-motion='true']) .color-popover {
    animation: none;
  }

  .sv-box {
    position: relative;
    width: 100%;
    height: 126px;
    border-radius: 0.45rem;
    overflow: hidden;
    cursor: crosshair;
  }
  .sv-white {
    position: absolute;
    inset: 0;
    background: linear-gradient(to right, #ffffff, rgba(255, 255, 255, 0));
  }
  .sv-black {
    position: absolute;
    inset: 0;
    background: linear-gradient(to top, #000000, rgba(0, 0, 0, 0));
  }
  .sv-thumb {
    position: absolute;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid #ffffff;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.55);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .hue-slider {
    width: 100%;
    height: 11px;
    appearance: none;
    -webkit-appearance: none;
    border-radius: 9999px;
    background: linear-gradient(
      to right,
      #ef4444,
      #f97316,
      #eab308,
      #22c55e,
      #06b6d4,
      #3b82f6,
      #a855f7,
      #ec4899,
      #ef4444
    );
    outline: none;
    cursor: pointer;
    margin: 0;
  }
  .hue-slider::-webkit-slider-thumb {
    appearance: none;
    -webkit-appearance: none;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: #ffffff;
    border: 2px solid rgba(0, 0, 0, 0.45);
    cursor: pointer;
  }

  .hex-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .preview-dot {
    width: 24px;
    height: 24px;
    border-radius: 0.4rem;
    border: 1px solid var(--border, rgba(128, 128, 128, 0.3));
    flex-shrink: 0;
  }
  .hex-input {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 0.5rem;
    border-radius: 0.4rem;
    background: var(--background, #101013);
    border: 1px solid var(--border, rgba(128, 128, 128, 0.28));
    color: var(--foreground, #f4f4f5);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.82rem;
    box-sizing: border-box;
  }
  .hex-input:focus {
    outline: none;
    border-color: var(--primary, #fa6831);
  }

  .extra-swatches {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.28rem;
  }
  .mini-swatch {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: none;
    padding: 0;
    cursor: pointer;
    transition: transform 0.1s ease;
  }
  .mini-swatch:hover {
    transform: scale(1.15);
  }
</style>
