const STORAGE_KEY = 'prusa_tasks_animations';

function readInitial(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

function applyAttribute(enabled: boolean) {
  if (typeof document === 'undefined') return;
  if (enabled) {
    document.documentElement.removeAttribute('data-tasks-no-motion');
  } else {
    document.documentElement.setAttribute('data-tasks-no-motion', 'true');
  }
}

class MotionStore {
  enabled = $state<boolean>(readInitial());

  constructor() {
    applyAttribute(this.enabled);
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    applyAttribute(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
      } catch {
        // ignore storage errors
      }
    }
  }
}

export const motion = new MotionStore();
