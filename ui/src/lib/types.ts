export type Priority = 'low' | 'medium' | 'high';
export type Visibility = 'shared' | 'private';

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Task {
  id: string;
  listId: string;
  title: string;
  descriptionMarkdown: string;
  pinned: boolean;
  priority: Priority;
  dueDate?: string; // YYYY-MM-DD in configured timezone
  completed: boolean;
  completedAt?: string;
  subtasks: Subtask[];
  tags: string[];
  order?: number;
  printerId?: string;
  printerName?: string;
  printJobId?: string;
  printJobName?: string;
  project?: string;
  owner: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskList {
  id: string;
  name: string;
  color?: string;
  owner: string;
  visibility: Visibility;
  createdAt: string;
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  category?: string;
  builtIn: boolean;
  descriptionMarkdown?: string;
  items: string[];
}

export interface Settings {
  timezone: string;
  defaultListId: string;
}

export interface StateSnapshot {
  tasks: Task[];
  lists: TaskList[];
  tags: Tag[];
  templates: ChecklistTemplate[];
  settings: Settings;
  currentUser: string;
}

export type GroupByMode = 'none' | 'list' | 'project';
export type CompletedMode = 'collapsible' | 'hidden' | 'always';
export type DueFilterMode = 'all' | 'today_overdue';
export type SortByMode = 'manual' | 'due' | 'priority';

export interface TasksCardConfig {
  title?: string;
  list_id?: string; // '' or 'all' for all lists
  printer_name?: string;
  completed_mode?: CompletedMode;
  show_completed?: boolean;
  show_subtasks?: boolean;
  max_items?: number;
  group_by?: GroupByMode;
  due_filter?: DueFilterMode;
  sort_by?: SortByMode;
}

export interface HostClient {
  fetch?: (path: string, init?: RequestInit) => Promise<Response>;
  navigate?: (path: string) => void;
}
