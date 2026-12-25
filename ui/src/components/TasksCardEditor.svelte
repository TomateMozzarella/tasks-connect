<script lang="ts">
  import { onMount } from 'svelte';
  import type { CardEditorProps } from '@prusa/connect-ui/slots';
  import { TasksApiClient } from '../lib/api';
  import { getFleetPrinters } from '../lib/hostContext';
  import { i18n } from '../lib/i18n.svelte';
  import type {
    CompletedMode,
    DueFilterMode,
    GroupByMode,
    SortByMode,
    TaskList,
    TasksCardConfig
  } from '../lib/types';
  import SelectMenu from './SelectMenu.svelte';

  let { config, onchange }: CardEditorProps = $props();

  const cardConfig = $derived(config as TasksCardConfig);
  let lists = $state<TaskList[]>([]);
  let taskPrinters = $state<string[]>([]);

  const printers = $derived.by(() => {
    const set = new Set<string>();
    for (const p of getFleetPrinters()) set.add(p.name);
    for (const name of taskPrinters) set.add(name);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  onMount(async () => {
    try {
      const snap = await new TasksApiClient().getState();
      lists = snap.lists;
      taskPrinters = snap.tasks.map((t) => t.printerName).filter((x): x is string => Boolean(x));
    } catch {
      lists = [];
    }
  });

  function update(patch: Partial<TasksCardConfig>) {
    onchange({ ...config, ...patch });
  }
</script>

<div class="card-editor">
  <div class="field">
    <span>{i18n.t('filterListLabel')}</span>
    <SelectMenu
      value={cardConfig.list_id ?? 'all'}
      ariaLabel={i18n.t('filterListLabel')}
      options={[
        { value: 'all', label: i18n.t('allLists') },
        ...lists.map((l) => ({ value: l.id, label: l.name }))
      ]}
      onchange={(v) => update({ list_id: v })}
    />
  </div>

  <div class="field">
    <span>{i18n.t('filterPrinterLabel')}</span>
    <SelectMenu
      value={cardConfig.printer_name ?? ''}
      ariaLabel={i18n.t('filterPrinterLabel')}
      options={[
        { value: '', label: i18n.t('allPrinters') },
        ...printers.map((p) => ({ value: p, label: p }))
      ]}
      onchange={(v) => update({ printer_name: v })}
    />
  </div>

  <div class="field">
    <span>{i18n.t('groupingLabel')}</span>
    <SelectMenu
      value={cardConfig.group_by ?? 'none'}
      ariaLabel={i18n.t('groupingLabel')}
      options={[
        { value: 'none', label: i18n.t('groupingNone') },
        { value: 'project', label: i18n.t('groupingProject') },
        { value: 'list', label: i18n.t('groupingList') }
      ]}
      onchange={(v) => update({ group_by: v as GroupByMode })}
    />
  </div>

  <div class="field">
    <span>{i18n.t('dueFilterLabel')}</span>
    <SelectMenu
      value={cardConfig.due_filter ?? 'all'}
      ariaLabel={i18n.t('dueFilterLabel')}
      options={[
        { value: 'all', label: i18n.t('dueFilterAll') },
        { value: 'today_overdue', label: i18n.t('dueFilterTodayOverdue') }
      ]}
      onchange={(v) => update({ due_filter: v as DueFilterMode })}
    />
  </div>

  <div class="field">
    <span>{i18n.t('sortByLabel')}</span>
    <SelectMenu
      value={cardConfig.sort_by ?? 'manual'}
      ariaLabel={i18n.t('sortByLabel')}
      options={[
        { value: 'manual', label: i18n.t('sortManual') },
        { value: 'due', label: i18n.t('sortDue') },
        { value: 'priority', label: i18n.t('sortPriority') }
      ]}
      onchange={(v) => update({ sort_by: v as SortByMode })}
    />
  </div>

  <div class="field">
    <span>{i18n.t('completedTasksLabel')}</span>
    <SelectMenu
      value={cardConfig.completed_mode ?? 'collapsible'}
      ariaLabel={i18n.t('completedTasksLabel')}
      options={[
        { value: 'collapsible', label: i18n.t('completedCollapsible') },
        { value: 'hidden', label: i18n.t('completedHidden') },
        { value: 'always', label: i18n.t('completedAlways') }
      ]}
      onchange={(v) => update({ completed_mode: v as CompletedMode })}
    />
  </div>

  <label class="field">
    <span>{i18n.t('maxItemsLabel')}</span>
    <input
      type="number"
      min="3"
      max="50"
      value={cardConfig.max_items ?? 25}
      oninput={(e) => update({ max_items: Number((e.currentTarget as HTMLInputElement).value) || 25 })}
    />
  </label>
</div>

<style>
  .card-editor {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    color: var(--foreground, #f4f4f5);
    font-size: 0.88rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .field span {
    color: var(--muted-foreground, #a1a1aa);
    font-size: 0.8rem;
  }
  .field input {
    background: var(--background, #101013);
    border: 1px solid var(--border, #2e2e36);
    border-radius: 0.48rem;
    padding: 0.46rem 0.68rem;
    height: 36px;
    box-sizing: border-box;
    color: var(--foreground, #f4f4f5);
    font-size: 0.88rem;
  }
  .field input:focus {
    outline: none;
    border-color: var(--primary, #fa6831);
  }
</style>
