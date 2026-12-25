<script lang="ts">
  import { onMount } from 'svelte';
  import { TasksApiClient, subscribeTaskUpdates } from '../lib/api';
  import { countChecklists } from '../lib/checklist';
  import {
    checkModuleUpdate,
    getFleetPrinters,
    MODULE_VERSION,
    type ModuleUpdateInfo
  } from '../lib/hostContext';
  import { i18n, type LangPref } from '../lib/i18n.svelte';
  import { parseMarkdownImport } from '../lib/mdImport';
  import { motion } from '../lib/motion.svelte';
  import { portal } from '../lib/portal';
  import { parseQuickAdd } from '../lib/quickAdd';
  import type {
    ChecklistTemplate,
    HostClient,
    Priority,
    SortByMode,
    StateSnapshot,
    Tag,
    Task,
    TaskList,
    Visibility
  } from '../lib/types';
  import Checkbox from '../components/Checkbox.svelte';
  import ColorPickerRow from '../components/ColorPickerRow.svelte';
  import ConfirmModal from '../components/ConfirmModal.svelte';
  import DatePicker from '../components/DatePicker.svelte';
  import DualModeEditor from '../components/DualModeEditor.svelte';
  import DueDateChip from '../components/DueDateChip.svelte';
  import HoldConfirmButton from '../components/HoldConfirmButton.svelte';
  import SelectMenu from '../components/SelectMenu.svelte';
  import ToggleSwitch from '../components/ToggleSwitch.svelte';
  import UndoToast from '../components/UndoToast.svelte';

  interface Props {
    host?: HostClient;
  }

  let { host }: Props = $props();
  const api = $derived(new TasksApiClient(host));

  let snapshot = $state<StateSnapshot | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);

  // Version & Marketplace update check
  let updateInfo = $state<ModuleUpdateInfo>({
    installed: MODULE_VERSION,
    availableVersion: null,
    status: 'unknown'
  });
  let settingsOpen = $state(false);

  // Mobile navigation tab (< 900px)
  let mobileTab = $state<'tasks' | 'editor' | 'manage'>('tasks');

  // Filters (in middle column)
  let selectedListId = $state<string>('all');
  let filterPrinter = $state<string>('all');
  let filterProject = $state<string>('all');
  let filterTagId = $state<string>('all');
  let filterStatus = $state<'open' | 'all' | 'completed'>('open');
  let sortBy = $state<SortByMode>('manual');
  let searchQuery = $state('');
  let showMoreFilters = $state(false);
  let selectedTaskId = $state<string | null>(null);

  // Multi-select bulk delete
  let selectMode = $state(false);
  let selectedBulkIds = $state<string[]>([]);

  // Unified confirmation modal (for tasks, lists, or projects)
  let confirmAction = $state<{
    title: string;
    message: string;
    run: () => Promise<void>;
  } | null>(null);

  // Left sidebar creators & inline editors
  let newTaskTitle = $state('');

  let showNewList = $state(false);
  let newListName = $state('');
  let newListVisibility = $state<Visibility>('shared');
  let editingListId = $state<string | null>(null);
  let editingListName = $state('');

  let showNewSidebarProject = $state(false);
  let newSidebarProjectName = $state('');
  let localProjects = $state<string[]>([]);
  let editingProjectName = $state<string | null>(null);
  let editingProjectDraft = $state('');

  let newTagName = $state('');
  let newTagColor = $state('#3b82f6');

  let showDetailNewPill = $state(false);
  let detailNewPillName = $state('');
  let detailNewPillColor = $state('#3b82f6');

  let showNewTemplate = $state(false);
  let newTemplateName = $state('');
  let newTemplateItems = $state('');

  let addingNewProject = $state(false);
  let customProjectInput = $state('');
  let saveStatus = $state<string>('');
  let backupStatus = $state<string>('');
  let mdImportInputEl = $state<HTMLInputElement | null>(null);
  let backupRestoreInputEl = $state<HTMLInputElement | null>(null);

  // Undo toast state
  let toastMessage = $state<string | null>(null);
  let toastUndo = $state<(() => unknown) | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  function showToast(msg: string, undo?: () => unknown) {
    if (toastTimer) clearTimeout(toastTimer);
    toastMessage = msg;
    toastUndo = undo ?? null;
    toastTimer = setTimeout(() => {
      toastMessage = null;
      toastUndo = null;
    }, 5000);
  }

  const completedTasksAll = $derived((snapshot?.tasks ?? []).filter((t) => t.completed));

  // Stable Drag & Drop state (zero layout shift, no child dragleave flicker)
  let draggingId = $state<string | null>(null);
  let dragOverId = $state<string | null>(null);
  let dragPosition = $state<'before' | 'after'>('before');
  let dropTargetListId = $state<string | null>(null);
  let dropTargetProject = $state<string | null>(null);

  const timezone = $derived(snapshot?.settings.timezone || 'Europe/Berlin');

  const tagsById = $derived.by(() => {
    const m = new Map<string, Tag>();
    for (const tag of snapshot?.tags ?? []) m.set(tag.id, tag);
    return m;
  });

  const printers = $derived.by(() => {
    const set = new Set<string>();
    for (const p of getFleetPrinters()) set.add(p.name);
    for (const t of snapshot?.tasks ?? []) {
      if (t.printerName) set.add(t.printerName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  const projects = $derived.by(() => {
    const set = new Set<string>(localProjects);
    for (const t of snapshot?.tasks ?? []) {
      if (t.project) set.add(t.project);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  const filteredTasks = $derived.by(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return snapshot.tasks
      .filter((t) => {
        if (selectedListId !== 'all' && t.listId !== selectedListId) return false;
        if (filterPrinter !== 'all' && t.printerName !== filterPrinter) return false;
        if (filterProject !== 'all' && t.project !== filterProject) return false;
        if (filterTagId !== 'all' && !(t.tags ?? []).includes(filterTagId)) return false;
        if (filterStatus === 'open' && t.completed) return false;
        if (filterStatus === 'completed' && !t.completed) return false;
        if (
          q &&
          !t.title.toLowerCase().includes(q) &&
          !t.descriptionMarkdown.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const prioRank = (p: Priority) => (p === 'high' ? 0 : p === 'medium' ? 1 : 2);
        if (sortBy === 'priority') {
          const pd = prioRank(a.priority) - prioRank(b.priority);
          if (pd !== 0) return pd;
        }
        if (sortBy === 'due') {
          if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
            return a.dueDate.localeCompare(b.dueDate);
          }
          if (a.dueDate && !b.dueDate) return -1;
          if (!a.dueDate && b.dueDate) return 1;
          const pd = prioRank(a.priority) - prioRank(b.priority);
          if (pd !== 0) return pd;
        }
        if (sortBy === 'manual') {
          const ao = a.order ?? 0;
          const bo = b.order ?? 0;
          if (ao !== bo) return ao - bo;
        }
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  });

  const selectedTask = $derived(
    (snapshot?.tasks ?? []).find((t) => t.id === selectedTaskId) ?? filteredTasks[0] ?? null
  );

  async function refresh() {
    try {
      const snap = await api.getState();
      snapshot = snap;
      error = null;
      if (!selectedTaskId && snap.tasks.length > 0) {
        const fromQuery =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('task')
            : null;
        selectedTaskId = fromQuery || snap.tasks[0].id;
        if (fromQuery) {
          mobileTab = 'editor';
        }
      }
    } catch (e) {
      error = e instanceof Error ? e.message : i18n.t('loadFailed');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    refresh();
    checkModuleUpdate().then((info) => {
      updateInfo = info;
    });
    return subscribeTaskUpdates(() => {
      refresh();
    });
  });

  async function handleCreateTask(e: SubmitEvent) {
    e.preventDefault();
    const raw = newTaskTitle.trim();
    if (!raw) return;
    const parsed = parseQuickAdd(raw, timezone);
    const listId =
      selectedListId !== 'all' ? selectedListId : snapshot?.settings.defaultListId || 'general';
    const created = await api.createTask({
      title: parsed.title,
      listId,
      priority: parsed.priority ?? 'medium',
      dueDate: parsed.dueDate,
      printerName: filterPrinter !== 'all' ? filterPrinter : undefined,
      project: parsed.project ?? (filterProject !== 'all' ? filterProject : undefined)
    });
    newTaskTitle = '';
    selectedTaskId = created.id;
    mobileTab = 'editor';
  }

  async function patchSelected(patch: Partial<Task>) {
    if (!selectedTask) return;
    saveStatus = i18n.t('saving');
    await api.updateTask(selectedTask.id, patch);
    saveStatus = i18n.t('saved');
    setTimeout(() => {
      if (saveStatus === i18n.t('saved')) saveStatus = '';
    }, 1500);
  }

  async function deleteTaskWithUndo(task: Task) {
    const victim = { ...task, tags: [...(task.tags ?? [])] };
    await api.deleteTask(task.id);
    if (selectedTaskId === task.id) {
      selectedTaskId = null;
      mobileTab = 'tasks';
    }
    showToast(i18n.t('toastTaskDeleted'), async () => {
      const recreated = await api.createTask({
        title: victim.title,
        listId: victim.listId,
        priority: victim.priority,
        dueDate: victim.dueDate,
        pinned: victim.pinned,
        printerName: victim.printerName,
        project: victim.project,
        tags: victim.tags,
        descriptionMarkdown: victim.descriptionMarkdown,
        subtasks: []
      });
      selectedTaskId = recreated.id;
    });
  }

  async function clearCompletedTasks() {
    const victims = [...completedTasksAll];
    if (victims.length === 0) return;
    settingsOpen = false;
    for (const t of victims) {
      await api.deleteTask(t.id);
    }
    showToast(i18n.t('toastClearedCompleted', { count: victims.length }));
  }

  function requestDeleteBulk() {
    if (selectedBulkIds.length === 0) return;
    const ids = [...selectedBulkIds];
    confirmAction = {
      title: i18n.t('deleteBulkTitle', { count: ids.length }),
      message: i18n.t('deleteBulkMsg', { count: ids.length }),
      run: async () => {
        for (const id of ids) {
          await api.deleteTask(id);
        }
        selectedBulkIds = [];
        selectMode = false;
      }
    };
  }

  function toggleBulkId(id: string) {
    if (selectedBulkIds.includes(id)) {
      selectedBulkIds = selectedBulkIds.filter((x) => x !== id);
    } else {
      selectedBulkIds = [...selectedBulkIds, id];
    }
  }

  async function handleProjectChange(val: string) {
    if (val === '__new__') {
      addingNewProject = true;
      customProjectInput = '';
      return;
    }
    addingNewProject = false;
    await patchSelected({ project: val });
  }

  async function commitNewProject(e: SubmitEvent) {
    e.preventDefault();
    const name = customProjectInput.trim();
    addingNewProject = false;
    if (name) {
      await patchSelected({ project: name });
    }
    customProjectInput = '';
  }

  // --- Lists management (create, rename, delete) ---
  async function handleCreateList(e: SubmitEvent) {
    e.preventDefault();
    if (!newListName.trim()) return;
    const created = await api.createList({
      name: newListName.trim(),
      visibility: newListVisibility
    });
    newListName = '';
    showNewList = false;
    selectedListId = created.id;
  }

  function startRenameList(list: TaskList) {
    editingListId = list.id;
    editingListName = list.name;
  }

  async function commitRenameList(e: SubmitEvent) {
    e.preventDefault();
    if (!editingListId) return;
    const nextName = editingListName.trim();
    const id = editingListId;
    editingListId = null;
    if (nextName) {
      await api.updateList(id, { name: nextName });
    }
  }

  function requestDeleteList(list: TaskList) {
    confirmAction = {
      title: i18n.t('deleteListTitle'),
      message: i18n.t('deleteListMsg', { name: list.name }),
      run: async () => {
        await api.deleteList(list.id);
        if (selectedListId === list.id) {
          selectedListId = 'all';
        }
      }
    };
  }

  // --- Projects management (create, rename, delete across tasks) ---
  function handleCreateSidebarProject(e: SubmitEvent) {
    e.preventDefault();
    const name = newSidebarProjectName.trim();
    if (!name) return;
    if (!projects.includes(name)) {
      localProjects = [...localProjects, name];
    }
    newSidebarProjectName = '';
    showNewSidebarProject = false;
  }

  function startRenameProject(name: string) {
    editingProjectName = name;
    editingProjectDraft = name;
  }

  async function commitRenameProject(e: SubmitEvent) {
    e.preventDefault();
    const oldName = editingProjectName;
    const newName = editingProjectDraft.trim();
    editingProjectName = null;
    if (!oldName || !newName || oldName === newName) return;

    localProjects = localProjects.map((p) => (p === oldName ? newName : p));
    const affected = (snapshot?.tasks ?? []).filter((t) => t.project === oldName);
    for (const t of affected) {
      await api.updateTask(t.id, { project: newName });
    }
    if (filterProject === oldName) {
      filterProject = newName;
    }
  }

  function requestDeleteProject(name: string) {
    confirmAction = {
      title: i18n.t('deleteProjectTitle'),
      message: i18n.t('deleteProjectMsg', { name }),
      run: async () => {
        localProjects = localProjects.filter((p) => p !== name);
        const affected = (snapshot?.tasks ?? []).filter((t) => t.project === name);
        for (const t of affected) {
          await api.updateTask(t.id, { project: '' });
        }
        if (filterProject === name) {
          filterProject = 'all';
        }
      }
    };
  }

  async function handleCreateTag(e: SubmitEvent) {
    e.preventDefault();
    const name = newTagName.trim();
    if (!name) return;
    await api.createTag({ name, color: newTagColor });
    newTagName = '';
  }

  async function handleDetailCreatePill(e: SubmitEvent) {
    e.preventDefault();
    const name = detailNewPillName.trim();
    if (!name || !selectedTask) return;
    const created = await api.createTag({ name, color: detailNewPillColor });
    detailNewPillName = '';
    showDetailNewPill = false;
    await patchSelected({ tags: [...(selectedTask.tags ?? []), created.id] });
  }

  async function toggleTaskTag(tagId: string) {
    if (!selectedTask) return;
    const current = selectedTask.tags ?? [];
    const next = current.includes(tagId)
      ? current.filter((id) => id !== tagId)
      : [...current, tagId];
    await patchSelected({ tags: next });
  }

  async function handleCreateTemplate(e: SubmitEvent) {
    e.preventDefault();
    const name = newTemplateName.trim();
    if (!name) return;
    const lines = newTemplateItems
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const md = lines.map((line) => (line.startsWith('- [') ? line : `- [ ] ${line}`)).join('\n');
    await api.createTemplate({
      name,
      category: i18n.t('customTemplateCategory'),
      descriptionMarkdown: md,
      items: []
    });
    newTemplateName = '';
    newTemplateItems = '';
    showNewTemplate = false;
  }

  async function applyTemplate(tpl: ChecklistTemplate) {
    const listId =
      selectedListId !== 'all' ? selectedListId : snapshot?.settings.defaultListId || 'general';
    let desc = tpl.descriptionMarkdown ?? '';
    if (!desc.trim() && tpl.items.length > 0) {
      desc = tpl.items.map((item) => `- [ ] ${item}`).join('\n');
    }
    const created = await api.createTask({
      title: tpl.name,
      listId,
      priority: 'medium',
      descriptionMarkdown: desc,
      subtasks: []
    });
    selectedTaskId = created.id;
    mobileTab = 'editor';
  }

  async function saveSelectedAsTemplate() {
    if (!selectedTask) return;
    await api.createTemplate({
      name: selectedTask.title,
      category: i18n.t('customTemplateCategory'),
      descriptionMarkdown: selectedTask.descriptionMarkdown,
      items: []
    });
  }

  async function handleExportMarkdown() {
    const { filename, content } = await api.exportListMarkdown(selectedListId);
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function duplicateSelectedTask() {
    if (!selectedTask) return;
    const created = await api.createTask({
      title: `${selectedTask.title} ${i18n.t('copySuffix')}`,
      listId: selectedTask.listId,
      priority: selectedTask.priority,
      dueDate: selectedTask.dueDate,
      printerName: selectedTask.printerName,
      project: selectedTask.project,
      tags: [...(selectedTask.tags ?? [])],
      descriptionMarkdown: selectedTask.descriptionMarkdown,
      subtasks: []
    });
    selectedTaskId = created.id;
  }

  async function handleImportMarkdownFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const text = await file.text();
    const items = parseMarkdownImport(text);
    if (items.length === 0) return;

    const targetListId =
      selectedListId !== 'all' ? selectedListId : snapshot?.settings.defaultListId || 'general';
    let lastCreatedId: string | null = null;
    for (const item of items) {
      const created = await api.createTask({
        title: item.title,
        listId: targetListId,
        completed: item.completed,
        pinned: item.pinned,
        priority: item.priority,
        dueDate: item.dueDate,
        printerName: item.printerName,
        project: item.project,
        descriptionMarkdown: item.descriptionMarkdown,
        subtasks: []
      });
      lastCreatedId = created.id;
    }
    if (lastCreatedId) selectedTaskId = lastCreatedId;
    saveStatus = i18n.t('importedCount', { count: items.length });
    setTimeout(() => {
      saveStatus = '';
    }, 2500);
  }

  function handleDownloadBackup() {
    if (!snapshot) return;
    const dateStr = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prusa-tasks-backup-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRestoreBackupFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as StateSnapshot;
      if (!parsed || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.lists)) {
        backupStatus = i18n.t('backupInvalid');
        return;
      }
      settingsOpen = false;
      confirmAction = {
        title: i18n.t('backupRestoreTitle'),
        message: i18n.t('backupRestoreMsg'),
        run: async () => {
          await api.restoreBackup(parsed);
          selectedTaskId = null;
          saveStatus = i18n.t('backupRestored');
          setTimeout(() => {
            saveStatus = '';
          }, 2500);
        }
      };
    } catch {
      backupStatus = i18n.t('backupInvalid');
    }
  }

  function handleDragStart(e: DragEvent, id: string) {
    draggingId = id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
    }
  }

  function handleDragOver(e: DragEvent, targetId: string) {
    if (!draggingId || draggingId === targetId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const nextPos: 'before' | 'after' = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    if (dragOverId !== targetId || dragPosition !== nextPos) {
      dragOverId = targetId;
      dragPosition = nextPos;
    }
  }

  async function handleDrop(e: DragEvent, targetId: string) {
    e.preventDefault();
    const sourceId = draggingId;
    const pos = dragPosition;
    draggingId = null;
    dragOverId = null;
    if (!sourceId || sourceId === targetId) return;

    const ids = filteredTasks.map((t) => t.id);
    const fromIdx = ids.indexOf(sourceId);
    if (fromIdx < 0) return;
    ids.splice(fromIdx, 1);
    let toIdx = ids.indexOf(targetId);
    if (toIdx < 0) return;
    if (pos === 'after') toIdx += 1;
    ids.splice(toIdx, 0, sourceId);
    await api.reorderTasks(ids);
  }

  function resetDrag() {
    draggingId = null;
    dragOverId = null;
    dropTargetListId = null;
    dropTargetProject = null;
  }

  async function handleDropOnList(e: DragEvent, list: TaskList) {
    e.preventDefault();
    const sourceId = draggingId;
    resetDrag();
    if (!sourceId) return;
    await api.updateTask(sourceId, { listId: list.id });
    showToast(i18n.t('movedToList', { name: list.name }));
  }

  async function handleDropOnProject(e: DragEvent, proj: string) {
    e.preventDefault();
    const sourceId = draggingId;
    resetDrag();
    if (!sourceId) return;
    await api.updateTask(sourceId, { project: proj });
    showToast(i18n.t('assignedToProject', { name: proj }));
  }

  function openExtensionsSettings() {
    if (typeof window !== 'undefined') {
      window.location.assign('/settings/extensions');
    }
  }
</script>

<div class="tasks-shell">
  <!-- NATIVE EXTENSION HEADER (Spoolman-Connect style) -->
  <header class="ext-header">
    <div class="ext-title-group">
      <h1>{i18n.t('appTitle')}</h1>
      <span class="ext-version">v{updateInfo.installed}</span>
    </div>

    <div class="ext-header-actions">
      {#if updateInfo.status === 'update-possible' && updateInfo.availableVersion}
        <button
          type="button"
          class="update-badge-btn"
          onclick={openExtensionsSettings}
          title={i18n.t('settingsExtensionsLink')}
        >
          {i18n.t('updateAvailable')} · {updateInfo.availableVersion}
        </button>
      {/if}

      <button
        type="button"
        class="sq-btn"
        title={i18n.t('settings')}
        aria-label={i18n.t('settings')}
        onclick={() => (settingsOpen = true)}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M10 12.75a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5Z"
            stroke="currentColor"
            stroke-width="1.5"
          />
          <path
            d="M16.15 10c0-.38-.04-.75-.1-1.1l1.6-1.25-1.5-2.6-1.92.77a6.35 6.35 0 0 0-1.9-1.1L12.05 2.7h-4.1l-.28 2.02a6.35 6.35 0 0 0-1.9 1.1l-1.92-.77-1.5 2.6 1.6 1.25a6.6 6.6 0 0 0 0 2.2l-1.6 1.25 1.5 2.6 1.92-.77c.56.47 1.2.84 1.9 1.1l.28 2.02h4.1l.28-2.02c.7-.26 1.34-.63 1.9-1.1l1.92.77 1.5-2.6-1.6-1.25c.06-.35.1-.72.1-1.1Z"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>
  </header>

  <!-- MOBILE TAB NAVIGATION (only visible < 900px, with smooth gliding pill) -->
  <nav class="mobile-tabs" aria-label="Navigation">
    <span
      class="mobile-tab-glider"
      style="transform: translateX({mobileTab === 'tasks' ? '0%' : mobileTab === 'editor' ? '100%' : '200%'})"
      aria-hidden="true"
    ></span>
    <button
      type="button"
      class:active={mobileTab === 'tasks'}
      onclick={() => (mobileTab = 'tasks')}
    >
      {i18n.t('mobileTabTasks')} ({filteredTasks.length})
    </button>
    <button
      type="button"
      class:active={mobileTab === 'editor'}
      onclick={() => (mobileTab = 'editor')}
    >
      {i18n.t('mobileTabEditor')}
    </button>
    <button
      type="button"
      class:active={mobileTab === 'manage'}
      onclick={() => (mobileTab = 'manage')}
    >
      {i18n.t('mobileTabManage')}
    </button>
  </nav>

  <!-- 3-COLUMN WORKSPACE (switches cleanly to active tab on mobile) -->
  <div class="tasks-page">
    <!-- LEFT COLUMN: New Task + Own Pills + Lists + Projects + Templates + Export -->
    <aside class="sidebar" class:mobile-active={mobileTab === 'manage'}>
      <div class="sidebar-section">
        <div class="section-title">{i18n.t('newTask')}</div>
        <form class="inline-add-row" onsubmit={handleCreateTask}>
          <input
            type="text"
            placeholder={i18n.t('quickAddPlaceholder')}
            bind:value={newTaskTitle}
            aria-label={i18n.t('newTaskBtn')}
          />
          <button
            type="submit"
            class="sq-btn primary"
            disabled={!newTaskTitle.trim()}
            title={i18n.t('newTaskBtn')}
            aria-label={i18n.t('newTaskBtn')}
          >
            <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M9 3.75V14.25M3.75 9H14.25" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </button>
        </form>
      </div>

      <div class="sidebar-section">
        <div class="section-title">{i18n.t('ownPills')}</div>
        <form class="pill-creator" onsubmit={handleCreateTag}>
          <div class="inline-add-row">
            <input type="text" placeholder={i18n.t('newPillPlaceholder')} bind:value={newTagName} aria-label={i18n.t('newPillPlaceholder')} />
            <button
              type="submit"
              class="sq-btn primary"
              disabled={!newTagName.trim()}
              title={i18n.t('createPill')}
              aria-label={i18n.t('createPill')}
            >
              <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path d="M9 3.75V14.25M3.75 9H14.25" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </div>
          <ColorPickerRow value={newTagColor} onchange={(c) => (newTagColor = c)} />
        </form>

        {#if (snapshot?.tags?.length ?? 0) > 0}
          <div class="sidebar-pills-scroll">
            {#each snapshot?.tags ?? [] as tag (tag.id)}
              <span class="custom-pill" style="--pill-color: {tag.color}">
                <span>{tag.name}</span>
                <button
                  type="button"
                  class="pill-del"
                  title={i18n.t('deletePill')}
                  onclick={() => api.deleteTag(tag.id)}
                >
                  ×
                </button>
              </span>
            {/each}
          </div>
        {/if}
      </div>

      <!-- LISTS (next to Projects & Templates, with rename + delete!) -->
      <div class="sidebar-section manage-section">
        <div class="section-head-row">
          <span class="section-title">{i18n.t('lists')}</span>
          <button
            type="button"
            class="sq-btn xs"
            title={i18n.t('newListBtn')}
            onclick={() => (showNewList = !showNewList)}
          >
            {showNewList ? '×' : '+'}
          </button>
        </div>

        {#if showNewList}
          <form class="new-list-form" onsubmit={handleCreateList}>
            <input type="text" placeholder={i18n.t('listNamePlaceholder')} bind:value={newListName} required />
            <div class="inline-add-row">
              <SelectMenu
                value={newListVisibility}
                ariaLabel={i18n.t('list')}
                options={[
                  { value: 'shared', label: i18n.t('visibilityShared') },
                  { value: 'private', label: i18n.t('visibilityPrivate') }
                ]}
                onchange={(v) => (newListVisibility = v as Visibility)}
              />
              <button type="submit" class="sq-btn primary" disabled={!newListName.trim()}>✓</button>
            </div>
          </form>
        {/if}

        <ul
          class="manage-list"
          ondragleave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              dropTargetListId = null;
            }
          }}
        >
          {#each snapshot?.lists ?? [] as list (list.id)}
            <li
              class:active-item={selectedListId === list.id}
              class:drop-target={dropTargetListId === list.id}
              ondragover={(e) => {
                if (draggingId) {
                  e.preventDefault();
                  dropTargetListId = list.id;
                }
              }}
              ondrop={(e) => handleDropOnList(e, list)}
            >
              {#if editingListId === list.id}
                <form class="inline-edit-row" onsubmit={commitRenameList}>
                  <input type="text" bind:value={editingListName} required />
                  <button type="submit" class="sq-btn xs primary" title={i18n.t('save')}>✓</button>
                  <button type="button" class="sq-btn xs" title={i18n.t('cancel')} onclick={() => (editingListId = null)}>×</button>
                </form>
              {:else}
                <button
                  type="button"
                  class="manage-item-btn"
                  onclick={() => {
                    selectedListId = selectedListId === list.id ? 'all' : list.id;
                    mobileTab = 'tasks';
                  }}
                >
                  <span class="item-name-text">{list.name} {list.visibility === 'private' ? '🔒' : ''}</span>
                </button>
                <button
                  type="button"
                  class="mini-icon-btn"
                  title={i18n.t('rename')}
                  onclick={() => startRenameList(list)}
                >
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.8 12.4 2.5 13.5l1.1-3.3 7.7-7.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
                  </svg>
                </button>
                {#if list.id !== 'general'}
                  <button
                    type="button"
                    class="mini-icon-btn danger"
                    title={i18n.t('delete')}
                    onclick={() => requestDeleteList(list)}
                  >
                    ×
                  </button>
                {/if}
              {/if}
            </li>
          {/each}
        </ul>
      </div>

      <!-- PROJECTS (right next to Lists & Templates, with create, rename, delete!) -->
      <div class="sidebar-section manage-section">
        <div class="section-head-row">
          <span class="section-title">{i18n.t('projects')}</span>
          <button
            type="button"
            class="sq-btn xs"
            title={i18n.t('newProjectBtn')}
            onclick={() => (showNewSidebarProject = !showNewSidebarProject)}
          >
            {showNewSidebarProject ? '×' : '+'}
          </button>
        </div>

        {#if showNewSidebarProject}
          <form class="inline-add-row mb-gap" onsubmit={handleCreateSidebarProject}>
            <input type="text" placeholder={i18n.t('projectPlaceholder')} bind:value={newSidebarProjectName} required />
            <button type="submit" class="sq-btn primary" disabled={!newSidebarProjectName.trim()}>✓</button>
          </form>
        {/if}

        {#if projects.length === 0}
          <p class="sidebar-empty">{i18n.t('noProjectsYet')}</p>
        {:else}
          <ul
            class="manage-list"
            ondragleave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                dropTargetProject = null;
              }
            }}
          >
            {#each projects as proj (proj)}
              <li
                class:active-item={filterProject === proj}
                class:drop-target={dropTargetProject === proj}
                ondragover={(e) => {
                  if (draggingId) {
                    e.preventDefault();
                    dropTargetProject = proj;
                  }
                }}
                ondrop={(e) => handleDropOnProject(e, proj)}
              >
                {#if editingProjectName === proj}
                  <form class="inline-edit-row" onsubmit={commitRenameProject}>
                    <input type="text" bind:value={editingProjectDraft} required />
                    <button type="submit" class="sq-btn xs primary" title={i18n.t('save')}>✓</button>
                    <button type="button" class="sq-btn xs" title={i18n.t('cancel')} onclick={() => (editingProjectName = null)}>×</button>
                  </form>
                {:else}
                  <button
                    type="button"
                    class="manage-item-btn"
                    onclick={() => {
                      filterProject = filterProject === proj ? 'all' : proj;
                      mobileTab = 'tasks';
                    }}
                  >
                    <span class="item-name-text">{proj}</span>
                  </button>
                  <button
                    type="button"
                    class="mini-icon-btn"
                    title={i18n.t('rename')}
                    onclick={() => startRenameProject(proj)}
                  >
                    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.8 12.4 2.5 13.5l1.1-3.3 7.7-7.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="mini-icon-btn danger"
                    title={i18n.t('delete')}
                    onclick={() => requestDeleteProject(proj)}
                  >
                    ×
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <!-- TEMPLATES -->
      <div class="sidebar-section templates-section">
        <div class="section-head-row">
          <span class="section-title">{i18n.t('templates')}</span>
          <button
            type="button"
            class="sq-btn xs"
            title={i18n.t('newTemplateBtn')}
            onclick={() => (showNewTemplate = !showNewTemplate)}
          >
            {showNewTemplate ? '×' : '+'}
          </button>
        </div>

        {#if showNewTemplate}
          <form class="new-template-form" onsubmit={handleCreateTemplate}>
            <input type="text" placeholder={i18n.t('templateNamePlaceholder')} bind:value={newTemplateName} required />
            <textarea
              rows="3"
              placeholder={i18n.t('templateItemsPlaceholder')}
              bind:value={newTemplateItems}
            ></textarea>
            <button type="submit" class="primary-sm-btn" disabled={!newTemplateName.trim()}>
              {i18n.t('saveTemplate')}
            </button>
          </form>
        {/if}

        <ul class="template-list">
          {#each snapshot?.templates ?? [] as tpl (tpl.id)}
            <li>
              <button
                type="button"
                class="tpl-apply-btn"
                onclick={() => applyTemplate(tpl)}
                title={i18n.t('applyTemplateTitle')}
              >
                + {tpl.name}
              </button>
              <button
                type="button"
                class="mini-icon-btn danger"
                title={i18n.t('deleteTemplateTitle')}
                onclick={() => api.deleteTemplate(tpl.id)}
              >
                ×
              </button>
            </li>
          {/each}
        </ul>
      </div>

      <div class="sidebar-footer">
        <input
          bind:this={mdImportInputEl}
          type="file"
          accept=".md,text/markdown,text/plain"
          class="hidden-file-input"
          onchange={handleImportMarkdownFile}
        />
        <div class="footer-btn-row">
          <button type="button" class="export-btn" onclick={handleExportMarkdown}>
            {i18n.t('exportMarkdown')}
          </button>
          <button
            type="button"
            class="import-btn"
            title={i18n.t('importMarkdown')}
            onclick={() => mdImportInputEl?.click()}
          >
            {i18n.t('importMarkdown')}
          </button>
        </div>
      </div>
    </aside>

    <!-- MIDDLE COLUMN: Search + Filters + Multi-Select Bulk Delete + Task List -->
    <section class="task-list-column" class:mobile-active={mobileTab === 'tasks'}>
      <div class="search-filter-bar">
        <input
          type="search"
          class="full-input"
          placeholder={i18n.t('searchPlaceholder')}
          bind:value={searchQuery}
          aria-label={i18n.t('searchPlaceholder')}
        />

        <div class="list-filter-row">
          <SelectMenu
            value={selectedListId}
            ariaLabel={i18n.t('filterList')}
            options={[
              {
                value: 'all',
                label: `${i18n.t('allTasks')} (${snapshot?.tasks.filter((t) => !t.completed).length ?? 0})`
              },
              ...(snapshot?.lists ?? []).map((list) => ({
                value: list.id,
                label: `${list.name}${list.visibility === 'private' ? ' 🔒' : ''} (${
                  snapshot?.tasks.filter((t) => t.listId === list.id && !t.completed).length ?? 0
                })`
              }))
            ]}
            onchange={(v) => (selectedListId = v)}
          />

          <button
            type="button"
            class="sq-btn"
            class:active-filter={selectMode}
            title={selectMode ? i18n.t('multiSelectStop') : i18n.t('multiSelectStart')}
            onclick={() => {
              selectMode = !selectMode;
              if (!selectMode) selectedBulkIds = [];
            }}
          >
            <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <rect x="2.5" y="2.5" width="13" height="13" rx="2.5" stroke="currentColor" stroke-width="1.5" />
              <path d="M5.5 9.2L7.8 11.5L12.5 6.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>

          <button
            type="button"
            class="sq-btn"
            class:active-filter={showMoreFilters ||
              filterStatus !== 'open' ||
              sortBy !== 'manual' ||
              filterPrinter !== 'all' ||
              filterProject !== 'all' ||
              filterTagId !== 'all'}
            title={i18n.t('moreFilters')}
            onclick={() => (showMoreFilters = !showMoreFilters)}
          >
            <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M2.5 4.5H15.5M5 9H13M7.5 13.5H10.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
          </button>
        </div>

        {#if selectMode}
          <div class="bulk-bar">
            <button
              type="button"
              class="bulk-select-all"
              onclick={() => {
                if (selectedBulkIds.length === filteredTasks.length) {
                  selectedBulkIds = [];
                } else {
                  selectedBulkIds = filteredTasks.map((t) => t.id);
                }
              }}
            >
              {selectedBulkIds.length === filteredTasks.length ? i18n.t('none') : i18n.t('all')} ({selectedBulkIds.length})
            </button>
            <button
              type="button"
              class="bulk-delete-btn"
              disabled={selectedBulkIds.length === 0}
              onclick={requestDeleteBulk}
            >
              {i18n.t('delete')} ({selectedBulkIds.length})
            </button>
          </div>
        {/if}

        {#if showMoreFilters}
          <div class="extra-filters-grid">
            <SelectMenu
              value={filterStatus}
              ariaLabel={i18n.t('status')}
              options={[
                { value: 'open', label: i18n.t('open') },
                { value: 'all', label: i18n.t('all') },
                { value: 'completed', label: i18n.t('completed') }
              ]}
              onchange={(v) => (filterStatus = v as 'open' | 'all' | 'completed')}
            />
            <SelectMenu
              value={filterPrinter}
              ariaLabel={i18n.t('printer')}
              options={[
                { value: 'all', label: i18n.t('allPrinters') },
                ...printers.map((p) => ({ value: p, label: p }))
              ]}
              onchange={(v) => (filterPrinter = v)}
            />
            <SelectMenu
              value={filterProject}
              ariaLabel={i18n.t('project')}
              options={[
                { value: 'all', label: i18n.t('allProjects') },
                ...projects.map((p) => ({ value: p, label: p }))
              ]}
              onchange={(v) => (filterProject = v)}
            />
            <SelectMenu
              value={filterTagId}
              ariaLabel={i18n.t('pills')}
              options={[
                { value: 'all', label: i18n.t('allPills') },
                ...(snapshot?.tags ?? []).map((tag) => ({ value: tag.id, label: tag.name }))
              ]}
              onchange={(v) => (filterTagId = v)}
            />
            <div class="sort-span-full">
              <SelectMenu
                value={sortBy}
                ariaLabel={i18n.t('sortByLabel')}
                options={[
                  { value: 'manual', label: `${i18n.t('sortByLabel')}: ${i18n.t('sortManual')}` },
                  { value: 'due', label: `${i18n.t('sortByLabel')}: ${i18n.t('sortDue')}` },
                  { value: 'priority', label: `${i18n.t('sortByLabel')}: ${i18n.t('sortPriority')}` }
                ]}
                onchange={(v) => (sortBy = v as SortByMode)}
              />
            </div>
          </div>
        {/if}
      </div>

      {#if loading}
        <div class="skeleton-list" aria-busy="true" aria-label={i18n.t('loading')}>
          {#each [1, 2, 3, 4, 5] as _}
            <div class="skeleton-row">
              <span class="sk-box"></span>
              <div class="sk-lines">
                <span class="sk-bar main"></span>
                <span class="sk-bar sub"></span>
              </div>
            </div>
          {/each}
        </div>
      {:else if error}
        <p class="error">{error}</p>
      {:else if filteredTasks.length === 0}
        <p class="muted">{i18n.t('noFilteredTasks')}</p>
      {:else}
        <ul
          class="tasks-scroll"
          ondragleave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              dragOverId = null;
            }
          }}
        >
          {#each filteredTasks as t (t.id)}
            {@const cl = countChecklists(t.descriptionMarkdown, t.subtasks)}
            <li
              class:selected={!selectMode && selectedTask?.id === t.id}
              class:bulk-selected={selectMode && selectedBulkIds.includes(t.id)}
              class:completed={t.completed}
              class:dragging={draggingId === t.id}
              class:drag-before={dragOverId === t.id && dragPosition === 'before'}
              class:drag-after={dragOverId === t.id && dragPosition === 'after'}
              draggable={!selectMode}
              ondragstart={(e) => handleDragStart(e, t.id)}
              ondragover={(e) => handleDragOver(e, t.id)}
              ondrop={(e) => handleDrop(e, t.id)}
              ondragend={resetDrag}
            >
              {#if selectMode}
                <Checkbox
                  checked={selectedBulkIds.includes(t.id)}
                  ariaLabel={`${i18n.t('selectTask')}: ${t.title}`}
                  onchange={() => toggleBulkId(t.id)}
                />
              {:else}
                <Checkbox
                  checked={t.completed}
                  ariaLabel={`${i18n.t('checkTask')}: ${t.title}`}
                  onchange={async (next) => {
                    await api.updateTask(t.id, { completed: next });
                    if (next) {
                      showToast(i18n.t('toastTaskCompleted'), () =>
                        api.updateTask(t.id, { completed: false })
                      );
                    }
                  }}
                />
              {/if}

              <button
                type="button"
                class="task-item-btn"
                onclick={() => {
                  if (selectMode) {
                    toggleBulkId(t.id);
                  } else {
                    selectedTaskId = t.id;
                    addingNewProject = false;
                    showDetailNewPill = false;
                    mobileTab = 'editor';
                  }
                }}
              >
                <span class="item-top">
                  <span class="item-title">
                    {t.title}
                    {#if t.pinned}
                      <svg class="pin-svg" viewBox="0 0 16 16" fill="currentColor" aria-label={i18n.t('pinned')}>
                        <path
                          d="M9.828 1.828a1 1 0 0 1 1.414 0l2.93 2.93a1 1 0 0 1-.242 1.608l-2.31 1.027-.848 2.544a1 1 0 0 1-1.656.39L7.414 8.62l-3.95 3.95a.75.75 0 1 1-1.06-1.06l3.95-3.95-1.707-1.707a1 1 0 0 1 .39-1.656l2.544-.848 1.027-2.31a1 1 0 0 1 1.22-.21Z"
                        />
                      </svg>
                    {/if}
                  </span>
                  <DueDateChip dueDate={t.dueDate} completed={t.completed} {timezone} compact />
                </span>
                {#if (t.tags?.length ?? 0) > 0 || t.printerName || t.project || cl.total > 0}
                  <span class="item-meta">
                    {#each (t.tags ?? [])
                      .map((id) => tagsById.get(id))
                      .filter((x): x is Tag => Boolean(x)) as tag (tag.id)}
                      <span class="custom-pill" style="--pill-color: {tag.color}">{tag.name}</span>
                    {/each}
                    {#if t.printerName}
                      <span class="tag">{t.printerName}</span>
                    {/if}
                    {#if t.project}
                      <span class="tag">{t.project}</span>
                    {/if}
                    {#if cl.total > 0}
                      <span class="tag">{cl.done} / {cl.total}</span>
                    {/if}
                  </span>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <!-- RIGHT COLUMN: Task Detail + Pills + Unified Dual-Mode Editor -->
    <main class="editor-column" class:mobile-active={mobileTab === 'editor'}>
      <button type="button" class="mobile-back-btn" onclick={() => (mobileTab = 'tasks')}>
        {i18n.t('backToTasks')}
      </button>

      {#if selectedTask}
        <div class="detail-header">
          <input
            type="text"
            class="title-input"
            value={selectedTask.title}
            onchange={(e) => patchSelected({ title: (e.currentTarget as HTMLInputElement).value })}
            aria-label={i18n.t('taskTitleLabel')}
          />
          <div class="header-actions">
            {#if saveStatus}
              <span class="save-badge">{saveStatus}</span>
            {/if}
            <button
              type="button"
              class="action-btn"
              class:pinned={selectedTask.pinned}
              onclick={() => patchSelected({ pinned: !selectedTask.pinned })}
            >
              {selectedTask.pinned ? i18n.t('pinned') : i18n.t('pin')}
            </button>
            <button type="button" class="action-btn" onclick={duplicateSelectedTask}>
              {i18n.t('duplicate')}
            </button>
            <button type="button" class="action-btn" onclick={saveSelectedAsTemplate}>
              {i18n.t('asTemplate')}
            </button>
            <HoldConfirmButton
              label={i18n.t('delete')}
              onconfirm={() => deleteTaskWithUndo(selectedTask)}
            />
          </div>
        </div>

        <div class="meta-grid">
          <div class="meta-field">
            <span>{i18n.t('priority')}</span>
            <SelectMenu
              value={selectedTask.priority}
              ariaLabel={i18n.t('priority')}
              options={[
                { value: 'high', label: i18n.t('prioHigh') },
                { value: 'medium', label: i18n.t('prioMedium') },
                { value: 'low', label: i18n.t('prioLow') }
              ]}
              onchange={(v) => patchSelected({ priority: v as Priority })}
            />
          </div>

          <div class="meta-field">
            <span>{i18n.t('dueDate')}</span>
            <DatePicker
              value={selectedTask.dueDate ?? ''}
              ariaLabel={i18n.t('dueDate')}
              onchange={(v) => patchSelected({ dueDate: v })}
            />
          </div>

          <div class="meta-field">
            <span>{i18n.t('printer')}</span>
            <SelectMenu
              value={selectedTask.printerName ?? ''}
              ariaLabel={i18n.t('printer')}
              options={[
                { value: '', label: i18n.t('noPrinter') },
                ...printers.map((p) => ({ value: p, label: p }))
              ]}
              onchange={(v) => patchSelected({ printerName: v })}
            />
          </div>

          <div class="meta-field">
            <span>{i18n.t('project')}</span>
            {#if addingNewProject}
              <form class="inline-add-row" onsubmit={commitNewProject}>
                <input
                  type="text"
                  placeholder={i18n.t('projectPlaceholder')}
                  bind:value={customProjectInput}
                  aria-label={i18n.t('projectPlaceholder')}
                />
                <button type="submit" class="sq-btn primary" title={i18n.t('saveProject')}>✓</button>
              </form>
            {:else}
              <SelectMenu
                value={selectedTask.project ?? ''}
                ariaLabel={i18n.t('project')}
                options={[
                  { value: '', label: i18n.t('noProject') },
                  ...projects.map((proj) => ({ value: proj, label: proj })),
                  { value: '__new__', label: i18n.t('newProjectOption') }
                ]}
                onchange={(v) => handleProjectChange(v)}
              />
            {/if}
          </div>
        </div>

        <div class="task-pills-bar">
          <span class="pills-label">{i18n.t('pills')}:</span>
          {#each snapshot?.tags ?? [] as tag (tag.id)}
            <button
              type="button"
              class="custom-pill selectable"
              class:selected={(selectedTask.tags ?? []).includes(tag.id)}
              style="--pill-color: {tag.color}"
              onclick={() => toggleTaskTag(tag.id)}
            >
              {tag.name}
            </button>
          {/each}
          <button
            type="button"
            class="add-pill-btn"
            onclick={() => (showDetailNewPill = !showDetailNewPill)}
          >
            {showDetailNewPill ? `× ${i18n.t('cancel')}` : i18n.t('addPill')}
          </button>
        </div>

        {#if showDetailNewPill}
          <form class="detail-pill-popover" onsubmit={handleDetailCreatePill}>
            <input
              type="text"
              placeholder={i18n.t('newPillPlaceholder')}
              bind:value={detailNewPillName}
              aria-label={i18n.t('newPillPlaceholder')}
            />
            <ColorPickerRow
              compact
              value={detailNewPillColor}
              onchange={(c) => (detailNewPillColor = c)}
            />
            <button type="submit" class="primary-sm-btn" disabled={!detailNewPillName.trim()}>
              {i18n.t('add')}
            </button>
          </form>
        {/if}

        <DualModeEditor
          value={selectedTask.descriptionMarkdown}
          task={selectedTask}
          {timezone}
          onchange={(md) => patchSelected({ descriptionMarkdown: md })}
        />
      {:else}
        <div class="empty-detail">
          <p>{i18n.t('selectOrCreateHint')}</p>
        </div>
      {/if}
    </main>
  </div>
</div>

<!-- SETTINGS MODAL -->
{#if settingsOpen}
  <div
    use:portal
    class="settings-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) settingsOpen = false;
    }}
  >
    <div class="settings-dialog" role="dialog" aria-modal="true" aria-label={i18n.t('settingsTitle')}>
      <header class="settings-header">
        <h3>{i18n.t('settingsTitle')}</h3>
        <button
          type="button"
          class="sq-btn"
          aria-label={i18n.t('close')}
          onclick={() => (settingsOpen = false)}
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
      </header>

      <div class="settings-body">
        <div class="settings-field">
          <span>{i18n.t('settingsLanguage')}</span>
          <SelectMenu
            value={i18n.pref}
            ariaLabel={i18n.t('settingsLanguage')}
            options={[
              { value: 'auto', label: i18n.t('settingsLangAuto') },
              { value: 'de', label: i18n.t('settingsLangDe') },
              { value: 'en', label: i18n.t('settingsLangEn') }
            ]}
            onchange={(v) => i18n.setPref(v as LangPref)}
          />
        </div>

        <div class="settings-field">
          <span>{i18n.t('settingsTimezone')}</span>
          <div class="settings-readonly">{timezone}</div>
        </div>

        <div class="settings-toggle-row">
          <div class="toggle-text">
            <span class="toggle-title">{i18n.t('settingsAnimations')}</span>
            <span class="toggle-hint">{i18n.t('settingsAnimationsHint')}</span>
          </div>
          <ToggleSwitch
            checked={motion.enabled}
            ariaLabel={i18n.t('settingsAnimations')}
            onchange={(v) => motion.setEnabled(v)}
          />
        </div>

        <div class="settings-field">
          <span>{i18n.t('backupTitle')}</span>
          <input
            bind:this={backupRestoreInputEl}
            type="file"
            accept=".json,application/json"
            class="hidden-file-input"
            onchange={handleRestoreBackupFile}
          />
          <div class="backup-btn-row">
            <button type="button" class="ext-manage-btn" onclick={handleDownloadBackup}>
              {i18n.t('backupDownload')}
            </button>
            <button
              type="button"
              class="ext-manage-btn"
              onclick={() => {
                backupStatus = '';
                backupRestoreInputEl?.click();
              }}
            >
              {i18n.t('backupRestore')}
            </button>
          </div>
          {#if backupStatus}
            <span class="backup-error">{backupStatus}</span>
          {/if}
        </div>

        {#if completedTasksAll.length > 0}
          <HoldConfirmButton
            fullWidth
            label={`${i18n.t('clearCompleted')} (${completedTasksAll.length})`}
            onconfirm={clearCompletedTasks}
          />
        {/if}

        <button type="button" class="ext-manage-btn" onclick={openExtensionsSettings}>
          {i18n.t('settingsExtensionsLink')}
        </button>
      </div>
    </div>
  </div>
{/if}

<ConfirmModal
  open={confirmAction !== null}
  title={confirmAction?.title ?? ''}
  message={confirmAction?.message ?? ''}
  oncancel={() => (confirmAction = null)}
  onconfirm={async () => {
    const fn = confirmAction?.run;
    confirmAction = null;
    if (fn) await fn();
  }}
/>

<UndoToast
  message={toastMessage}
  onundo={toastUndo}
  ondismiss={() => {
    toastMessage = null;
    toastUndo = null;
  }}
/>

<style>
  .tasks-shell {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 680px;
    padding: 1.25rem 1.5rem 1.5rem;
    gap: 1rem;
    background: transparent;
    color: var(--foreground, #f4f4f5);
    box-sizing: border-box;
  }

  .ext-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding-bottom: 0.7rem;
    border-bottom: 1px solid var(--border, rgba(128, 128, 128, 0.2));
  }
  .ext-title-group {
    display: flex;
    align-items: baseline;
    gap: 0.55rem;
  }
  .ext-title-group h1 {
    margin: 0;
    font-size: 1.55rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--foreground, #f4f4f5);
  }
  .ext-version {
    font-size: 0.82rem;
    font-weight: 500;
    color: var(--muted-foreground, #8e8e98);
  }
  .ext-header-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .update-badge-btn {
    height: 36px;
    padding: 0 0.85rem;
    border-radius: 0.48rem;
    background: color-mix(in srgb, var(--primary, #fa6831) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--primary, #fa6831) 65%, transparent);
    color: var(--primary, #fa6831);
    font-size: 0.84rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }

  .mobile-tabs {
    display: none;
  }
  .mobile-back-btn {
    display: none;
  }

  .tasks-page {
    display: grid;
    grid-template-columns: 270px 330px minmax(0, 1fr);
    gap: 1.1rem;
    flex: 1;
    min-height: 0;
  }

  .sidebar,
  .task-list-column,
  .editor-column {
    background: color-mix(in srgb, var(--card, #161619) 65%, transparent);
    color: var(--card-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.2));
    border-radius: 0.7rem;
    padding: 1.05rem;
    display: flex;
    flex-direction: column;
    gap: 0.95rem;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .sidebar::-webkit-scrollbar,
  .editor-column::-webkit-scrollbar,
  .tasks-scroll::-webkit-scrollbar,
  .manage-list::-webkit-scrollbar,
  .template-list::-webkit-scrollbar,
  .sidebar-pills-scroll::-webkit-scrollbar {
    display: none;
  }
  .task-list-column {
    overflow: hidden;
  }
  .editor-column {
    padding: 1.25rem 1.45rem;
  }

  .section-title {
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted-foreground, #9b9ba6);
    margin-bottom: 0.4rem;
  }
  .section-head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 26px;
    margin-bottom: 0.35rem;
  }
  .section-head-row .section-title {
    margin: 0;
    line-height: 1;
    display: inline-flex;
    align-items: center;
  }
  .mb-gap {
    margin-bottom: 0.45rem;
  }

  .inline-add-row,
  .inline-edit-row {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    width: 100%;
  }
  .inline-add-row input,
  .inline-edit-row input,
  .full-input,
  .new-list-form input,
  .meta-grid input,
  .new-template-form input,
  .new-template-form textarea,
  .detail-pill-popover input {
    background: var(--background, transparent);
    border: 1px solid var(--border, rgba(128, 128, 128, 0.28));
    border-radius: 0.48rem;
    padding: 0.46rem 0.68rem;
    color: var(--foreground, #f4f4f5);
    font-size: 0.89rem;
    font-family: inherit;
    box-sizing: border-box;
  }
  .inline-edit-row input {
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0.25rem 0.5rem;
    font-size: 0.85rem;
  }
  .inline-add-row input {
    flex: 1;
    min-width: 0;
    height: 36px;
    box-sizing: border-box;
  }
  .full-input {
    width: 100%;
    height: 36px;
  }
  .inline-add-row input:focus,
  .inline-edit-row input:focus,
  .full-input:focus,
  .new-list-form input:focus,
  .new-template-form input:focus,
  .new-template-form textarea:focus,
  .detail-pill-popover input:focus {
    outline: none;
    border-color: var(--primary, #fa6831);
  }

  .new-list-form {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    margin-bottom: 0.45rem;
  }

  .sq-btn {
    width: 36px;
    height: 36px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 0.48rem;
    background: var(--muted, rgba(128, 128, 128, 0.12));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    color: var(--foreground, #f4f4f5);
    font-size: 1rem;
    cursor: pointer;
  }
  .sq-btn.xs {
    width: 26px;
    height: 26px;
    line-height: 1;
    border-radius: 0.38rem;
    font-size: 0.95rem;
  }
  .sq-btn svg {
    width: 16px;
    height: 16px;
  }
  .sq-btn.primary {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
    color: var(--primary-foreground, #ffffff);
  }
  .sq-btn.active-filter {
    border-color: var(--primary, #fa6831);
    color: var(--primary, #fa6831);
  }
  .sq-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .pill-creator {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }
  .sidebar-pills-scroll {
    display: flex;
    flex-wrap: wrap;
    gap: 0.38rem;
    margin-top: 0.6rem;
    max-height: 92px;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
    padding-right: 0.1rem;
  }

  .manage-list,
  .template-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
    max-height: 102px;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .manage-list li,
  .template-list li {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    border-radius: 0.4rem;
  }
  .manage-list li.active-item .manage-item-btn {
    color: var(--primary, #fa6831);
    font-weight: 500;
  }
  .manage-list li.drop-target {
    background: color-mix(in srgb, var(--primary, #fa6831) 16%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary, #fa6831) 60%, transparent);
    border-radius: 0.42rem;
  }
  .sort-span-full {
    grid-column: 1 / -1;
  }
  .manage-item-btn,
  .tpl-apply-btn {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: none;
    color: var(--foreground, #e4e4e7);
    padding: 0.36rem 0.4rem 0.36rem 0;
    border-radius: 0.4rem;
    font-size: 0.88rem;
    cursor: pointer;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .manage-item-btn:hover,
  .tpl-apply-btn:hover {
    background: var(--muted, rgba(128, 128, 128, 0.14));
    padding-left: 0.35rem;
  }
  .mini-icon-btn {
    width: 24px;
    height: 24px;
    padding: 0;
    border-radius: 0.35rem;
    background: transparent;
    border: none;
    color: var(--muted-foreground, #71717a);
    font-size: 0.98rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .mini-icon-btn svg {
    width: 13px;
    height: 13px;
  }
  .mini-icon-btn:hover {
    color: var(--foreground, #ffffff);
    background: var(--muted, rgba(128, 128, 128, 0.16));
  }
  .mini-icon-btn.danger:hover {
    color: var(--destructive-text, #ef4444);
    background: var(--destructive-surface, rgba(239, 68, 68, 0.12));
  }
  .sidebar-empty {
    margin: 0.1rem 0;
    font-size: 0.82rem;
    color: var(--muted-foreground, #8e8e98);
  }

  .new-template-form {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    margin-bottom: 0.55rem;
  }
  .primary-sm-btn {
    background: var(--primary, #fa6831);
    color: var(--primary-foreground, #ffffff);
    border: none;
    border-radius: 0.45rem;
    padding: 0.42rem 0.85rem;
    font-size: 0.84rem;
    font-weight: 500;
    cursor: pointer;
  }
  .primary-sm-btn:disabled {
    opacity: 0.45;
  }

  .sidebar-footer {
    margin-top: auto;
    padding-top: 0.35rem;
  }
  .hidden-file-input {
    display: none;
  }
  .footer-btn-row {
    display: flex;
    gap: 0.4rem;
  }
  .export-btn,
  .import-btn,
  .action-btn {
    background: var(--muted, rgba(128, 128, 128, 0.12));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    color: var(--foreground, #f4f4f5);
    border-radius: 0.45rem;
    padding: 0.44rem 0.68rem;
    font-size: 0.82rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .export-btn {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .import-btn {
    flex-shrink: 0;
  }
  .export-btn:hover,
  .import-btn:hover,
  .action-btn:hover {
    border-color: var(--primary, #fa6831);
  }
  .backup-btn-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.45rem;
  }
  .backup-error {
    color: var(--destructive-text, #ef4444);
    font-size: 0.8rem;
  }
  .action-btn.pinned {
    background: rgba(250, 104, 49, 0.16);
    border-color: var(--primary, #fa6831);
    color: var(--primary, #fa6831);
  }

  .search-filter-bar {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .list-filter-row {
    display: flex;
    gap: 0.4rem;
    align-items: center;
  }
  .list-filter-row :global(.select-trigger),
  .inline-add-row :global(.select-trigger) {
    flex: 1;
    min-width: 0;
  }
  .bulk-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
    padding: 0.4rem 0.55rem;
    background: var(--muted, rgba(128, 128, 128, 0.12));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    border-radius: 0.48rem;
  }
  .bulk-select-all {
    background: none;
    border: none;
    color: var(--foreground, #e4e4e7);
    font-size: 0.84rem;
    cursor: pointer;
  }
  .bulk-delete-btn {
    background: #dc2626;
    color: #ffffff;
    border: none;
    border-radius: 0.4rem;
    padding: 0.34rem 0.75rem;
    font-size: 0.82rem;
    font-weight: 500;
    cursor: pointer;
  }
  .bulk-delete-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .extra-filters-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.4rem;
  }

  .tasks-scroll {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
    flex: 1;
  }
  .tasks-scroll li {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 0.65rem;
    padding: 0.65rem 0.7rem;
    border-radius: 0.52rem;
    background: transparent;
    border: 1px solid var(--border, rgba(128, 128, 128, 0.18));
    cursor: grab;
    transition: background 0.12s ease, opacity 0.12s ease;
  }
  .tasks-scroll li:hover {
    background: var(--muted, rgba(128, 128, 128, 0.08));
  }
  .tasks-scroll li.selected,
  .tasks-scroll li.bulk-selected {
    border-color: var(--primary, #fa6831);
    background: color-mix(in srgb, var(--primary, #fa6831) 6%, transparent);
  }
  .tasks-scroll li.dragging {
    opacity: 0.42;
  }
  .tasks-scroll li.drag-before::before,
  .tasks-scroll li.drag-after::after {
    content: '';
    position: absolute;
    left: 10px;
    right: 10px;
    height: 2px;
    border-radius: 9999px;
    background: var(--primary, #fa6831);
    pointer-events: none;
  }
  .tasks-scroll li.drag-before::before {
    top: -2px;
  }
  .tasks-scroll li.drag-after::after {
    bottom: -2px;
  }
  .tasks-scroll li.completed {
    opacity: 0.55;
  }
  .task-item-btn {
    flex: 1;
    min-width: 0;
    background: none;
    border: none;
    padding: 0;
    color: inherit;
    text-align: left;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }
  .item-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .item-title {
    font-size: 0.95rem;
    font-weight: 500;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
  }
  .pin-svg {
    width: 12px;
    height: 12px;
    color: var(--primary, #fa6831);
    flex-shrink: 0;
  }
  .item-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .tag {
    font-size: 0.75rem;
    padding: 0.1rem 0.46rem;
    border-radius: 0.35rem;
    background: var(--muted, rgba(128, 128, 128, 0.15));
    color: var(--foreground, #e4e4e7);
  }

  .detail-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }
  .title-input {
    flex: 1;
    min-width: 180px;
    background: transparent;
    border: none;
    border-bottom: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    color: var(--foreground, #ffffff);
    font-size: 1.42rem;
    font-weight: 600;
    padding: 0.28rem 0;
  }
  .title-input:focus {
    outline: none;
    border-bottom-color: var(--primary, #fa6831);
  }
  .header-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .save-badge {
    font-size: 0.8rem;
    color: var(--muted-foreground, #a1a1aa);
  }

  .meta-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.65rem;
  }
  .meta-grid .meta-field {
    display: flex;
    flex-direction: column;
    gap: 0.26rem;
    font-size: 0.78rem;
    color: var(--muted-foreground, #a1a1aa);
  }

  .task-pills-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }
  .pills-label {
    font-size: 0.82rem;
    color: var(--muted-foreground, #a1a1aa);
  }
  .add-pill-btn {
    background: transparent;
    border: 1px dashed var(--border, rgba(128, 128, 128, 0.35));
    color: var(--foreground, #d4d4d8);
    border-radius: 9999px;
    padding: 0.16rem 0.62rem;
    font-size: 0.78rem;
    cursor: pointer;
  }
  .add-pill-btn:hover {
    border-color: var(--primary, #fa6831);
    color: var(--primary, #fa6831);
  }
  .detail-pill-popover {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.6rem;
    padding: 0.65rem 0.8rem;
    background: var(--muted, rgba(128, 128, 128, 0.1));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    border-radius: 0.5rem;
  }
  .detail-pill-popover input {
    flex: 1;
    min-width: 140px;
  }

  .custom-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.18rem 0.62rem;
    border-radius: 9999px;
    font-size: 0.78rem;
    font-weight: 500;
    background: color-mix(in srgb, var(--pill-color, #fa6831) 20%, transparent);
    color: var(--foreground, #f4f4f5);
    border: 1px solid color-mix(in srgb, var(--pill-color, #fa6831) 60%, transparent);
  }
  .custom-pill.selectable {
    cursor: pointer;
    opacity: 0.5;
  }
  .custom-pill.selectable.selected {
    opacity: 1;
    box-shadow: 0 0 0 1px var(--pill-color, #fa6831);
  }
  .pill-del {
    background: none;
    border: none;
    color: inherit;
    padding: 0;
    font-size: 0.9rem;
    line-height: 1;
    cursor: pointer;
    opacity: 0.75;
  }

  .muted,
  .empty-detail {
    color: var(--muted-foreground, #a1a1aa);
    font-size: 0.92rem;
  }
  .error {
    color: var(--destructive-text, #ef4444);
    font-size: 0.92rem;
  }

  /* Settings modal */
  .settings-backdrop {
    position: fixed;
    inset: 0;
    z-index: 10020;
    background: rgba(0, 0, 0, 0.58);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
  }
  .settings-dialog {
    width: 100%;
    max-width: 420px;
    background: var(--popover, var(--card, #18181c));
    color: var(--popover-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #2e2e37);
    border-radius: 0.85rem;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  .settings-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.9rem 1.15rem;
    border-bottom: 1px solid var(--border, #272730);
  }
  .settings-header h3 {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
  }
  .settings-body {
    padding: 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.95rem;
  }
  .settings-field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    font-size: 0.82rem;
    color: var(--muted-foreground, #a1a1aa);
  }
  .settings-readonly {
    height: 36px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    background: var(--muted, rgba(128, 128, 128, 0.12));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
    border-radius: 0.5rem;
    padding: 0 0.7rem;
    color: var(--foreground, #f4f4f5);
    font-size: 0.88rem;
  }
  .ext-manage-btn {
    margin-top: 0.25rem;
    background: var(--muted, #23232b);
    border: 1px solid var(--border, #32323d);
    color: var(--foreground, #f4f4f5);
    border-radius: 0.48rem;
    padding: 0.52rem 0.85rem;
    font-size: 0.88rem;
    cursor: pointer;
    text-align: center;
  }
  .ext-manage-btn:hover {
    border-color: var(--primary, #fa6831);
  }
  .settings-toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.55rem 0.7rem;
    border-radius: 0.5rem;
    background: var(--muted, rgba(128, 128, 128, 0.1));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.22));
    cursor: pointer;
  }
  .toggle-text {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }
  .toggle-title {
    font-size: 0.88rem;
    font-weight: 500;
    color: var(--foreground, #f4f4f5);
  }
  .toggle-hint {
    font-size: 0.75rem;
    color: var(--muted-foreground, #9b9ba6);
  }

  .skeleton-list {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 0.4rem 0.1rem;
  }
  .skeleton-row {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.65rem 0.7rem;
    border-radius: 0.52rem;
    border: 1px solid var(--border, rgba(128, 128, 128, 0.16));
  }
  .sk-box {
    width: 19px;
    height: 19px;
    border-radius: 5px;
    background: var(--muted, rgba(128, 128, 128, 0.18));
    flex-shrink: 0;
    animation: sk-pulse 1.3s ease-in-out infinite;
  }
  .sk-lines {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
  }
  .sk-bar {
    height: 10px;
    border-radius: 9999px;
    background: var(--muted, rgba(128, 128, 128, 0.18));
    animation: sk-pulse 1.3s ease-in-out infinite;
  }
  .sk-bar.main {
    width: 65%;
  }
  .sk-bar.sub {
    width: 35%;
    height: 8px;
  }
  @keyframes sk-pulse {
    0%,
    100% {
      opacity: 0.45;
    }
    50% {
      opacity: 0.9;
    }
  }

  /* Tablet */
  @media (max-width: 1180px) {
    .tasks-page {
      grid-template-columns: 240px 290px minmax(0, 1fr);
    }
    .meta-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  /* Mobile: clean 1-column tab navigation instead of 3 stacked panels */
  @media (max-width: 900px) {
    .tasks-shell {
      padding: 0.85rem;
      min-height: 0;
    }
    .ext-title-group h1 {
      font-size: 1.3rem;
    }
    .mobile-tabs {
      position: relative;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      background: var(--muted, rgba(128, 128, 128, 0.12));
      border: 1px solid var(--border, rgba(128, 128, 128, 0.22));
      border-radius: 0.55rem;
      padding: 0.22rem;
    }
    .mobile-tab-glider {
      position: absolute;
      top: 0.22rem;
      bottom: 0.22rem;
      left: 0.22rem;
      width: calc((100% - 0.44rem) / 3);
      border-radius: 0.4rem;
      background: color-mix(in srgb, var(--primary, #fa6831) 18%, var(--card, #272730));
      border: 1px solid color-mix(in srgb, var(--primary, #fa6831) 55%, transparent);
      box-sizing: border-box;
      pointer-events: none;
      transition: transform 210ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .mobile-tabs button {
      position: relative;
      z-index: 1;
      background: transparent;
      border: 1px solid transparent;
      color: var(--muted-foreground, #a1a1aa);
      padding: 0.5rem 0.4rem;
      border-radius: 0.4rem;
      font-size: 0.88rem;
      font-weight: 500;
      cursor: pointer;
    }
    .mobile-tabs button.active {
      color: var(--foreground, #ffffff);
      font-weight: 600;
    }
    @media (prefers-reduced-motion: reduce) {
      .mobile-tab-glider,
      .sk-box,
      .sk-bar {
        transition: none;
        animation: none;
      }
    }
    :global([data-tasks-no-motion='true']) .mobile-tab-glider,
    :global([data-tasks-no-motion='true']) .sk-box,
    :global([data-tasks-no-motion='true']) .sk-bar {
      transition: none;
      animation: none;
    }
    .tasks-page {
      grid-template-columns: 1fr;
    }
    .sidebar,
    .task-list-column,
    .editor-column {
      display: none;
      padding: 0.9rem;
    }
    .sidebar.mobile-active,
    .task-list-column.mobile-active,
    .editor-column.mobile-active {
      display: flex;
    }
    .mobile-back-btn {
      display: inline-flex;
      align-self: flex-start;
      background: var(--muted, rgba(128, 128, 128, 0.14));
      border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
      color: var(--foreground, #f4f4f5);
      border-radius: 0.45rem;
      padding: 0.4rem 0.75rem;
      font-size: 0.86rem;
      cursor: pointer;
    }
    .meta-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .manage-list,
    .template-list {
      max-height: none;
    }
  }
</style>
