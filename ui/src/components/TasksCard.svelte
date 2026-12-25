<script lang="ts">
  import { onMount } from 'svelte';
  import type { CardProps } from '@prusa/connect-ui/slots';
  import { TasksApiClient, subscribeTaskUpdates } from '../lib/api';
  import { countChecklists } from '../lib/checklist';
  import { getDueChip } from '../lib/dueDate';
  import { getFleetPrinters, resolveTasksPageHref } from '../lib/hostContext';
  import { i18n } from '../lib/i18n.svelte';
  import { markdownToHtml } from '../lib/markdown';
  import type {
    CompletedMode,
    DueFilterMode,
    GroupByMode,
    Priority,
    SortByMode,
    StateSnapshot,
    Tag,
    Task,
    TasksCardConfig
  } from '../lib/types';
  import Checkbox from './Checkbox.svelte';
  import DueDateChip from './DueDateChip.svelte';
  import TaskModal from './TaskModal.svelte';
  import UndoToast from './UndoToast.svelte';

  let { config = {}, title = '', editing = false }: CardProps = $props();

  const cardConfig = $derived(config as TasksCardConfig);
  const api = new TasksApiClient();

  let snapshot = $state<StateSnapshot | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);

  let completedExpanded = $state(false);
  let groupByOverride = $state<GroupByMode | null>(null);
  let expandedTaskIds = $state<Record<string, boolean>>({});

  let modalOpen = $state(false);
  let modalTask = $state<Task | null>(null);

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

  // Stable Drag & Drop state (zero flicker, zero layout shift)
  let draggingId = $state<string | null>(null);
  let dragOverId = $state<string | null>(null);
  let dragPosition = $state<'before' | 'after'>('before');

  const timezone = $derived(snapshot?.settings.timezone || 'Europe/Berlin');
  const cardTitle = $derived(title?.trim() || cardConfig.title?.trim() || i18n.t('appTitle'));
  const completedMode = $derived<CompletedMode>(
    cardConfig.completed_mode ?? (cardConfig.show_completed ? 'always' : 'collapsible')
  );
  const groupBy = $derived<GroupByMode>(groupByOverride ?? cardConfig.group_by ?? 'none');
  const dueFilter = $derived<DueFilterMode>(cardConfig.due_filter ?? 'all');
  const sortBy = $derived<SortByMode>(cardConfig.sort_by ?? 'manual');
  const maxItems = $derived(cardConfig.max_items ?? 25);

  const tagsById = $derived.by(() => {
    const m = new Map<string, Tag>();
    for (const tag of snapshot?.tags ?? []) m.set(tag.id, tag);
    return m;
  });

  const listsById = $derived.by(() => {
    const m = new Map<string, string>();
    for (const l of snapshot?.lists ?? []) m.set(l.id, l.name);
    return m;
  });

  const availablePrinters = $derived.by(() => {
    const names = new Set<string>();
    for (const p of getFleetPrinters()) names.add(p.name);
    for (const t of snapshot?.tasks ?? []) {
      if (t.printerName) names.add(t.printerName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  });

  const availableProjects = $derived.by(() => {
    const set = new Set<string>();
    for (const t of snapshot?.tasks ?? []) {
      if (t.project) set.add(t.project);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  const baseFilteredTasks = $derived.by(() => {
    if (!snapshot) return [];
    return snapshot.tasks.filter((t) => {
      if (cardConfig.list_id && cardConfig.list_id !== 'all' && t.listId !== cardConfig.list_id)
        return false;
      if (cardConfig.printer_name && t.printerName !== cardConfig.printer_name) return false;
      return true;
    });
  });

  function sortTasks(list: Task[]): Task[] {
    const prioRank = (p: Priority) => (p === 'high' ? 0 : p === 'medium' ? 1 : 2);
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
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
  }

  const openTasks = $derived.by(() => {
    let list = baseFilteredTasks.filter((t) => !t.completed);
    if (dueFilter === 'today_overdue') {
      list = list.filter((t) => {
        const tone = getDueChip(t.dueDate, false, timezone).tone;
        return tone === 'today' || tone === 'overdue';
      });
    }
    return sortTasks(list).slice(0, maxItems);
  });
  const completedTasks = $derived(sortTasks(baseFilteredTasks.filter((t) => t.completed)));
  const openCount = $derived(openTasks.length);
  const completedCount = $derived(completedTasks.length);

  interface TaskGroup {
    heading: string;
    tasks: Task[];
    doneCount?: number;
    totalCount?: number;
  }

  const groupedOpenTasks = $derived.by<TaskGroup[]>(() => {
    if (groupBy === 'none') {
      return [{ heading: '', tasks: openTasks }];
    }
    const otherLabel = i18n.t('other');
    const generalLabel = i18n.t('general');
    const map = new Map<string, Task[]>();
    for (const t of openTasks) {
      const key =
        groupBy === 'project'
          ? t.project?.trim() || otherLabel
          : listsById.get(t.listId) || generalLabel;
      const arr = map.get(key) ?? [];
      arr.push(t);
      map.set(key, arr);
    }

    // Compute per-project progress (open + completed) when grouping by project
    const projectTotals = new Map<string, { done: number; total: number }>();
    if (groupBy === 'project') {
      for (const t of baseFilteredTasks) {
        const key = t.project?.trim() || otherLabel;
        const cur = projectTotals.get(key) ?? { done: 0, total: 0 };
        cur.total += 1;
        if (t.completed) cur.done += 1;
        projectTotals.set(key, cur);
      }
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => {
        if (a === otherLabel) return 1;
        if (b === otherLabel) return -1;
        return a.localeCompare(b);
      })
      .map(([heading, tasks]) => {
        const prog = groupBy === 'project' ? projectTotals.get(heading) : undefined;
        return {
          heading,
          tasks,
          doneCount: prog?.done,
          totalCount: prog?.total
        };
      });
  });

  async function refresh() {
    try {
      snapshot = await api.getState();
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : i18n.t('loadFailed');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    refresh();
    return subscribeTaskUpdates(() => {
      refresh();
    });
  });

  function cycleGroupBy() {
    if (editing) return;
    const order: GroupByMode[] = ['none', 'project', 'list'];
    groupByOverride = order[(order.indexOf(groupBy) + 1) % order.length];
  }

  async function toggleTask(task: Task, next: boolean) {
    if (editing) return;
    await api.updateTask(task.id, { completed: next });
    if (next) {
      showToast(i18n.t('toastTaskCompleted'), () => api.updateTask(task.id, { completed: false }));
    }
  }

  async function togglePin(task: Task) {
    if (editing) return;
    await api.updateTask(task.id, { pinned: !task.pinned });
  }

  async function toggleLegacySubtask(task: Task, subtaskId: string, next: boolean) {
    if (editing) return;
    await api.updateSubtask(task.id, subtaskId, { completed: next });
  }

  async function handleExpandedMdClick(task: Task, e: MouseEvent) {
    if (editing) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 1-click copy on code blocks
    const pre = target.closest('pre');
    if (pre && navigator?.clipboard) {
      const text = (pre.querySelector('code')?.textContent ?? pre.textContent ?? '').trim();
      if (text) {
        navigator.clipboard.writeText(text).catch(() => {});
        pre.setAttribute('data-copied', 'true');
        setTimeout(() => pre.removeAttribute('data-copied'), 1200);
      }
      return;
    }

    if (target.tagName !== 'INPUT' || (target as HTMLInputElement).type !== 'checkbox') return;
    const container = e.currentTarget as HTMLElement;
    const boxes = Array.from(container.querySelectorAll('input[type="checkbox"]'));
    const idx = boxes.indexOf(target as HTMLInputElement);
    if (idx < 0) return;

    const lines = (task.descriptionMarkdown ?? '').split('\n');
    let seen = 0;
    for (let i = 0; i < lines.length; i++) {
      const m = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/.exec(lines[i]);
      if (m) {
        if (seen === idx) {
          const checked = (target as HTMLInputElement).checked;
          lines[i] = `${m[1]}[${checked ? 'x' : ' '}]${m[3]}`;
          break;
        }
        seen++;
      }
    }
    await api.updateTask(task.id, { descriptionMarkdown: lines.join('\n') });
  }

  function toggleExpand(taskId: string) {
    if (editing) return;
    expandedTaskIds = { ...expandedTaskIds, [taskId]: !expandedTaskIds[taskId] };
  }

  function openCreateModal() {
    if (editing) return;
    modalTask = null;
    modalOpen = true;
  }

  function openEditModal(task: Task) {
    if (editing) return;
    modalTask = task;
    modalOpen = true;
  }

  function openFullTask(taskId?: string) {
    if (editing) return;
    const href = resolveTasksPageHref(taskId);
    if (typeof window !== 'undefined') {
      window.location.assign(href);
    }
  }

  function handleDragStart(e: DragEvent, id: string) {
    if (editing) return;
    draggingId = id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
    }
  }

  function handleDragOver(e: DragEvent, targetId: string) {
    if (!draggingId || draggingId === targetId || editing) return;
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
    if (!sourceId || sourceId === targetId || editing) return;

    const ids = openTasks.map((t) => t.id);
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
  }

  const groupLabel = $derived(
    groupBy === 'project'
      ? i18n.t('groupProject')
      : groupBy === 'list'
        ? i18n.t('groupList')
        : i18n.t('groupFlat')
  );
  const defaultListId = $derived(
    cardConfig.list_id && cardConfig.list_id !== 'all'
      ? cardConfig.list_id
      : snapshot?.settings.defaultListId || 'general'
  );
</script>

{#snippet taskRowSnippet(task: Task)}
  {@const isExpanded = Boolean(expandedTaskIds[task.id])}
  {@const hasDetails = Boolean(task.descriptionMarkdown?.trim()) || task.subtasks.length > 0}
  {@const cl = countChecklists(task.descriptionMarkdown, task.subtasks)}
  {@const taskTags = (task.tags ?? [])
    .map((id) => tagsById.get(id))
    .filter((x): x is Tag => Boolean(x))}

  <li
    class="task-row"
    class:completed={task.completed}
    class:dragging={draggingId === task.id}
    class:drag-before={dragOverId === task.id && dragPosition === 'before'}
    class:drag-after={dragOverId === task.id && dragPosition === 'after'}
    draggable={!editing && !task.completed}
    ondragstart={(e) => handleDragStart(e, task.id)}
    ondragover={(e) => handleDragOver(e, task.id)}
    ondrop={(e) => handleDrop(e, task.id)}
    ondragend={resetDrag}
  >
    <div class="task-main">
      <Checkbox
        checked={task.completed}
        disabled={editing}
        ariaLabel={`${i18n.t('checkTask')}: ${task.title}`}
        onchange={(next) => toggleTask(task, next)}
      />

      <button
        type="button"
        class="task-body"
        disabled={editing}
        onclick={() => (hasDetails ? toggleExpand(task.id) : openEditModal(task))}
      >
        <span class="task-top-line">
          <span class="task-title-text">{task.title}</span>
          {#if task.pinned}
            <svg class="pin-svg" viewBox="0 0 16 16" fill="currentColor" aria-label={i18n.t('pinned')}>
              <path
                d="M9.828 1.828a1 1 0 0 1 1.414 0l2.93 2.93a1 1 0 0 1-.242 1.608l-2.31 1.027-.848 2.544a1 1 0 0 1-1.656.39L7.414 8.62l-3.95 3.95a.75.75 0 1 1-1.06-1.06l3.95-3.95-1.707-1.707a1 1 0 0 1 .39-1.656l2.544-.848 1.027-2.31a1 1 0 0 1 1.22-.21Z"
              />
            </svg>
          {/if}
        </span>

        {#if cl.total > 0 || taskTags.length > 0 || task.printerName || (task.project && groupBy !== 'project') || task.priority === 'high'}
          <span class="task-meta-line">
            {#if task.priority === 'high'}
              <span class="prio-dot prio-high" title={i18n.t('highPriority')}></span>
            {/if}
            {#if cl.total > 0}
              <span class="meta-sep">{cl.done} / {cl.total}</span>
            {/if}
            {#each taskTags as tag (tag.id)}
              <span class="custom-pill" style="--pill-color: {tag.color}">{tag.name}</span>
            {/each}
            {#if task.printerName}
              <span class="meta-pill">{task.printerName}</span>
            {/if}
            {#if task.project && groupBy !== 'project'}
              <span class="meta-pill">{task.project}</span>
            {/if}
          </span>
        {/if}
      </button>

      <div class="task-right">
        <DueDateChip dueDate={task.dueDate} completed={task.completed} {timezone} compact />

        <div class="row-actions">
          {#if hasDetails}
            <button
              type="button"
              class="sq-btn sm"
              class:rotated={isExpanded}
              title={isExpanded ? i18n.t('collapse') : i18n.t('expand')}
              disabled={editing}
              onclick={() => toggleExpand(task.id)}
            >
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M4.5 6.25L8 9.75L11.5 6.25"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          {/if}
          <button
            type="button"
            class="sq-btn sm"
            class:active-pin={task.pinned}
            title={task.pinned ? i18n.t('unpin') : i18n.t('pin')}
            disabled={editing}
            onclick={() => togglePin(task)}
          >
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path
                d="M9.828 1.828a1 1 0 0 1 1.414 0l2.93 2.93a1 1 0 0 1-.242 1.608l-2.31 1.027-.848 2.544a1 1 0 0 1-1.656.39L7.414 8.62l-3.95 3.95a.75.75 0 1 1-1.06-1.06l3.95-3.95-1.707-1.707a1 1 0 0 1 .39-1.656l2.544-.848 1.027-2.31a1 1 0 0 1 1.22-.21Z"
              />
            </svg>
          </button>
          <button
            type="button"
            class="sq-btn sm"
            title={i18n.t('edit')}
            disabled={editing}
            onclick={() => openEditModal(task)}
          >
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.8 12.4 2.5 13.5l1.1-3.3 7.7-7.5Z"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>

    {#if isExpanded}
      <div class="expanded-content">
        {#if task.descriptionMarkdown?.trim()}
          <div
            class="expanded-md prose"
            role="presentation"
            onclick={(e) => handleExpandedMdClick(task, e)}
          >
            {@html markdownToHtml(task.descriptionMarkdown)}
          </div>
        {/if}

        {#if task.subtasks.length > 0}
          <ul class="subtask-list">
            {#each task.subtasks as st (st.id)}
              <li class="subtask-row" class:done={st.completed}>
                <Checkbox
                  size="sm"
                  checked={st.completed}
                  disabled={editing}
                  ariaLabel={`${i18n.t('checkTask')}: ${st.title}`}
                  onchange={(next) => toggleLegacySubtask(task, st.id, next)}
                />
                <span>{st.title}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </li>
{/snippet}

<section class="tasks-card" aria-label={cardTitle}>
  <header class="card-header">
    <div class="header-left">
      <h3 class="card-title">{cardTitle}</h3>
      {#if openCount > 0}
        <span class="open-badge">{openCount}</span>
      {/if}
    </div>

    <div class="header-right">
      <button
        type="button"
        class="group-chip-btn"
        title={i18n.t('groupTooltip')}
        disabled={editing}
        onclick={cycleGroupBy}
      >
        {groupLabel}
      </button>
      <button
        type="button"
        class="sq-btn primary"
        title={i18n.t('newTaskBtn')}
        aria-label={i18n.t('newTaskBtn')}
        disabled={editing}
        onclick={openCreateModal}
      >
        <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M9 3.75V14.25M3.75 9H14.25"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </button>
      <button
        type="button"
        class="sq-btn"
        title={i18n.t('openTasksPage')}
        aria-label={i18n.t('openTasksPage')}
        disabled={editing}
        onclick={() => openFullTask()}
      >
        <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M5.25 12.75L12.75 5.25M7 5.25H12.75V11"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>
  </header>

  {#if loading}
    <div class="skeleton-list" aria-busy="true" aria-label={i18n.t('loadingTasks')}>
      {#each [1, 2, 3, 4] as _}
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
    <p class="error-msg">{error}</p>
  {:else}
    <div class="scroll-area">
      {#if openTasks.length === 0}
        <p class="empty-msg">{i18n.t('noOpenTasks')}</p>
      {:else}
        {#each groupedOpenTasks as group (group.heading)}
          {#if group.heading}
            <div class="group-header-block">
              <div class="group-heading-row">
                <span class="group-heading">{group.heading}</span>
                {#if groupBy === 'project' && group.totalCount && group.totalCount > 0}
                  <span class="group-progress-label">
                    {i18n.t('projectProgressDone', {
                      done: group.doneCount ?? 0,
                      total: group.totalCount
                    })}
                  </span>
                {/if}
              </div>
              {#if groupBy === 'project' && group.totalCount && group.totalCount > 0}
                <div class="group-progress-track">
                  <div
                    class="group-progress-fill"
                    style="width: {Math.round(((group.doneCount ?? 0) / group.totalCount) * 100)}%"
                  ></div>
                </div>
              {/if}
            </div>
          {/if}
          <ul
            class="task-list"
            ondragleave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                dragOverId = null;
              }
            }}
          >
            {#each group.tasks as task (task.id)}
              {@render taskRowSnippet(task)}
            {/each}
          </ul>
        {/each}
      {/if}

      {#if completedMode !== 'hidden' && completedCount > 0}
        <div class="completed-section">
          {#if completedMode === 'collapsible'}
            <button
              type="button"
              class="completed-toggle"
              disabled={editing}
              onclick={() => (completedExpanded = !completedExpanded)}
            >
              <span>{completedExpanded ? '▾' : '▸'} {i18n.t('completed')} ({completedCount})</span>
            </button>
          {/if}

          {#if completedMode === 'always' || completedExpanded}
            <ul class="task-list">
              {#each completedTasks as task (task.id)}
                {@render taskRowSnippet(task)}
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</section>

<TaskModal
  open={modalOpen}
  task={modalTask}
  lists={snapshot?.lists ?? []}
  tags={snapshot?.tags ?? []}
  printers={availablePrinters}
  projects={availableProjects}
  {defaultListId}
  defaultPrinter={cardConfig.printer_name ?? ''}
  {timezone}
  onclose={() => (modalOpen = false)}
  onsave={async (payload) => {
    if (payload.id) {
      await api.updateTask(payload.id, payload);
    } else {
      await api.createTask(payload);
    }
  }}
  ondelete={async (id) => {
    const victim = snapshot?.tasks.find((t) => t.id === id);
    await api.deleteTask(id);
    if (victim) {
      showToast(i18n.t('toastTaskDeleted'), async () => {
        await api.createTask({
          title: victim.title,
          listId: victim.listId,
          priority: victim.priority,
          dueDate: victim.dueDate,
          pinned: victim.pinned,
          printerName: victim.printerName,
          project: victim.project,
          tags: [...(victim.tags ?? [])],
          descriptionMarkdown: victim.descriptionMarkdown,
          subtasks: []
        });
      });
    }
  }}
  onopenfull={(id) => openFullTask(id)}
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
  .tasks-card {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    height: 100%;
    padding: 0;
    background: transparent;
    color: var(--card-foreground, var(--foreground, #f4f4f5));
    border: none;
    border-radius: 0;
    font-family: inherit;
    box-sizing: border-box;
    overflow: hidden;
  }

  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .header-left,
  .header-right {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }
  .card-title {
    margin: 0;
    font-size: 1.08rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .open-badge {
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.12rem 0.5rem;
    border-radius: 9999px;
    background: var(--muted, rgba(128, 128, 128, 0.15));
    color: var(--muted-foreground, #a1a1aa);
  }
  .group-chip-btn {
    background: var(--muted, rgba(128, 128, 128, 0.1));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.2));
    color: var(--foreground, #d4d4d8);
    border-radius: 0.45rem;
    height: 32px;
    min-height: 32px;
    max-height: 32px;
    box-sizing: border-box;
    padding: 0 0.65rem;
    font-size: 0.8rem;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    white-space: nowrap;
  }

  .sq-btn {
    width: 32px;
    height: 32px;
    min-height: 32px;
    max-height: 32px;
    box-sizing: border-box;
    padding: 0;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 0.45rem;
    background: var(--muted, rgba(128, 128, 128, 0.1));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.2));
    color: var(--foreground, #d4d4d8);
    cursor: pointer;
  }
  .sq-btn svg {
    width: 15px;
    height: 15px;
  }
  .sq-btn.sm {
    width: 26px;
    height: 26px;
    border-radius: 0.38rem;
    background: transparent;
    border-color: transparent;
    color: var(--muted-foreground, #a1a1aa);
  }
  .sq-btn.sm svg {
    width: 14px;
    height: 14px;
  }
  .sq-btn:hover:not(:disabled) {
    background: var(--accent, rgba(128, 128, 128, 0.18));
    color: var(--foreground, #ffffff);
  }
  .sq-btn.primary {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
    color: var(--primary-foreground, #ffffff);
  }
  .sq-btn.primary:hover:not(:disabled) {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
    color: var(--primary-foreground, #ffffff);
    filter: brightness(1.08);
  }
  .sq-btn.active-pin {
    color: var(--primary, #fa6831);
  }
  .sq-btn.rotated svg {
    transform: rotate(180deg);
  }

  .scroll-area {
    flex: 1;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .scroll-area::-webkit-scrollbar,
  .expanded-content::-webkit-scrollbar {
    display: none;
  }
  .group-header-block {
    padding: 0.55rem 0.15rem 0.3rem;
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }
  .group-heading-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .group-heading {
    font-size: 0.96rem;
    font-weight: 600;
    color: var(--foreground, #f4f4f5);
  }
  .group-progress-label {
    font-size: 0.74rem;
    color: var(--muted-foreground, #8e8e98);
    white-space: nowrap;
  }
  .group-progress-track {
    width: 100%;
    height: 3px;
    border-radius: 9999px;
    background: var(--muted, rgba(128, 128, 128, 0.2));
    overflow: hidden;
  }
  .group-progress-fill {
    height: 100%;
    border-radius: 9999px;
    background: var(--primary, #fa6831);
    transition: width 0.25s ease;
  }

  .task-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .task-row {
    position: relative;
    padding: 0.62rem 0.15rem;
    border-bottom: 1px solid var(--border, rgba(128, 128, 128, 0.18));
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    transition: opacity 0.12s ease;
  }
  .task-row:last-child {
    border-bottom: none;
  }
  .task-row.dragging {
    opacity: 0.4;
  }
  .task-row.drag-before::before,
  .task-row.drag-after::after {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    height: 2px;
    border-radius: 9999px;
    background: var(--primary, #fa6831);
    pointer-events: none;
  }
  .task-row.drag-before::before {
    top: -1px;
  }
  .task-row.drag-after::after {
    bottom: -1px;
  }
  .task-row.completed {
    opacity: 0.55;
  }

  .task-main {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
  }
  .task-body {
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
  .task-top-line {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }
  .task-title-text {
    font-size: 1rem;
    font-weight: 500;
    line-height: 1.35;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .task-row.completed .task-title-text {
    text-decoration: line-through;
    color: var(--muted-foreground, #a1a1aa);
  }
  .pin-svg {
    width: 13px;
    height: 13px;
    color: var(--primary, #fa6831);
    flex-shrink: 0;
  }

  .task-meta-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.84rem;
    color: var(--muted-foreground, #a1a1aa);
  }
  .meta-sep {
    color: var(--muted-foreground, #a1a1aa);
  }
  .meta-pill {
    font-size: 0.76rem;
    padding: 0.1rem 0.48rem;
    border-radius: 0.35rem;
    background: var(--muted, rgba(128, 128, 128, 0.15));
    color: var(--foreground, #e4e4e7);
  }
  .custom-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.14rem 0.56rem;
    border-radius: 9999px;
    font-size: 0.78rem;
    font-weight: 500;
    background: color-mix(in srgb, var(--pill-color, #fa6831) 20%, transparent);
    color: var(--foreground, #f4f4f5);
    border: 1px solid color-mix(in srgb, var(--pill-color, #fa6831) 60%, transparent);
    white-space: nowrap;
  }
  .prio-dot {
    width: 8px;
    height: 8px;
    border-radius: 9999px;
    flex-shrink: 0;
  }
  .prio-high {
    background: #ef4444;
  }

  .task-right {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
  }
  .row-actions {
    display: flex;
    align-items: center;
    gap: 0.1rem;
    opacity: 0.55;
    transition: opacity 0.14s ease;
  }
  .task-row:hover .row-actions,
  .task-row:focus-within .row-actions {
    opacity: 1;
  }

  .expanded-content {
    margin-left: 0.55rem;
    padding: 0.2rem 0 0.25rem 1.25rem;
    border-left: 2px solid var(--border, rgba(128, 128, 128, 0.25));
    background: transparent;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    overflow-x: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .expanded-md :global(h1),
  .expanded-md :global(h2),
  .expanded-md :global(h3) {
    font-size: 0.96rem;
    margin: 0.1rem 0 0.3rem;
  }
  .expanded-md :global(p) {
    margin: 0.2rem 0;
    font-size: 0.92rem;
    line-height: 1.5;
    color: var(--foreground, #e4e4e7);
  }
  .expanded-md :global(mark) {
    background: rgba(234, 179, 8, 0.28);
    color: inherit;
    padding: 0.04rem 0.24rem;
    border-radius: 0.22rem;
  }
  .expanded-md :global(mark[data-task-highlight='green']) {
    background: rgba(34, 197, 94, 0.28);
  }
  .expanded-md :global(mark[data-task-highlight='blue']) {
    background: rgba(59, 130, 246, 0.28);
  }
  .expanded-md :global(mark[data-task-highlight='pink']) {
    background: rgba(236, 72, 153, 0.28);
  }
  .expanded-md :global(mark[data-task-highlight='orange']) {
    background: rgba(250, 104, 49, 0.3);
  }
  .expanded-md :global(mark[style*='--mark-color']) {
    background: color-mix(in srgb, var(--mark-color) 32%, transparent);
  }
  .expanded-md :global(a) {
    color: var(--primary, #fa6831);
    text-decoration: underline;
  }
  .expanded-md :global(del) {
    text-decoration: line-through;
    opacity: 0.7;
  }
  .expanded-md :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.84em;
    padding: 0.08rem 0.3rem;
    border-radius: 0.28rem;
    background: var(--muted, rgba(128, 128, 128, 0.18));
  }
  .expanded-md :global(pre) {
    position: relative;
    margin: 0.4rem 0;
    padding: 0.55rem 0.7rem;
    border-radius: 0.45rem;
    background: var(--muted, rgba(128, 128, 128, 0.14));
    border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
    overflow-x: auto;
    cursor: pointer;
  }
  .expanded-md :global(pre[data-copied='true']) {
    border-color: var(--primary, #fa6831);
  }
  .expanded-md :global(pre code) {
    padding: 0;
    background: transparent;
    font-size: 0.82rem;
    line-height: 1.45;
  }
  .expanded-md :global(blockquote) {
    margin: 0.4rem 0;
    padding: 0.35rem 0.65rem;
    border-left: 3px solid var(--primary, #fa6831);
    background: color-mix(in srgb, var(--primary, #fa6831) 8%, transparent);
    border-radius: 0 0.4rem 0.4rem 0;
  }
  .expanded-md :global(hr) {
    border: none;
    border-top: 1px solid var(--border, rgba(128, 128, 128, 0.28));
    margin: 0.55rem 0;
  }
  .expanded-md :global(ul:not([data-checklist='true'])) {
    list-style: disc;
    padding-left: 1.25rem;
    margin: 0.25rem 0;
    font-size: 0.9rem;
  }
  .expanded-md :global(ol) {
    list-style: decimal;
    padding-left: 1.3rem;
    margin: 0.25rem 0;
    font-size: 0.9rem;
  }
  .expanded-md :global(details) {
    border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
    border-radius: 0.42rem;
    padding: 0.38rem 0.6rem;
    margin: 0.35rem 0;
    background: var(--muted, rgba(128, 128, 128, 0.08));
    font-size: 0.9rem;
  }
  .expanded-md :global(summary) {
    cursor: pointer;
    font-weight: 500;
  }
  .expanded-md :global(.details-body) {
    padding-top: 0.3rem;
  }
  .expanded-md :global(table) {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    margin: 0.45rem 0;
    font-size: 0.84rem;
    border: 1px solid var(--border, rgba(128, 128, 128, 0.28));
    border-radius: 0.48rem;
    overflow: hidden;
  }
  .expanded-md :global(th),
  .expanded-md :global(td) {
    border-right: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    border-bottom: 1px solid var(--border, rgba(128, 128, 128, 0.25));
    padding: 0.36rem 0.58rem;
    text-align: left;
  }
  .expanded-md :global(th:last-child),
  .expanded-md :global(td:last-child) {
    border-right: none;
  }
  .expanded-md :global(tbody tr:last-child td) {
    border-bottom: none;
  }
  .expanded-md :global(th) {
    background: var(--muted, rgba(128, 128, 128, 0.14));
    font-weight: 600;
    color: var(--foreground, #f4f4f5);
  }
  .expanded-md :global(ul[data-checklist='true']) {
    list-style: none;
    padding-left: 0;
    margin: 0.2rem 0;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }
  .expanded-md :global(ul[data-checklist='true'] li) {
    display: flex;
    align-items: center;
    gap: 0.58rem;
    font-size: 0.92rem;
    transition: opacity 0.14s ease;
  }
  .expanded-md :global(ul[data-checklist='true'] li:has(input:checked)),
  .expanded-md :global(ul[data-checklist='true'] li[data-checked='true']) {
    opacity: 0.48;
  }
  .expanded-md :global(ul[data-checklist='true'] li:has(input:checked) span),
  .expanded-md :global(ul[data-checklist='true'] li[data-checked='true'] span) {
    text-decoration: line-through;
  }
  .expanded-md :global(ul[data-checklist='true'] input[type='checkbox']) {
    appearance: none;
    -webkit-appearance: none;
    width: 17px;
    height: 17px;
    border-radius: 4px;
    border: 1.5px solid var(--muted-foreground, #6b6b78);
    background: transparent;
    flex-shrink: 0;
    cursor: pointer;
    position: relative;
  }
  .expanded-md :global(ul[data-checklist='true'] input[type='checkbox']:checked) {
    background: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
  }
  .expanded-md :global(ul[data-checklist='true'] input[type='checkbox']:checked::after) {
    content: '';
    position: absolute;
    left: 4.5px;
    top: 1.5px;
    width: 4.5px;
    height: 8px;
    border: solid #ffffff;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
  }

  .subtask-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }
  .subtask-row {
    display: flex;
    align-items: center;
    gap: 0.58rem;
    font-size: 0.93rem;
  }
  .subtask-row.done {
    opacity: 0.48;
  }
  .subtask-row.done span {
    text-decoration: line-through;
  }

  .completed-section {
    margin-top: 0.4rem;
    padding-top: 0.45rem;
    border-top: 1px dashed var(--border, rgba(128, 128, 128, 0.25));
  }
  .completed-toggle {
    background: none;
    border: none;
    padding: 0.25rem 0.2rem;
    color: var(--muted-foreground, #a1a1aa);
    font-size: 0.88rem;
    font-weight: 500;
    cursor: pointer;
  }
  .completed-toggle:hover:not(:disabled) {
    color: var(--foreground, #f4f4f5);
  }

  .empty-msg,
  .error-msg {
    margin: 0.5rem 0;
    font-size: 0.9rem;
    color: var(--muted-foreground, #a1a1aa);
  }
  .error-msg {
    color: var(--destructive-text, #ef4444);
  }

  .skeleton-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.35rem 0.15rem;
  }
  .skeleton-row {
    display: flex;
    align-items: center;
    gap: 0.7rem;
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
    width: 68%;
  }
  .sk-bar.sub {
    width: 36%;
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
  @media (prefers-reduced-motion: reduce) {
    .sk-box,
    .sk-bar {
      animation: none;
    }
  }
  :global([data-tasks-no-motion='true']) .sk-box,
  :global([data-tasks-no-motion='true']) .sk-bar {
    animation: none;
  }

  @container (max-width: 310px) {
    .task-title-text {
      white-space: normal;
    }
  }
</style>
