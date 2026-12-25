import type { ModuleHost } from '@prusa/connect-ui/slots';

let currentHost: ModuleHost | undefined;

export interface FleetPrinter {
  id: string;
  name: string;
}

export function setModuleHost(host: ModuleHost): void {
  currentHost = host;
}

export function getModuleHost(): ModuleHost | undefined {
  return currentHost;
}

/**
 * Reads connected printers directly from Prusa Connect Local's shared fleet store.
 */
export function getFleetPrinters(): FleetPrinter[] {
  const devices = currentHost?.fleet?.devices ?? [];
  const out: FleetPrinter[] = [];
  for (const d of devices) {
    const rec = d as unknown as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id : '';
    const name =
      (typeof rec.name === 'string' && rec.name.trim()) ||
      (typeof rec.display_name === 'string' && rec.display_name.trim()) ||
      id;
    if (name) {
      out.push({ id: id || name, name });
    }
  }
  return out;
}

export const MODULE_VERSION = '0.2.1';

/**
 * Resolves this module's installed namespace from `host.pageHref('tasks')`.
 */
export function resolveModuleNamespace(): string {
  if (currentHost) {
    try {
      const href = currentHost.pageHref('tasks');
      const match = /^\/m\/([^/]+)\//.exec(href);
      if (match?.[1]) {
        return match[1];
      }
    } catch {
      // Fallback below
    }
  }
  return 'com.github.aux.tomatemozzarella.tasks-connect';
}

/**
 * Resolves this module's mounted API base path from `host.pageHref('tasks')`.
 * Connect Local mounts module pages at `/m/<namespace>/<path>` and module
 * routes at `/api/v1/modules/<namespace>/...`.
 */
export function resolveModuleApiBase(): string {
  return `/api/v1/modules/${resolveModuleNamespace()}`;
}

export interface ModuleUpdateInfo {
  installed: string;
  availableVersion: string | null;
  status: 'up-to-date' | 'update-possible' | 'blocked' | 'unknown';
}

/**
 * Queries Prusa Connect Local's `/api/v1/modules/outdated` endpoint to detect
 * whether a newer release of this module is available in the marketplace.
 */
export async function checkModuleUpdate(): Promise<ModuleUpdateInfo> {
  const ns = resolveModuleNamespace();
  try {
    const resp = await fetch('/api/v1/modules/outdated', {
      credentials: 'include',
      headers: { Accept: 'application/json' }
    });
    if (!resp.ok) {
      return { installed: MODULE_VERSION, availableVersion: null, status: 'unknown' };
    }
    const body = (await resp.json()) as {
      items?: Array<{
        namespace?: string;
        installed?: string;
        allowed?: string;
        latest?: string;
        status?: 'up-to-date' | 'update-possible' | 'blocked';
      }> | null;
    };
    const match = (body.items ?? []).find((item) => item.namespace === ns);
    if (!match) {
      return { installed: MODULE_VERSION, availableVersion: null, status: 'unknown' };
    }
    const installed = match.installed || MODULE_VERSION;
    if (match.status === 'update-possible') {
      const nextVer = match.allowed || match.latest || null;
      return { installed, availableVersion: nextVer, status: 'update-possible' };
    }
    return { installed, availableVersion: null, status: match.status ?? 'up-to-date' };
  } catch {
    return { installed: MODULE_VERSION, availableVersion: null, status: 'unknown' };
  }
}

export function resolveTasksPageHref(taskId?: string): string {
  const base = currentHost ? currentHost.pageHref('tasks') : '/tasks';
  return taskId ? `${base}?task=${encodeURIComponent(taskId)}` : base;
}
