import { locale as hostLocale } from '@prusa/connect-ui/i18n';

export type UiLang = 'de' | 'en';
export type LangPref = 'auto' | UiLang;

const STORAGE_KEY = 'prusa_tasks_lang';

const MESSAGES = {
  de: {
    // Header & Settings
    appTitle: 'Tasks',
    updateAvailable: 'Update verfügbar',
    settings: 'Einstellungen',
    settingsTitle: 'Tasks-Einstellungen',
    settingsLanguage: 'Sprache',
    settingsLangAuto: 'Automatisch (Prusa Connect)',
    settingsLangDe: 'Deutsch',
    settingsLangEn: 'English',
    settingsTimezone: 'Zeitzone',
    settingsExtensionsLink: 'Erweiterung in Prusa Connect verwalten ↗',
    close: 'Schließen',
    save: 'Speichern',
    saving: 'Speichert…',
    saved: 'Gespeichert',
    cancel: 'Abbrechen',
    delete: 'Löschen',
    create: 'Erstellen',
    add: 'Hinzufügen',
    apply: 'Übernehmen',
    none: 'Keine',
    all: 'Alle',

    // Dashboard Card
    loadingTasks: 'Lade Aufgaben…',
    loading: 'Lade…',
    loadFailed: 'Laden fehlgeschlagen',
    noOpenTasks: 'Keine offenen Aufgaben.',
    noFilteredTasks: 'Keine Aufgaben für diesen Filter.',
    groupFlat: 'Flach',
    groupProject: 'Projekt',
    groupList: 'Liste',
    groupTooltip: 'Gruppierung wechseln (Flach / Projekt / Liste)',
    newTaskBtn: 'Neue Aufgabe erstellen',
    openTasksPage: 'Vollständige Tasks-Seite öffnen',
    openInEditor: 'Editor ↗',
    openInEditorTitle: 'Im vollständigen Editor öffnen',
    completed: 'Erledigt',
    open: 'Offen',
    other: 'Sonstiges',
    general: 'Allgemein',
    pin: 'Anpinnen',
    unpin: 'Lösen',
    pinned: 'Angepinnt',
    edit: 'Bearbeiten',
    expand: 'Inhalt aufklappen',
    collapse: 'Zuklappen',
    highPriority: 'Hohe Priorität',
    checkTask: 'Aufgabe abhaken',
    selectTask: 'Aufgabe auswählen',

    // Task Modal & Detail
    editTask: 'Aufgabe bearbeiten',
    newTask: 'Neue Aufgabe',
    taskTitlePlaceholder: 'Aufgabentitel…',
    taskTitleLabel: 'Aufgabentitel',
    dueDate: 'Fälligkeit',
    priority: 'Priorität',
    prioHigh: 'Hoch',
    prioMedium: 'Mittel',
    prioLow: 'Niedrig',
    list: 'Liste',
    lists: 'Listen',
    printer: 'Drucker',
    noPrinter: 'Kein Drucker',
    allPrinters: 'Alle Drucker',
    project: 'Projekt',
    noProject: 'Kein Projekt',
    allProjects: 'Alle Projekte',
    newProjectOption: '+ Neues Projekt…',
    projectPlaceholder: 'Projektname…',
    saveProject: 'Projekt speichern',
    pills: 'Pillen',
    ownPills: 'Eigene Pillen',
    allPills: 'Alle Pillen',
    newPillPlaceholder: 'Neue Pille…',
    addPill: '+ Pille',
    createPill: 'Pille anlegen',
    deletePill: 'Pille löschen',
    noPillsHint: 'Eigene Pillen kannst du auf der Tasks-Seite anlegen.',
    asTemplate: 'Als Vorlage',
    selectOrCreateHint: 'Wähle eine Aufgabe aus oder lege links eine neue Aufgabe an.',

    // Sidebar & Filters
    createTaskPlaceholder: 'Aufgabe anlegen…',
    newListBtn: 'Neue Liste anlegen',
    listNamePlaceholder: 'Listenname…',
    visibilityShared: 'Geteilt',
    visibilityPrivate: 'Privat',
    templates: 'Vorlagen',
    newTemplateBtn: 'Eigene Vorlage anlegen',
    templateNamePlaceholder: 'Vorlagenname…',
    templateItemsPlaceholder: 'Checklistenpunkte (einer pro Zeile)…',
    saveTemplate: 'Vorlage speichern',
    applyTemplateTitle: 'Aufgabe aus Vorlage erstellen',
    deleteTemplateTitle: 'Vorlage löschen',
    customTemplateCategory: 'Eigene Vorlage',
    exportMarkdown: '↓ Exportieren',
    searchPlaceholder: 'Aufgaben durchsuchen…',
    filterList: 'Liste filtern',
    allTasks: 'Alle Aufgaben',
    multiSelectStart: 'Mehrere Aufgaben zum Löschen auswählen',
    multiSelectStop: 'Mehrfachauswahl beenden',
    moreFilters: 'Weitere Filter (Status, Drucker, Projekt, Pille)',
    status: 'Status',

    // Delete confirmation
    deleteTaskTitle: 'Aufgabe löschen?',
    deleteTaskMsg: 'Möchtest du „{title}“ wirklich dauerhaft löschen?',
    deleteBulkTitle: '{count} Aufgaben löschen?',
    deleteBulkMsg: 'Möchtest du die {count} ausgewählten Aufgaben wirklich dauerhaft löschen?',

    // Dual-Mode Editor
    modeVisual: 'Visuell',
    modeMarkdown: 'Markdown',
    cardPreview: 'Karten-Vorschau',
    livePreview: 'Live-Vorschau',
    heading1: 'Überschrift 1',
    heading2: 'Überschrift 2',
    heading3: 'Überschrift 3',
    headingPlaceholder: 'Überschrift',
    bold: 'Fett',
    italic: 'Kursiv',
    strikethrough: 'Durchgestrichen',
    marker: 'Marker',
    markerTooltip: 'Text markieren (Strg+Umschalt+H)',
    markerColorTooltip: 'Markerfarbe wählen',
    link: 'Link',
    linkShortcut: 'Link (Strg+K)',
    linkTooltip: 'Link einfügen oder bearbeiten (Strg+K)',
    checklist: 'Checkliste',
    checklistTooltip: 'Checkliste einfügen (Enter für nächsten Punkt)',
    listMenu: 'Liste',
    listMenuTooltip: 'Listentyp einfügen (Checkliste, Aufzählung, Nummeriert, Klappbar)',
    bulletList: 'Aufzählung',
    bulletListTooltip: 'Aufzählungsliste einfügen',
    numberedList: 'Nummeriert',
    numberedListTooltip: 'Nummerierte Liste einfügen',
    collapsible: 'Klappbar',
    collapsibleTooltip: 'Aufklappbaren Bereich einfügen',
    collapsibleTitle: 'Aufklappbarer Bereich',
    collapsibleBody: 'Inhalt hier eingeben…',
    table: 'Tabelle',
    tableTooltip: 'Tabelle einfügen',
    linkTextPlaceholder: 'Linktext',
    linkError: 'Nur sichere Link-Schemata (https://, http://, mailto:) sind erlaubt.',
    removeLink: 'Link entfernen',
    markdownPlaceholder: 'Markdown eingeben… (==Markierung==, [Link](https://...), - [ ] Checkliste + Enter)',
    unnamedTask: 'Unbenannte Aufgabe',
    colA: 'Spalte A',
    colB: 'Spalte B',
    val1: 'Wert 1',
    val2: 'Wert 2',

    // Card Editor
    filterListLabel: 'Liste filtern',
    allLists: 'Alle Listen',
    filterPrinterLabel: 'Drucker filtern (optional)',
    groupingLabel: 'Gruppierung',
    groupingNone: 'Keine (flache Liste)',
    groupingProject: 'Nach Projekt (z. B. Midea / Sonstiges)',
    groupingList: 'Nach Liste',
    completedTasksLabel: 'Erledigte Aufgaben',
    completedCollapsible: 'Einklappbar anzeigen',
    completedHidden: 'Komplett ausblenden',
    completedAlways: 'Immer ausgeklappt anzeigen',
    maxItemsLabel: 'Maximale Einträge',

    // Color picker
    customColorTitle: 'Eigene Farbe frei wählen',
    colorLabel: 'Farbe',

    // Lists & Projects management + Mobile nav
    projects: 'Projekte',
    newProjectBtn: 'Neues Projekt anlegen',
    rename: 'Umbenennen',
    deleteListTitle: 'Liste löschen?',
    deleteListMsg: 'Möchtest du die Liste „{name}“ wirklich löschen? Enthaltene Aufgaben werden nach Allgemein verschoben.',
    deleteProjectTitle: 'Projekt löschen?',
    deleteProjectMsg: 'Möchtest du das Projekt „{name}“ entfernen? Die Aufgaben selbst bleiben erhalten.',
    noProjectsYet: 'Noch keine Projekte.',
    mobileTabTasks: 'Aufgaben',
    mobileTabEditor: 'Editor',
    mobileTabManage: 'Verwalten',
    backToTasks: '← Aufgaben',

    // v0.2.0 features
    duplicate: 'Duplizieren',
    copySuffix: '(Kopie)',
    importMarkdown: '↑ Importieren',
    importedCount: '{count} Aufgaben importiert',
    backupTitle: 'Backup & Wiederherstellung',
    backupDownload: 'JSON-Backup speichern',
    backupRestore: 'Backup wiederherstellen',
    backupRestoreTitle: 'Backup wiederherstellen?',
    backupRestoreMsg: 'Dadurch werden deine aktuellen Aufgaben, Listen, Pillen und Vorlagen durch das Backup ersetzt.',
    backupRestored: 'Backup wiederhergestellt',
    backupInvalid: 'Ungültige Backup-Datei.',
    dueFilterLabel: 'Fälligkeits-Filter',
    dueFilterAll: 'Alle Aufgaben',
    dueFilterTodayOverdue: 'Nur Heute & Überfällig',
    inlineCode: 'Code',
    codeBlock: 'Code-Block',
    blockquote: 'Hinweis-Box',
    blockquotePlaceholder: 'Hinweis eingeben…',
    dividerLine: 'Trennlinie',
    insertMenu: 'Einfügen',
    insertMenuTooltip: 'Block einfügen (Checkliste, Liste, Tabelle, Code, Hinweis…)',
    resetChecklist: 'Checkliste zurücksetzen',
    tableAddRow: '+ Zeile',
    tableAddCol: '+ Spalte',
    tableDelRow: '− Zeile',
    tableDelCol: '− Spalte',
    copyCode: 'Kopieren',
    copiedCode: 'Kopiert!',
    slashHint: 'Befehl wählen…',
    projectProgressDone: '{done} / {total} erledigt',
    undo: 'Rückgängig',
    toastTaskCompleted: 'Aufgabe erledigt',
    toastTaskDeleted: 'Aufgabe gelöscht',
    clearCompleted: 'Erledigte aufräumen',
    clearCompletedTitle: '{count} erledigte Aufgaben löschen?',
    clearCompletedMsg: 'Möchtest du alle {count} abgeschlossenen Aufgaben dauerhaft entfernen?',
    toastClearedCompleted: '{count} erledigte Aufgaben entfernt',
    settingsAnimations: 'Mikro-Animationen',
    settingsAnimationsHint: 'Menüs, Tab-Übergänge, Skeletons & Checkbox-Feedback',
    holdToConfirm: 'Gedrückt halten…',
    sortByLabel: 'Sortierung',
    sortManual: 'Manuell',
    sortDue: 'Nach Fälligkeit',
    sortPriority: 'Nach Priorität',
    quickAddPlaceholder: 'Aufgabe… (#Projekt !hoch @morgen)',
    movedToList: 'In „{name}“ verschoben',
    assignedToProject: 'Projekt „{name}“ zugewiesen'
  },
  en: {
    // Header & Settings
    appTitle: 'Tasks',
    updateAvailable: 'Update available',
    settings: 'Settings',
    settingsTitle: 'Tasks Settings',
    settingsLanguage: 'Language',
    settingsLangAuto: 'Automatic (Prusa Connect)',
    settingsLangDe: 'Deutsch',
    settingsLangEn: 'English',
    settingsTimezone: 'Timezone',
    settingsExtensionsLink: 'Manage extension in Prusa Connect ↗',
    close: 'Close',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved',
    cancel: 'Cancel',
    delete: 'Delete',
    create: 'Create',
    add: 'Add',
    apply: 'Apply',
    none: 'None',
    all: 'All',

    // Dashboard Card
    loadingTasks: 'Loading tasks…',
    loading: 'Loading…',
    loadFailed: 'Failed to load',
    noOpenTasks: 'No open tasks.',
    noFilteredTasks: 'No tasks match this filter.',
    groupFlat: 'Flat',
    groupProject: 'Project',
    groupList: 'List',
    groupTooltip: 'Cycle grouping (Flat / Project / List)',
    newTaskBtn: 'Create new task',
    openTasksPage: 'Open full Tasks page',
    openInEditor: 'Editor ↗',
    openInEditorTitle: 'Open in full editor',
    completed: 'Completed',
    open: 'Open',
    other: 'Other',
    general: 'General',
    pin: 'Pin',
    unpin: 'Unpin',
    pinned: 'Pinned',
    edit: 'Edit',
    expand: 'Expand details',
    collapse: 'Collapse details',
    highPriority: 'High priority',
    checkTask: 'Toggle task',
    selectTask: 'Select task',

    // Task Modal & Detail
    editTask: 'Edit task',
    newTask: 'New task',
    taskTitlePlaceholder: 'Task title…',
    taskTitleLabel: 'Task title',
    dueDate: 'Due date',
    priority: 'Priority',
    prioHigh: 'High',
    prioMedium: 'Medium',
    prioLow: 'Low',
    list: 'List',
    lists: 'Lists',
    printer: 'Printer',
    noPrinter: 'No printer',
    allPrinters: 'All printers',
    project: 'Project',
    noProject: 'No project',
    allProjects: 'All projects',
    newProjectOption: '+ New project…',
    projectPlaceholder: 'Project name…',
    saveProject: 'Save project',
    pills: 'Pills',
    ownPills: 'Custom pills',
    allPills: 'All pills',
    newPillPlaceholder: 'New pill…',
    addPill: '+ Pill',
    createPill: 'Create pill',
    deletePill: 'Delete pill',
    noPillsHint: 'You can create custom pills on the Tasks page.',
    asTemplate: 'Save template',
    selectOrCreateHint: 'Select a task or create a new one on the left.',

    // Sidebar & Filters
    createTaskPlaceholder: 'Add task…',
    newListBtn: 'Create new list',
    listNamePlaceholder: 'List name…',
    visibilityShared: 'Shared',
    visibilityPrivate: 'Private',
    templates: 'Templates',
    newTemplateBtn: 'Create custom template',
    templateNamePlaceholder: 'Template name…',
    templateItemsPlaceholder: 'Checklist items (one per line)…',
    saveTemplate: 'Save template',
    applyTemplateTitle: 'Create task from template',
    deleteTemplateTitle: 'Delete template',
    customTemplateCategory: 'Custom template',
    exportMarkdown: '↓ Export',
    searchPlaceholder: 'Search tasks…',
    filterList: 'Filter list',
    allTasks: 'All tasks',
    multiSelectStart: 'Select multiple tasks to delete',
    multiSelectStop: 'Exit multi-select',
    moreFilters: 'More filters (Status, Printer, Project, Pill)',
    status: 'Status',

    // Delete confirmation
    deleteTaskTitle: 'Delete task?',
    deleteTaskMsg: 'Do you really want to permanently delete “{title}”?',
    deleteBulkTitle: 'Delete {count} tasks?',
    deleteBulkMsg: 'Do you really want to permanently delete the {count} selected tasks?',

    // Dual-Mode Editor
    modeVisual: 'Visual',
    modeMarkdown: 'Markdown',
    cardPreview: 'Card preview',
    livePreview: 'Live preview',
    heading1: 'Heading 1',
    heading2: 'Heading 2',
    heading3: 'Heading 3',
    headingPlaceholder: 'Heading',
    bold: 'Bold',
    italic: 'Italic',
    strikethrough: 'Strikethrough',
    marker: 'Marker',
    markerTooltip: 'Highlight text (Ctrl+Shift+H)',
    markerColorTooltip: 'Choose highlight color',
    link: 'Link',
    linkShortcut: 'Link (Ctrl+K)',
    linkTooltip: 'Insert or edit link (Ctrl+K)',
    checklist: 'Checklist',
    checklistTooltip: 'Insert checklist (Enter for next item)',
    listMenu: 'List',
    listMenuTooltip: 'Insert list (Checklist, Bullets, Numbered, Toggle)',
    bulletList: 'Bullets',
    bulletListTooltip: 'Insert bullet list',
    numberedList: 'Numbered',
    numberedListTooltip: 'Insert numbered list',
    collapsible: 'Toggle',
    collapsibleTooltip: 'Insert collapsible section',
    collapsibleTitle: 'Collapsible section',
    collapsibleBody: 'Enter details here…',
    table: 'Table',
    tableTooltip: 'Insert table',
    linkTextPlaceholder: 'Link text',
    linkError: 'Only safe link schemes (https://, http://, mailto:) are allowed.',
    removeLink: 'Remove link',
    markdownPlaceholder: 'Write Markdown… (==highlight==, [Link](https://...), - [ ] Checklist + Enter)',
    unnamedTask: 'Untitled task',
    colA: 'Column A',
    colB: 'Column B',
    val1: 'Value 1',
    val2: 'Value 2',

    // Card Editor
    filterListLabel: 'Filter list',
    allLists: 'All lists',
    filterPrinterLabel: 'Filter printer (optional)',
    groupingLabel: 'Grouping',
    groupingNone: 'None (flat list)',
    groupingProject: 'By project (e.g. Midea / Other)',
    groupingList: 'By list',
    completedTasksLabel: 'Completed tasks',
    completedCollapsible: 'Show collapsible',
    completedHidden: 'Hide completely',
    completedAlways: 'Always expanded',
    maxItemsLabel: 'Maximum items',

    // Color picker
    customColorTitle: 'Choose custom color',
    colorLabel: 'Color',

    // Lists & Projects management + Mobile nav
    projects: 'Projects',
    newProjectBtn: 'Create new project',
    rename: 'Rename',
    deleteListTitle: 'Delete list?',
    deleteListMsg: 'Do you really want to delete the list “{name}”? Its tasks will be moved to General.',
    deleteProjectTitle: 'Delete project?',
    deleteProjectMsg: 'Do you really want to remove the project “{name}”? Tasks themselves will be kept.',
    noProjectsYet: 'No projects yet.',
    mobileTabTasks: 'Tasks',
    mobileTabEditor: 'Editor',
    mobileTabManage: 'Manage',
    backToTasks: '← Tasks',

    // v0.2.0 features
    duplicate: 'Duplicate',
    copySuffix: '(Copy)',
    importMarkdown: '↑ Import',
    importedCount: 'Imported {count} tasks',
    backupTitle: 'Backup & Restore',
    backupDownload: 'Download JSON backup',
    backupRestore: 'Restore backup',
    backupRestoreTitle: 'Restore backup?',
    backupRestoreMsg: 'This will replace your current tasks, lists, pills, and templates with the backup file.',
    backupRestored: 'Backup restored',
    backupInvalid: 'Invalid backup file.',
    dueFilterLabel: 'Due filter',
    dueFilterAll: 'All tasks',
    dueFilterTodayOverdue: 'Today & overdue only',
    inlineCode: 'Code',
    codeBlock: 'Code block',
    blockquote: 'Callout box',
    blockquotePlaceholder: 'Write a note…',
    dividerLine: 'Divider',
    insertMenu: 'Insert',
    insertMenuTooltip: 'Insert block (Checklist, List, Table, Code, Callout…)',
    resetChecklist: 'Reset checklist',
    tableAddRow: '+ Row',
    tableAddCol: '+ Column',
    tableDelRow: '− Row',
    tableDelCol: '− Column',
    copyCode: 'Copy',
    copiedCode: 'Copied!',
    slashHint: 'Choose block…',
    projectProgressDone: '{done} / {total} done',
    undo: 'Undo',
    toastTaskCompleted: 'Task completed',
    toastTaskDeleted: 'Task deleted',
    clearCompleted: 'Clear completed',
    clearCompletedTitle: 'Delete {count} completed tasks?',
    clearCompletedMsg: 'Do you really want to permanently delete all {count} completed tasks?',
    toastClearedCompleted: 'Cleared {count} completed tasks',
    settingsAnimations: 'Micro-animations',
    settingsAnimationsHint: 'Menus, tab glide, skeletons & checkbox feedback',
    holdToConfirm: 'Hold to delete…',
    sortByLabel: 'Sort order',
    sortManual: 'Manual',
    sortDue: 'By due date',
    sortPriority: 'By priority',
    quickAddPlaceholder: 'Add task… (#Project !high @tomorrow)',
    movedToList: 'Moved to “{name}”',
    assignedToProject: 'Assigned to “{name}”'
  }
} as const;

export type MessageKey = keyof (typeof MESSAGES)['en'];

function readInitialPref(): LangPref {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'de' || raw === 'en' || raw === 'auto') return raw;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

class I18nStore {
  pref = $state<LangPref>(readInitialPref());

  get lang(): UiLang {
    if (this.pref === 'de' || this.pref === 'en') {
      return this.pref;
    }
    try {
      const current = hostLocale?.current;
      if (current) {
        return current.toLowerCase().startsWith('de') ? 'de' : 'en';
      }
    } catch {
      // fall back to document/navigator
    }
    if (typeof document !== 'undefined' && document.documentElement.lang) {
      return document.documentElement.lang.toLowerCase().startsWith('de') ? 'de' : 'en';
    }
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
    }
    return 'en';
  }

  setPref(next: LangPref): void {
    this.pref = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
  }

  t(key: MessageKey, params?: Record<string, string | number>): string {
    const dict = MESSAGES[this.lang] ?? MESSAGES.en;
    let text: string = dict[key] ?? MESSAGES.en[key] ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return text;
  }
}

export const i18n = new I18nStore();
