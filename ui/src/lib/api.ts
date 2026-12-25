import { resolveModuleApiBase } from './hostContext';
import type {
  ChecklistTemplate,
  HostClient,
  Settings,
  StateSnapshot,
  Tag,
  Task,
  TaskList,
  Visibility
} from './types';

const SYNC_CHANNEL = 'prusa-connect-tasks-sync';

type SyncListener = () => void;
const listeners = new Set<SyncListener>();
let channel: BroadcastChannel | null = null;

function ensureSyncChannel() {
  if (typeof BroadcastChannel !== 'undefined' && !channel) {
    channel = new BroadcastChannel(SYNC_CHANNEL);
    channel.onmessage = () => {
      for (const fn of listeners) fn();
    };
  }
}

export function subscribeTaskUpdates(listener: SyncListener): () => void {
  ensureSyncChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyTaskUpdates(): void {
  ensureSyncChannel();
  channel?.postMessage({ type: 'refresh', ts: Date.now() });
  for (const fn of listeners) fn();
}

export class TasksApiClient {
  private readonly host?: HostClient;

  constructor(host?: HostClient) {
    this.host = host;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const base = resolveModuleApiBase();
    const fetcher = this.host?.fetch
      ? (p: string, i?: RequestInit) => this.host!.fetch!(p, i)
      : (p: string, i?: RequestInit) => fetch(`${base}${p}`, { credentials: 'include', ...i });

    const res = await fetcher(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {})
      }
    });

    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      throw new Error(`Tasks API ${res.status}: ${text}`);
    }
    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  getState(): Promise<StateSnapshot> {
    return this.request<StateSnapshot>('/snapshot');
  }

  async createTask(input: Partial<Task> & { title: string }): Promise<Task> {
    const created = await this.request<Task>('/tasks', {
      method: 'POST',
      body: JSON.stringify(input)
    });
    notifyTaskUpdates();
    return created;
  }

  async updateTask(id: string, patch: Partial<Task>): Promise<Task> {
    const updated = await this.request<Task>(`/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    });
    notifyTaskUpdates();
    return updated;
  }

  async deleteTask(id: string): Promise<void> {
    await this.request<void>(`/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    notifyTaskUpdates();
  }

  async reorderTasks(orderedIds: string[]): Promise<void> {
    await this.request<void>('/tasks/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds })
    });
    notifyTaskUpdates();
  }

  async addSubtask(taskId: string, title: string): Promise<Task> {
    const updated = await this.request<Task>(`/tasks/${encodeURIComponent(taskId)}/subtasks`, {
      method: 'POST',
      body: JSON.stringify({ title })
    });
    notifyTaskUpdates();
    return updated;
  }

  async updateSubtask(
    taskId: string,
    subtaskId: string,
    patch: { title?: string; completed?: boolean }
  ): Promise<Task> {
    const updated = await this.request<Task>(
      `/tasks/${encodeURIComponent(taskId)}/subtasks/${encodeURIComponent(subtaskId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch)
      }
    );
    notifyTaskUpdates();
    return updated;
  }

  async deleteSubtask(taskId: string, subtaskId: string): Promise<void> {
    await this.request<void>(
      `/tasks/${encodeURIComponent(taskId)}/subtasks/${encodeURIComponent(subtaskId)}`,
      { method: 'DELETE' }
    );
    notifyTaskUpdates();
  }

  async createList(input: { name: string; color?: string; visibility?: Visibility }): Promise<TaskList> {
    const created = await this.request<TaskList>('/lists', {
      method: 'POST',
      body: JSON.stringify(input)
    });
    notifyTaskUpdates();
    return created;
  }

  async updateList(
    id: string,
    patch: { name?: string; color?: string; visibility?: Visibility }
  ): Promise<TaskList> {
    const updated = await this.request<TaskList>(`/lists/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    });
    notifyTaskUpdates();
    return updated;
  }

  async deleteList(id: string): Promise<void> {
    await this.request<void>(`/lists/${encodeURIComponent(id)}`, { method: 'DELETE' });
    notifyTaskUpdates();
  }

  async createTemplate(input: Omit<ChecklistTemplate, 'id' | 'builtIn'>): Promise<ChecklistTemplate> {
    const created = await this.request<ChecklistTemplate>('/templates', {
      method: 'POST',
      body: JSON.stringify(input)
    });
    notifyTaskUpdates();
    return created;
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.request<void>(`/templates/${encodeURIComponent(id)}`, { method: 'DELETE' });
    notifyTaskUpdates();
  }

  async createTag(input: { name: string; color: string }): Promise<Tag> {
    const created = await this.request<Tag>('/tags', {
      method: 'POST',
      body: JSON.stringify(input)
    });
    notifyTaskUpdates();
    return created;
  }

  async deleteTag(id: string): Promise<void> {
    await this.request<void>(`/tags/${encodeURIComponent(id)}`, { method: 'DELETE' });
    notifyTaskUpdates();
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const updated = await this.request<Settings>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch)
    });
    notifyTaskUpdates();
    return updated;
  }

  async restoreBackup(snapshot: StateSnapshot): Promise<StateSnapshot> {
    const restored = await this.request<StateSnapshot>('/backup/restore', {
      method: 'POST',
      body: JSON.stringify(snapshot)
    });
    notifyTaskUpdates();
    return restored;
  }

  async exportListMarkdown(listId: string): Promise<{ filename: string; content: string }> {
    const path = `/lists/${encodeURIComponent(listId || 'all')}/export`;
    const base = resolveModuleApiBase();
    const fetcher = this.host?.fetch
      ? (p: string) => this.host!.fetch!(p)
      : (p: string) => fetch(`${base}${p}`, { credentials: 'include' });
    const res = await fetcher(path);
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const content = await res.text();
    const cd = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(cd);
    return {
      filename: match?.[1] ?? `tasks-${listId || 'all'}.md`,
      content
    };
  }
}
