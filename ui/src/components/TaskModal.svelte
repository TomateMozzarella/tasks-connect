<script lang="ts">
  import { tick } from 'svelte';
  import { i18n } from '../lib/i18n.svelte';
  import { portal } from '../lib/portal';
  import { parseQuickAdd } from '../lib/quickAdd';
  import type { Priority, Tag, Task, TaskList } from '../lib/types';
  import DatePicker from './DatePicker.svelte';
  import DualModeEditor from './DualModeEditor.svelte';
  import HoldConfirmButton from './HoldConfirmButton.svelte';
  import SelectMenu from './SelectMenu.svelte';

  interface Props {
    open: boolean;
    task: Task | null;
    lists: TaskList[];
    tags: Tag[];
    printers: string[];
    projects: string[];
    defaultListId: string;
    defaultPrinter?: string;
    timezone?: string;
    onclose: () => void;
    onsave: (payload: {
      id?: string;
      title: string;
      descriptionMarkdown: string;
      listId: string;
      dueDate: string;
      priority: Priority;
      pinned: boolean;
      printerName: string;
      project: string;
      tags: string[];
    }) => Promise<void>;
    ondelete?: (id: string) => Promise<void>;
    onopenfull?: (id: string) => void;
  }

  let {
    open,
    task,
    lists,
    tags,
    printers,
    projects,
    defaultListId,
    defaultPrinter = '',
    timezone = 'Europe/Berlin',
    onclose,
    onsave,
    ondelete,
    onopenfull
  }: Props = $props();

  let title = $state('');
  let description = $state('');
  let listId = $state('general');
  let dueDate = $state('');
  let priority = $state<Priority>('medium');
  let pinned = $state(false);
  let printerName = $state('');
  let project = $state('');
  let addingNewProject = $state(false);
  let newProjectName = $state('');
  let selectedTags = $state<string[]>([]);
  let saving = $state(false);
  let modalSyncKey = $state('new-0');
  let openCounter = 0;

  let titleInputEl = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (open) {
      openCounter += 1;
      modalSyncKey = `${task?.id ?? 'new'}-${openCounter}`;
      if (task) {
        title = task.title;
        description = task.descriptionMarkdown ?? '';
        listId = task.listId || defaultListId || 'general';
        dueDate = task.dueDate ?? '';
        priority = task.priority || 'medium';
        pinned = Boolean(task.pinned);
        printerName = task.printerName ?? '';
        project = task.project ?? '';
        selectedTags = [...(task.tags ?? [])];
      } else {
        title = '';
        description = '';
        listId = defaultListId || 'general';
        dueDate = '';
        priority = 'medium';
        pinned = false;
        printerName = defaultPrinter || '';
        project = '';
        selectedTags = [];
      }
      addingNewProject = false;
      newProjectName = '';
      tick().then(() => titleInputEl?.focus());
    }
  });

  function toggleTag(id: string) {
    if (selectedTags.includes(id)) {
      selectedTags = selectedTags.filter((x) => x !== id);
    } else {
      selectedTags = [...selectedTags, id];
    }
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (!title.trim() || saving) return;
    saving = true;
    try {
      const parsed = !task ? parseQuickAdd(title, timezone) : { title: title.trim() };
      const finalProject = addingNewProject
        ? newProjectName.trim()
        : project || parsed.project || '';
      await onsave({
        id: task?.id,
        title: parsed.title,
        descriptionMarkdown: description,
        listId,
        dueDate: dueDate || parsed.dueDate || '',
        priority: priority !== 'medium' ? priority : (parsed.priority ?? priority),
        pinned,
        printerName,
        project: finalProject,
        tags: selectedTags
      });
      onclose();
    } finally {
      saving = false;
    }
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') {
      onclose();
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if open}
  <div
    use:portal
    class="modal-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onclose();
    }}
  >
    <div
      class="modal-panel"
      role="dialog"
      aria-modal="true"
      aria-label={task ? i18n.t('editTask') : i18n.t('newTask')}
    >
      <header class="modal-header">
        <h3>{task ? i18n.t('editTask') : i18n.t('newTask')}</h3>
        <div class="modal-header-right">
          <button
            type="button"
            class="hdr-sq-btn"
            class:pinned
            title={pinned ? i18n.t('unpin') : i18n.t('pin')}
            aria-label={pinned ? i18n.t('unpin') : i18n.t('pin')}
            aria-pressed={pinned}
            onclick={() => (pinned = !pinned)}
          >
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path
                d="M9.828 1.828a1 1 0 0 1 1.414 0l2.93 2.93a1 1 0 0 1-.242 1.608l-2.31 1.027-.848 2.544a1 1 0 0 1-1.656.39L7.414 8.62l-3.95 3.95a.75.75 0 1 1-1.06-1.06l3.95-3.95-1.707-1.707a1 1 0 0 1 .39-1.656l2.544-.848 1.027-2.31a1 1 0 0 1 1.22-.21Z"
              />
            </svg>
          </button>

          {#if task && onopenfull}
            <button
              type="button"
              class="hdr-text-btn"
              title={i18n.t('openInEditorTitle')}
              onclick={() => {
                onclose();
                onopenfull(task.id);
              }}
            >
              {i18n.t('openInEditor')}
            </button>
          {/if}

          <button
            type="button"
            class="hdr-sq-btn"
            aria-label={i18n.t('close')}
            title={i18n.t('close')}
            onclick={onclose}
          >
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              />
            </svg>
          </button>
        </div>
      </header>

      <form class="modal-body" onsubmit={handleSubmit}>
        <input
          bind:this={titleInputEl}
          type="text"
          class="title-field"
          placeholder={i18n.t('taskTitlePlaceholder')}
          bind:value={title}
          required
        />

        <div class="editor-wrap">
          <DualModeEditor
            compact
            value={description}
            syncKey={modalSyncKey}
            {timezone}
            onchange={(md) => (description = md)}
          />
        </div>

        <div class="meta-strip">
          <div class="field-col">
            <span>{i18n.t('dueDate')}</span>
            <DatePicker
              compact
              value={dueDate}
              ariaLabel={i18n.t('dueDate')}
              onchange={(v) => (dueDate = v)}
            />
          </div>
          <div class="field-col">
            <span>{i18n.t('priority')}</span>
            <SelectMenu
              compact
              value={priority}
              ariaLabel={i18n.t('priority')}
              options={[
                { value: 'high', label: i18n.t('prioHigh') },
                { value: 'medium', label: i18n.t('prioMedium') },
                { value: 'low', label: i18n.t('prioLow') }
              ]}
              onchange={(v) => (priority = v as Priority)}
            />
          </div>
          <div class="field-col">
            <span>{i18n.t('list')}</span>
            <SelectMenu
              compact
              value={listId}
              ariaLabel={i18n.t('list')}
              options={lists.map((l) => ({ value: l.id, label: l.name }))}
              onchange={(v) => (listId = v)}
            />
          </div>
          <div class="field-col">
            <span>{i18n.t('printer')}</span>
            <SelectMenu
              compact
              value={printerName}
              ariaLabel={i18n.t('printer')}
              options={[
                { value: '', label: i18n.t('noPrinter') },
                ...printers.map((p) => ({ value: p, label: p }))
              ]}
              onchange={(v) => (printerName = v)}
            />
          </div>
          <div class="field-col">
            <span>{i18n.t('project')}</span>
            {#if addingNewProject}
              <input
                type="text"
                placeholder={i18n.t('projectPlaceholder')}
                bind:value={newProjectName}
              />
            {:else}
              <SelectMenu
                compact
                value={project}
                ariaLabel={i18n.t('project')}
                options={[
                  { value: '', label: i18n.t('noProject') },
                  ...projects.map((p) => ({ value: p, label: p })),
                  { value: '__new__', label: i18n.t('newProjectOption') }
                ]}
                onchange={(v) => {
                  if (v === '__new__') {
                    addingNewProject = true;
                    newProjectName = '';
                  } else {
                    project = v;
                  }
                }}
              />
            {/if}
          </div>
        </div>

        {#if tags.length > 0}
          <div class="pills-row">
            <span class="pills-label">{i18n.t('pills')}:</span>
            <div class="pills-wrap">
              {#each tags as tag (tag.id)}
                <button
                  type="button"
                  class="custom-pill selectable"
                  class:selected={selectedTags.includes(tag.id)}
                  style="--pill-color: {tag.color}"
                  onclick={() => toggleTag(tag.id)}
                >
                  {tag.name}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <footer class="modal-footer">
          {#if task && ondelete}
            <HoldConfirmButton
              label={i18n.t('delete')}
              onconfirm={async () => {
                if (task && ondelete) {
                  await ondelete(task.id);
                }
                onclose();
              }}
            />
          {:else}
            <span></span>
          {/if}
          <div class="footer-right">
            <button type="button" class="ghost-btn" onclick={onclose}>{i18n.t('cancel')}</button>
            <button type="submit" class="primary-btn" disabled={!title.trim() || saving}>
              {task ? i18n.t('save') : i18n.t('create')}
            </button>
          </div>
        </footer>
      </form>
    </div>
  </div>
{/if}

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 10000;
    background: rgba(0, 0, 0, 0.58);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.25rem;
  }
  .modal-panel {
    width: 100%;
    max-width: 740px;
    max-height: 92vh;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
    background: var(--card, #18181b);
    color: var(--card-foreground, var(--foreground, #f4f4f5));
    border: 1px solid var(--border, #2e2e37);
    border-radius: 0.85rem;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
  }
  .modal-panel::-webkit-scrollbar {
    display: none;
  }
  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.9rem 1.25rem;
    border-bottom: 1px solid var(--border, #272730);
  }
  .modal-header h3 {
    margin: 0;
    font-size: 1.08rem;
    font-weight: 600;
  }
  .modal-header-right {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .hdr-sq-btn {
    width: 34px;
    height: 34px;
    min-height: 34px;
    max-height: 34px;
    box-sizing: border-box;
    padding: 0;
    line-height: 1;
    border-radius: 0.48rem;
    background: var(--muted, #23232b);
    border: 1px solid var(--border, #32323d);
    color: var(--muted-foreground, #a1a1aa);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .hdr-sq-btn svg {
    width: 15px;
    height: 15px;
  }
  .hdr-sq-btn:hover {
    color: var(--foreground, #ffffff);
  }
  .hdr-sq-btn.pinned {
    color: var(--primary, #fa6831);
    border-color: var(--primary, #fa6831);
    background: rgba(250, 104, 49, 0.14);
  }
  .hdr-text-btn {
    height: 34px;
    min-height: 34px;
    max-height: 34px;
    box-sizing: border-box;
    padding: 0 0.78rem;
    line-height: 1;
    border-radius: 0.48rem;
    background: var(--muted, #23232b);
    border: 1px solid var(--border, #32323d);
    color: var(--foreground, #e4e4e7);
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
  }
  .hdr-text-btn:hover {
    border-color: var(--primary, #fa6831);
  }

  .modal-body {
    padding: 1.1rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }
  .title-field,
  .meta-strip input {
    background: var(--background, #111114);
    border: 1px solid var(--border, #2d2d37);
    border-radius: 0.48rem;
    color: var(--foreground, #f4f4f5);
    font-family: inherit;
    box-sizing: border-box;
  }
  .title-field {
    width: 100%;
    padding: 0.55rem 0.78rem;
    font-size: 1.08rem;
    font-weight: 500;
  }
  .title-field:focus,
  .meta-strip input:focus {
    outline: none;
    border-color: var(--primary, #fa6831);
  }

  .editor-wrap {
    display: flex;
    flex-direction: column;
    min-height: 310px;
  }

  .meta-strip {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.55rem;
  }
  .meta-strip .field-col {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.76rem;
    color: var(--muted-foreground, #a1a1aa);
    min-width: 0;
  }
  .meta-strip input {
    width: 100%;
    padding: 0.38rem 0.52rem;
    font-size: 0.84rem;
    height: 34px;
  }

  .pills-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .pills-label {
    font-size: 0.8rem;
    color: var(--muted-foreground, #a1a1aa);
    flex-shrink: 0;
  }
  .pills-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 0.38rem;
  }
  .custom-pill {
    display: inline-flex;
    align-items: center;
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

  .modal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border, #272730);
  }
  .footer-right {
    display: flex;
    gap: 0.5rem;
  }
  .primary-btn {
    background: var(--primary, #fa6831);
    color: var(--primary-foreground, #ffffff);
    border: none;
    border-radius: 0.48rem;
    padding: 0.48rem 1.05rem;
    font-size: 0.9rem;
    font-weight: 500;
    cursor: pointer;
  }
  .primary-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .ghost-btn {
    background: var(--muted, #23232b);
    color: var(--foreground, #e4e4e7);
    border: 1px solid var(--border, #32323d);
    border-radius: 0.48rem;
    padding: 0.46rem 0.88rem;
    font-size: 0.88rem;
    cursor: pointer;
  }

  @media (max-width: 680px) {
    .meta-strip {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
