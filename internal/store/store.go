package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
)

var (
	ErrNotFound  = errors.New("not found")
	ErrForbidden = errors.New("forbidden")
	ErrInvalid   = errors.New("invalid input")
)

// RecordStore abstracts the Connect Local stateapi key/value store.
type RecordStore interface {
	Get(ctx context.Context, key string) ([]byte, bool, error)
	Put(ctx context.Context, key string, value []byte) error
	Delete(ctx context.Context, key string) error
	List(ctx context.Context, prefix string) ([]string, error)
}

type Priority string

const (
	PriorityLow    Priority = "low"
	PriorityMedium Priority = "medium"
	PriorityHigh   Priority = "high"
)

type Visibility string

const (
	VisibilityShared  Visibility = "shared"
	VisibilityPrivate Visibility = "private"
)

type Subtask struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Completed bool   `json:"completed"`
}

type Task struct {
	ID                  string    `json:"id"`
	ListID              string    `json:"listId"`
	Title               string    `json:"title"`
	DescriptionMarkdown string    `json:"descriptionMarkdown"`
	Pinned              bool      `json:"pinned"`
	Priority            Priority  `json:"priority"`
	DueDate             string    `json:"dueDate,omitempty"` // YYYY-MM-DD in configured timezone
	Completed           bool      `json:"completed"`
	CompletedAt         string    `json:"completedAt,omitempty"`
	Subtasks            []Subtask `json:"subtasks"`
	Tags                []string  `json:"tags"`
	Order               int       `json:"order"`
	PrinterID           string    `json:"printerId,omitempty"`
	PrinterName         string    `json:"printerName,omitempty"`
	PrintJobID          string    `json:"printJobId,omitempty"`
	PrintJobName        string    `json:"printJobName,omitempty"`
	Project             string    `json:"project,omitempty"`
	Owner               string    `json:"owner"`
	CreatedAt           string    `json:"createdAt"`
	UpdatedAt           string    `json:"updatedAt"`
}

type Tag struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Color string `json:"color"`
}

type TaskList struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	Color      string     `json:"color,omitempty"`
	Owner      string     `json:"owner"`
	Visibility Visibility `json:"visibility"`
	CreatedAt  string     `json:"createdAt"`
}

type ChecklistTemplate struct {
	ID                  string   `json:"id"`
	Name                string   `json:"name"`
	Category            string   `json:"category,omitempty"`
	BuiltIn             bool     `json:"builtIn"`
	DescriptionMarkdown string   `json:"descriptionMarkdown,omitempty"`
	Items               []string `json:"items"`
}

type Settings struct {
	Timezone      string `json:"timezone"`
	DefaultListID string `json:"defaultListId"`
}

type StateSnapshot struct {
	Tasks       []Task              `json:"tasks"`
	Lists       []TaskList          `json:"lists"`
	Tags        []Tag               `json:"tags"`
	Templates   []ChecklistTemplate `json:"templates"`
	Settings    Settings            `json:"settings"`
	CurrentUser string              `json:"currentUser"`
}

const (
	prefixTask     = "tasks/v1/task/"
	prefixList     = "tasks/v1/list/"
	prefixTag      = "tasks/v1/tag/"
	prefixTemplate = "tasks/v1/template/"
	keySettings    = "tasks/v1/settings"
	defaultListID  = "general"
)

type Store struct {
	mu      sync.Mutex
	records RecordStore
	seeded  bool
}

func New(records RecordStore) *Store {
	return &Store{records: records}
}

func newID(prefix string) string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return prefix + "_" + hex.EncodeToString(b)
}

func nowISO() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func (s *Store) ensureSeeded(ctx context.Context) error {
	if s.seeded {
		return nil
	}
	// Seed default list if no lists exist yet.
	listKeys, err := s.records.List(ctx, prefixList)
	if err != nil {
		return err
	}
	if len(listKeys) == 0 {
		defaultList := TaskList{
			ID:         defaultListID,
			Name:       "Allgemein",
			Color:      "#FA6831",
			Owner:      "local",
			Visibility: VisibilityShared,
			CreatedAt:  nowISO(),
		}
		if err := s.putJSON(ctx, prefixList+defaultList.ID, defaultList); err != nil {
			return err
		}
	}

	// Seed default settings if absent.
	if _, ok, err := s.records.Get(ctx, keySettings); err != nil {
		return err
	} else if !ok {
		cfg := Settings{
			Timezone:      "Europe/Berlin",
			DefaultListID: defaultListID,
		}
		if err := s.putJSON(ctx, keySettings, cfg); err != nil {
			return err
		}
	}

	// Seed built-in reusable checklist templates if absent.
	tplKeys, err := s.records.List(ctx, prefixTemplate)
	if err != nil {
		return err
	}
	if len(tplKeys) == 0 {
		for _, tpl := range defaultTemplates() {
			if err := s.putJSON(ctx, prefixTemplate+tpl.ID, tpl); err != nil {
				return err
			}
		}
	}

	s.seeded = true
	return nil
}

func defaultTemplates() []ChecklistTemplate {
	return []ChecklistTemplate{
		{
			ID:                  "tpl_nozzle_change",
			Name:                "Düsenwechsel",
			Category:            "Wartung",
			BuiltIn:             true,
			DescriptionMarkdown: "==Vor dem Lösen der Düse unbedingt auf Wechseltemperatur aufheizen.==\n\n- [ ] Filament entladen\n- [ ] Hotend auf Wechseltemperatur aufheizen\n- [ ] Alte Düse entfernen\n- [ ] Neue Düse einsetzen und festziehen\n- [ ] Düsengröße im Profil anpassen & First-Layer prüfen",
			Items:               []string{},
		},
	}
}

func (s *Store) putJSON(ctx context.Context, key string, v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return s.records.Put(ctx, key, data)
}

func (s *Store) getJSON(ctx context.Context, key string, out any) (bool, error) {
	raw, ok, err := s.records.Get(ctx, key)
	if err != nil || !ok {
		return false, err
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return false, err
	}
	return true, nil
}

func canAccessList(list TaskList, user string) bool {
	if list.Visibility != VisibilityPrivate {
		return true
	}
	return list.Owner == "" || list.Owner == user
}

func (s *Store) Snapshot(ctx context.Context, user string) (StateSnapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return StateSnapshot{}, err
	}

	lists, err := s.loadListsLocked(ctx, user)
	if err != nil {
		return StateSnapshot{}, err
	}
	allowedLists := make(map[string]bool, len(lists))
	for _, l := range lists {
		allowedLists[l.ID] = true
	}

	tasks, err := s.loadTasksLocked(ctx, allowedLists)
	if err != nil {
		return StateSnapshot{}, err
	}

	templates, err := s.loadTemplatesLocked(ctx)
	if err != nil {
		return StateSnapshot{}, err
	}

	tags, err := s.loadTagsLocked(ctx)
	if err != nil {
		return StateSnapshot{}, err
	}

	var cfg Settings
	if ok, err := s.getJSON(ctx, keySettings, &cfg); err != nil {
		return StateSnapshot{}, err
	} else if !ok {
		cfg = Settings{Timezone: "Europe/Berlin", DefaultListID: defaultListID}
	}

	return StateSnapshot{
		Tasks:       tasks,
		Lists:       lists,
		Tags:        tags,
		Templates:   templates,
		Settings:    cfg,
		CurrentUser: user,
	}, nil
}

func (s *Store) loadListsLocked(ctx context.Context, user string) ([]TaskList, error) {
	keys, err := s.records.List(ctx, prefixList)
	if err != nil {
		return nil, err
	}
	out := make([]TaskList, 0, len(keys))
	for _, k := range keys {
		var l TaskList
		ok, err := s.getJSON(ctx, k, &l)
		if err != nil {
			return nil, err
		}
		if ok && canAccessList(l, user) {
			out = append(out, l)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].ID == defaultListID {
			return true
		}
		if out[j].ID == defaultListID {
			return false
		}
		return out[i].CreatedAt < out[j].CreatedAt
	})
	return out, nil
}

func (s *Store) loadTasksLocked(ctx context.Context, allowedLists map[string]bool) ([]Task, error) {
	keys, err := s.records.List(ctx, prefixTask)
	if err != nil {
		return nil, err
	}
	out := make([]Task, 0, len(keys))
	for _, k := range keys {
		var t Task
		ok, err := s.getJSON(ctx, k, &t)
		if err != nil {
			return nil, err
		}
		if !ok {
			continue
		}
		if t.ListID != "" && len(allowedLists) > 0 && !allowedLists[t.ListID] {
			continue
		}
		if t.Subtasks == nil {
			t.Subtasks = []Subtask{}
		}
		if t.Tags == nil {
			t.Tags = []string{}
		}
		out = append(out, t)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Pinned != out[j].Pinned {
			return out[i].Pinned
		}
		if out[i].Completed != out[j].Completed {
			return !out[i].Completed
		}
		if out[i].Order != out[j].Order {
			return out[i].Order < out[j].Order
		}
		if out[i].DueDate != out[j].DueDate {
			if out[i].DueDate == "" {
				return false
			}
			if out[j].DueDate == "" {
				return true
			}
			return out[i].DueDate < out[j].DueDate
		}
		return out[i].UpdatedAt > out[j].UpdatedAt
	})
	return out, nil
}

func (s *Store) loadTemplatesLocked(ctx context.Context) ([]ChecklistTemplate, error) {
	keys, err := s.records.List(ctx, prefixTemplate)
	if err != nil {
		return nil, err
	}
	out := make([]ChecklistTemplate, 0, len(keys))
	for _, k := range keys {
		var tpl ChecklistTemplate
		ok, err := s.getJSON(ctx, k, &tpl)
		if err != nil {
			return nil, err
		}
		if ok {
			out = append(out, tpl)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].BuiltIn != out[j].BuiltIn {
			return out[i].BuiltIn
		}
		return out[i].Name < out[j].Name
	})
	return out, nil
}

func (s *Store) CreateTask(ctx context.Context, user string, input Task) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Task{}, err
	}
	title := strings.TrimSpace(input.Title)
	if title == "" {
		return Task{}, fmt.Errorf("%w: title is required", ErrInvalid)
	}
	if input.ListID == "" {
		input.ListID = defaultListID
	}
	var list TaskList
	if ok, err := s.getJSON(ctx, prefixList+input.ListID, &list); err != nil {
		return Task{}, err
	} else if ok && !canAccessList(list, user) {
		return Task{}, ErrForbidden
	}

	if input.Priority == "" {
		input.Priority = PriorityMedium
	}
	now := nowISO()
	subtasks := make([]Subtask, 0, len(input.Subtasks))
	for _, st := range input.Subtasks {
		stTitle := strings.TrimSpace(st.Title)
		if stTitle == "" {
			continue
		}
		id := st.ID
		if id == "" {
			id = newID("sub")
		}
		subtasks = append(subtasks, Subtask{
			ID:        id,
			Title:     stTitle,
			Completed: st.Completed,
		})
	}

	tags := input.Tags
	if tags == nil {
		tags = []string{}
	}

	task := Task{
		ID:                  newID("task"),
		ListID:              input.ListID,
		Title:               title,
		DescriptionMarkdown: input.DescriptionMarkdown,
		Pinned:              input.Pinned,
		Priority:            input.Priority,
		DueDate:             strings.TrimSpace(input.DueDate),
		Completed:           input.Completed,
		Subtasks:            subtasks,
		Tags:                tags,
		PrinterID:           strings.TrimSpace(input.PrinterID),
		PrinterName:         strings.TrimSpace(input.PrinterName),
		PrintJobID:          strings.TrimSpace(input.PrintJobID),
		PrintJobName:        strings.TrimSpace(input.PrintJobName),
		Project:             strings.TrimSpace(input.Project),
		Owner:               user,
		CreatedAt:           now,
		UpdatedAt:           now,
	}
	if task.Completed {
		task.CompletedAt = now
	}
	if err := s.putJSON(ctx, prefixTask+task.ID, task); err != nil {
		return Task{}, err
	}
	return task, nil
}

func (s *Store) GetTask(ctx context.Context, user, id string) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Task{}, err
	}
	var task Task
	ok, err := s.getJSON(ctx, prefixTask+id, &task)
	if err != nil {
		return Task{}, err
	}
	if !ok {
		return Task{}, ErrNotFound
	}
	var list TaskList
	if ok, err := s.getJSON(ctx, prefixList+task.ListID, &list); err == nil && ok && !canAccessList(list, user) {
		return Task{}, ErrForbidden
	}
	if task.Subtasks == nil {
		task.Subtasks = []Subtask{}
	}
	if task.Tags == nil {
		task.Tags = []string{}
	}
	return task, nil
}

type TaskPatch struct {
	ListID              *string    `json:"listId"`
	Title               *string    `json:"title"`
	DescriptionMarkdown *string    `json:"descriptionMarkdown"`
	Pinned              *bool      `json:"pinned"`
	Priority            *Priority  `json:"priority"`
	DueDate             *string    `json:"dueDate"`
	Completed           *bool      `json:"completed"`
	Subtasks            *[]Subtask `json:"subtasks"`
	Tags                *[]string  `json:"tags"`
	Order               *int       `json:"order"`
	PrinterID           *string    `json:"printerId"`
	PrinterName         *string    `json:"printerName"`
	PrintJobID          *string    `json:"printJobId"`
	PrintJobName        *string    `json:"printJobName"`
	Project             *string    `json:"project"`
}

func (s *Store) UpdateTask(ctx context.Context, user, id string, patch TaskPatch) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Task{}, err
	}
	var task Task
	ok, err := s.getJSON(ctx, prefixTask+id, &task)
	if err != nil {
		return Task{}, err
	}
	if !ok {
		return Task{}, ErrNotFound
	}
	var list TaskList
	if ok, err := s.getJSON(ctx, prefixList+task.ListID, &list); err == nil && ok && !canAccessList(list, user) {
		return Task{}, ErrForbidden
	}

	if patch.ListID != nil && *patch.ListID != "" {
		task.ListID = *patch.ListID
	}
	if patch.Title != nil {
		trimmed := strings.TrimSpace(*patch.Title)
		if trimmed == "" {
			return Task{}, fmt.Errorf("%w: title cannot be empty", ErrInvalid)
		}
		task.Title = trimmed
	}
	if patch.DescriptionMarkdown != nil {
		task.DescriptionMarkdown = *patch.DescriptionMarkdown
	}
	if patch.Pinned != nil {
		task.Pinned = *patch.Pinned
	}
	if patch.Priority != nil {
		task.Priority = *patch.Priority
	}
	if patch.DueDate != nil {
		task.DueDate = strings.TrimSpace(*patch.DueDate)
	}
	if patch.Completed != nil {
		task.Completed = *patch.Completed
		if task.Completed {
			task.CompletedAt = nowISO()
		} else {
			task.CompletedAt = ""
		}
	}
	if patch.Subtasks != nil {
		cleaned := make([]Subtask, 0, len(*patch.Subtasks))
		for _, st := range *patch.Subtasks {
			if strings.TrimSpace(st.Title) == "" {
				continue
			}
			if st.ID == "" {
				st.ID = newID("sub")
			}
			st.Title = strings.TrimSpace(st.Title)
			cleaned = append(cleaned, st)
		}
		task.Subtasks = cleaned
	}
	if patch.Tags != nil {
		task.Tags = append([]string{}, (*patch.Tags)...)
	}
	if patch.Order != nil {
		task.Order = *patch.Order
	}
	if patch.PrinterID != nil {
		task.PrinterID = strings.TrimSpace(*patch.PrinterID)
	}
	if patch.PrinterName != nil {
		task.PrinterName = strings.TrimSpace(*patch.PrinterName)
	}
	if patch.PrintJobID != nil {
		task.PrintJobID = strings.TrimSpace(*patch.PrintJobID)
	}
	if patch.PrintJobName != nil {
		task.PrintJobName = strings.TrimSpace(*patch.PrintJobName)
	}
	if patch.Project != nil {
		task.Project = strings.TrimSpace(*patch.Project)
	}
	task.UpdatedAt = nowISO()

	if err := s.putJSON(ctx, prefixTask+task.ID, task); err != nil {
		return Task{}, err
	}
	return task, nil
}

func (s *Store) DeleteTask(ctx context.Context, user, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return err
	}
	var task Task
	ok, err := s.getJSON(ctx, prefixTask+id, &task)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotFound
	}
	var list TaskList
	if ok, err := s.getJSON(ctx, prefixList+task.ListID, &list); err == nil && ok && !canAccessList(list, user) {
		return ErrForbidden
	}
	return s.records.Delete(ctx, prefixTask+id)
}

func (s *Store) AddSubtask(ctx context.Context, user, taskID, title string) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Task{}, err
	}
	trimmed := strings.TrimSpace(title)
	if trimmed == "" {
		return Task{}, fmt.Errorf("%w: subtask title is required", ErrInvalid)
	}
	var task Task
	ok, err := s.getJSON(ctx, prefixTask+taskID, &task)
	if err != nil {
		return Task{}, err
	}
	if !ok {
		return Task{}, ErrNotFound
	}
	task.Subtasks = append(task.Subtasks, Subtask{
		ID:        newID("sub"),
		Title:     trimmed,
		Completed: false,
	})
	task.UpdatedAt = nowISO()
	if err := s.putJSON(ctx, prefixTask+task.ID, task); err != nil {
		return Task{}, err
	}
	return task, nil
}

func (s *Store) UpdateSubtask(ctx context.Context, user, taskID, subtaskID string, title *string, completed *bool) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Task{}, err
	}
	var task Task
	ok, err := s.getJSON(ctx, prefixTask+taskID, &task)
	if err != nil {
		return Task{}, err
	}
	if !ok {
		return Task{}, ErrNotFound
	}
	found := false
	for i := range task.Subtasks {
		if task.Subtasks[i].ID == subtaskID {
			if title != nil && strings.TrimSpace(*title) != "" {
				task.Subtasks[i].Title = strings.TrimSpace(*title)
			}
			if completed != nil {
				task.Subtasks[i].Completed = *completed
			}
			found = true
			break
		}
	}
	if !found {
		return Task{}, ErrNotFound
	}
	task.UpdatedAt = nowISO()
	if err := s.putJSON(ctx, prefixTask+task.ID, task); err != nil {
		return Task{}, err
	}
	return task, nil
}

func (s *Store) DeleteSubtask(ctx context.Context, user, taskID, subtaskID string) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Task{}, err
	}
	var task Task
	ok, err := s.getJSON(ctx, prefixTask+taskID, &task)
	if err != nil {
		return Task{}, err
	}
	if !ok {
		return Task{}, ErrNotFound
	}
	filtered := make([]Subtask, 0, len(task.Subtasks))
	for _, st := range task.Subtasks {
		if st.ID != subtaskID {
			filtered = append(filtered, st)
		}
	}
	task.Subtasks = filtered
	task.UpdatedAt = nowISO()
	if err := s.putJSON(ctx, prefixTask+task.ID, task); err != nil {
		return Task{}, err
	}
	return task, nil
}

func (s *Store) CreateList(ctx context.Context, user, name, color string, visibility Visibility) (TaskList, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return TaskList{}, err
	}
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return TaskList{}, fmt.Errorf("%w: list name is required", ErrInvalid)
	}
	if visibility == "" {
		visibility = VisibilityShared
	}
	list := TaskList{
		ID:         newID("list"),
		Name:       trimmed,
		Color:      color,
		Owner:      user,
		Visibility: visibility,
		CreatedAt:  nowISO(),
	}
	if err := s.putJSON(ctx, prefixList+list.ID, list); err != nil {
		return TaskList{}, err
	}
	return list, nil
}

func (s *Store) UpdateList(ctx context.Context, user, id string, name *string, color *string, visibility *Visibility) (TaskList, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return TaskList{}, err
	}
	var list TaskList
	ok, err := s.getJSON(ctx, prefixList+id, &list)
	if err != nil {
		return TaskList{}, err
	}
	if !ok {
		return TaskList{}, ErrNotFound
	}
	if !canAccessList(list, user) {
		return TaskList{}, ErrForbidden
	}
	if name != nil && strings.TrimSpace(*name) != "" {
		list.Name = strings.TrimSpace(*name)
	}
	if color != nil {
		list.Color = *color
	}
	if visibility != nil && (*visibility == VisibilityShared || *visibility == VisibilityPrivate) {
		list.Visibility = *visibility
	}
	if err := s.putJSON(ctx, prefixList+list.ID, list); err != nil {
		return TaskList{}, err
	}
	return list, nil
}

func (s *Store) DeleteList(ctx context.Context, user, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id == defaultListID {
		return fmt.Errorf("%w: default list cannot be deleted", ErrInvalid)
	}
	var list TaskList
	ok, err := s.getJSON(ctx, prefixList+id, &list)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotFound
	}
	if !canAccessList(list, user) {
		return ErrForbidden
	}
	return s.records.Delete(ctx, prefixList+id)
}

func (s *Store) loadTagsLocked(ctx context.Context) ([]Tag, error) {
	keys, err := s.records.List(ctx, prefixTag)
	if err != nil {
		return nil, err
	}
	out := make([]Tag, 0, len(keys))
	for _, k := range keys {
		var tag Tag
		ok, err := s.getJSON(ctx, k, &tag)
		if err != nil {
			return nil, err
		}
		if ok {
			out = append(out, tag)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out, nil
}

func (s *Store) CreateTag(ctx context.Context, name, color string) (Tag, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Tag{}, err
	}
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return Tag{}, fmt.Errorf("%w: tag name is required", ErrInvalid)
	}
	c := strings.TrimSpace(color)
	if c == "" {
		c = "#fa6831"
	}
	tag := Tag{
		ID:    newID("tag"),
		Name:  trimmed,
		Color: c,
	}
	if err := s.putJSON(ctx, prefixTag+tag.ID, tag); err != nil {
		return Tag{}, err
	}
	return tag, nil
}

func (s *Store) DeleteTag(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.records.Delete(ctx, prefixTag+id)
}

func (s *Store) CreateTemplate(ctx context.Context, tpl ChecklistTemplate) (ChecklistTemplate, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return ChecklistTemplate{}, err
	}
	tpl.Name = strings.TrimSpace(tpl.Name)
	if tpl.Name == "" {
		return ChecklistTemplate{}, fmt.Errorf("%w: template name is required", ErrInvalid)
	}
	tpl.ID = newID("tpl")
	tpl.BuiltIn = false
	if err := s.putJSON(ctx, prefixTemplate+tpl.ID, tpl); err != nil {
		return ChecklistTemplate{}, err
	}
	return tpl, nil
}

func (s *Store) ReorderTasks(ctx context.Context, user string, orderedIDs []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return err
	}
	for idx, id := range orderedIDs {
		var task Task
		ok, err := s.getJSON(ctx, prefixTask+id, &task)
		if err != nil || !ok {
			continue
		}
		var list TaskList
		if okL, errL := s.getJSON(ctx, prefixList+task.ListID, &list); errL == nil && okL && !canAccessList(list, user) {
			continue
		}
		task.Order = idx + 1
		task.UpdatedAt = nowISO()
		if err := s.putJSON(ctx, prefixTask+task.ID, task); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) DeleteTemplate(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	var tpl ChecklistTemplate
	ok, err := s.getJSON(ctx, prefixTemplate+id, &tpl)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotFound
	}
	return s.records.Delete(ctx, prefixTemplate+id)
}

func (s *Store) UpdateSettings(ctx context.Context, patch Settings) (Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return Settings{}, err
	}
	var cfg Settings
	_, _ = s.getJSON(ctx, keySettings, &cfg)
	if strings.TrimSpace(patch.Timezone) != "" {
		cfg.Timezone = strings.TrimSpace(patch.Timezone)
	}
	if strings.TrimSpace(patch.DefaultListID) != "" {
		cfg.DefaultListID = strings.TrimSpace(patch.DefaultListID)
	}
	if err := s.putJSON(ctx, keySettings, cfg); err != nil {
		return Settings{}, err
	}
	return cfg, nil
}

// ExportListMarkdown renders a list (or "all") into portable Markdown,
// preserving ==highlights==, links, subtasks, due dates, priority, and printer tags.
func (s *Store) ExportListMarkdown(ctx context.Context, user, listID string) (string, string, error) {
	snap, err := s.Snapshot(ctx, user)
	if err != nil {
		return "", "", err
	}

	title := "Alle Aufgaben"
	filename := "tasks-alle.md"
	if listID != "" && listID != "all" {
		found := false
		for _, l := range snap.Lists {
			if l.ID == listID {
				title = l.Name
				filename = "tasks-" + sanitizeFilename(l.Name) + ".md"
				found = true
				break
			}
		}
		if !found {
			return "", "", ErrNotFound
		}
	}

	var b strings.Builder
	b.WriteString("# " + title + "\n\n")
	for _, t := range snap.Tasks {
		if listID != "" && listID != "all" && t.ListID != listID {
			continue
		}
		check := " "
		if t.Completed {
			check = "x"
		}
		b.WriteString(fmt.Sprintf("## [%s] %s", check, t.Title))
		if t.Pinned {
			b.WriteString(" 📌")
		}
		b.WriteString("\n\n")

		var meta []string
		if t.Priority != "" {
			meta = append(meta, "Priorität: "+string(t.Priority))
		}
		if t.DueDate != "" {
			meta = append(meta, "Fällig: "+t.DueDate)
		}
		if t.PrinterName != "" {
			meta = append(meta, "Drucker: "+t.PrinterName)
		}
		if t.PrintJobName != "" {
			meta = append(meta, "Druckauftrag: "+t.PrintJobName)
		}
		if t.Project != "" {
			meta = append(meta, "Projekt: "+t.Project)
		}
		if len(meta) > 0 {
			b.WriteString("_" + strings.Join(meta, " · ") + "_\n\n")
		}

		if strings.TrimSpace(t.DescriptionMarkdown) != "" {
			b.WriteString(strings.TrimSpace(t.DescriptionMarkdown) + "\n\n")
		}

		if len(t.Subtasks) > 0 {
			b.WriteString("### Unteraufgaben\n\n")
			for _, st := range t.Subtasks {
				stCheck := " "
				if st.Completed {
					stCheck = "x"
				}
				b.WriteString(fmt.Sprintf("- [%s] %s\n", stCheck, st.Title))
			}
			b.WriteString("\n")
		}
	}

	return filename, b.String(), nil
}

// RestoreBackup replaces the user's tasks, lists, tags, templates, and settings
// from a previously exported JSON snapshot. Private lists belonging to other users
// are left untouched.
func (s *Store) RestoreBackup(ctx context.Context, user string, snap StateSnapshot) (StateSnapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureSeeded(ctx); err != nil {
		return StateSnapshot{}, err
	}

	// Ensure default "general" list always exists.
	hasGeneral := false
	for _, l := range snap.Lists {
		if l.ID == defaultListID {
			hasGeneral = true
			break
		}
	}
	if !hasGeneral {
		snap.Lists = append([]TaskList{{
			ID:         defaultListID,
			Name:       "Allgemein",
			Color:      "#fa6831",
			Owner:      "system",
			Visibility: VisibilityShared,
			CreatedAt:  nowISO(),
		}}, snap.Lists...)
	}

	// Clear existing accessible records before writing restored ones.
	for _, prefix := range []string{prefixTask, prefixList, prefixTag, prefixTemplate} {
		keys, err := s.records.List(ctx, prefix)
		if err != nil {
			return StateSnapshot{}, err
		}
		for _, k := range keys {
			if err := s.records.Delete(ctx, k); err != nil {
				return StateSnapshot{}, err
			}
		}
	}

	for _, l := range snap.Lists {
		if strings.TrimSpace(l.ID) == "" || strings.TrimSpace(l.Name) == "" {
			continue
		}
		if l.Visibility != VisibilityPrivate {
			l.Visibility = VisibilityShared
		}
		if l.Owner == "" {
			l.Owner = user
		}
		if err := s.putJSON(ctx, prefixList+l.ID, l); err != nil {
			return StateSnapshot{}, err
		}
	}
	for _, t := range snap.Tasks {
		if strings.TrimSpace(t.ID) == "" || strings.TrimSpace(t.Title) == "" {
			continue
		}
		if strings.TrimSpace(t.ListID) == "" {
			t.ListID = defaultListID
		}
		if t.Subtasks == nil {
			t.Subtasks = []Subtask{}
		}
		if t.Tags == nil {
			t.Tags = []string{}
		}
		if t.Owner == "" {
			t.Owner = user
		}
		if err := s.putJSON(ctx, prefixTask+t.ID, t); err != nil {
			return StateSnapshot{}, err
		}
	}
	for _, tag := range snap.Tags {
		if strings.TrimSpace(tag.ID) == "" || strings.TrimSpace(tag.Name) == "" {
			continue
		}
		if err := s.putJSON(ctx, prefixTag+tag.ID, tag); err != nil {
			return StateSnapshot{}, err
		}
	}
	for _, tpl := range snap.Templates {
		if strings.TrimSpace(tpl.ID) == "" || strings.TrimSpace(tpl.Name) == "" {
			continue
		}
		if tpl.Items == nil {
			tpl.Items = []string{}
		}
		if err := s.putJSON(ctx, prefixTemplate+tpl.ID, tpl); err != nil {
			return StateSnapshot{}, err
		}
	}

	cfg := snap.Settings
	if strings.TrimSpace(cfg.Timezone) == "" {
		cfg.Timezone = "Europe/Berlin"
	}
	if strings.TrimSpace(cfg.DefaultListID) == "" {
		cfg.DefaultListID = defaultListID
	}
	if err := s.putJSON(ctx, keySettings, cfg); err != nil {
		return StateSnapshot{}, err
	}

	snap.Settings = cfg
	snap.CurrentUser = user
	return snap, nil
}

func sanitizeFilename(name string) string {
	lower := strings.ToLower(strings.TrimSpace(name))
	var b strings.Builder
	for _, r := range lower {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		} else if r == ' ' || r == '-' || r == '_' {
			b.WriteRune('-')
		}
	}
	if b.Len() == 0 {
		return "liste"
	}
	return b.String()
}
