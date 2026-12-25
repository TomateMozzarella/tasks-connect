/**
 * Mounts an element into the nearest open native `<dialog>` (so it stays in the
 * browser's Top Layer and is never made inert by `dialog.showModal()`), or onto
 * `document.body` when outside a native dialog.
 */
export function portal(node: HTMLElement, anchor?: HTMLElement | null) {
  if (typeof document !== 'undefined') {
    const hostDialog = (anchor ?? node).closest?.('dialog[open]') as HTMLElement | null;
    const container = hostDialog ?? document.body;
    container.appendChild(node);
  }
  return {
    destroy() {
      node.remove();
    }
  };
}
