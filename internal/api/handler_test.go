package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/tomatemozzarella/tasks-connect/internal/api"
	"github.com/tomatemozzarella/tasks-connect/internal/store"
)

type memRecords struct {
	mu   sync.Mutex
	data map[string][]byte
}

func newMemRecords() *memRecords {
	return &memRecords{data: make(map[string][]byte)}
}

func (m *memRecords) Get(_ context.Context, key string) ([]byte, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.data[key]
	if !ok {
		return nil, false, nil
	}
	cp := append([]byte(nil), v...)
	return cp, true, nil
}

func (m *memRecords) Put(_ context.Context, key string, value []byte) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.data[key] = append([]byte(nil), value...)
	return nil
}

func (m *memRecords) Delete(_ context.Context, key string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.data, key)
	return nil
}

func (m *memRecords) List(_ context.Context, prefix string) ([]string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var keys []string
	for k := range m.data {
		if strings.HasPrefix(k, prefix) {
			keys = append(keys, k)
		}
	}
	return keys, nil
}

func TestAcceptanceScenarioAndExport(t *testing.T) {
	rec := newMemRecords()
	s := store.New(rec)
	h := api.NewHandler(s)

	// 1. Create "PETG-Testdruck vorbereiten" with subtask, highlight, and link.
	payload := map[string]any{
		"title":               "PETG-Testdruck vorbereiten",
		"dueDate":             "2026-12-14",
		"priority":            "high",
		"pinned":              true,
		"printerName":         "COREONE",
		"descriptionMarkdown": "==Vor dem Start unbedingt die erste Schicht prüfen.==\n\nAktuelles [Druckprofil](https://example.org/petg) verwenden.",
		"subtasks": []map[string]any{
			{"title": "Druckbett reinigen", "completed": false},
		},
	}
	body, _ := json.Marshal(payload)
	req := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewReader(body))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", w.Code, w.Body.String())
	}

	var created store.Task
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode created task: %v", err)
	}
	if len(created.Subtasks) != 1 {
		t.Fatalf("expected 1 subtask, got %d", len(created.Subtasks))
	}

	// 2. Toggle subtask completed (simulating dashboard card click).
	patchBody := []byte(`{"completed": true}`)
	req = httptest.NewRequest(http.MethodPatch, "/tasks/"+created.ID+"/subtasks/"+created.Subtasks[0].ID, bytes.NewReader(patchBody))
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 on subtask toggle, got %d: %s", w.Code, w.Body.String())
	}

	// 3. Re-instantiate store over same records (simulating page/server reload).
	reloadedStore := store.New(rec)
	reloadedHandler := api.NewHandler(reloadedStore)
	req = httptest.NewRequest(http.MethodGet, "/tasks/"+created.ID, nil)
	w = httptest.NewRecorder()
	reloadedHandler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 on reload, got %d", w.Code)
	}
	var reloaded store.Task
	_ = json.Unmarshal(w.Body.Bytes(), &reloaded)
	if !reloaded.Subtasks[0].Completed {
		t.Fatalf("expected subtask completed to persist after reload")
	}
	if !strings.Contains(reloaded.DescriptionMarkdown, "==Vor dem Start unbedingt die erste Schicht prüfen.==") {
		t.Fatalf("expected highlight syntax to persist: %s", reloaded.DescriptionMarkdown)
	}

	// 4. Export list as Markdown and verify highlight + link + subtask state.
	req = httptest.NewRequest(http.MethodGet, "/lists/all/export", nil)
	w = httptest.NewRecorder()
	reloadedHandler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 on export, got %d", w.Code)
	}
	md := w.Body.String()
	for _, want := range []string{
		"PETG-Testdruck vorbereiten",
		"==Vor dem Start unbedingt die erste Schicht prüfen.==",
		"[Druckprofil](https://example.org/petg)",
		"- [x] Druckbett reinigen",
	} {
		if !strings.Contains(md, want) {
			t.Errorf("export missing %q\ngot:\n%s", want, md)
		}
	}
}

func TestPrivateListOwnershipIsolation(t *testing.T) {
	rec := newMemRecords()
	h := api.NewHandler(store.New(rec))

	// User alice creates a private list.
	req := httptest.NewRequest(http.MethodPost, "/lists", strings.NewReader(`{"name":"Privat","visibility":"private"}`))
	req.Header.Set("X-Connect-User", "alice")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d", w.Code)
	}
	var list store.TaskList
	_ = json.Unmarshal(w.Body.Bytes(), &list)

	// User bob should not see alice's private list in /lists.
	req = httptest.NewRequest(http.MethodGet, "/lists", nil)
	req.Header.Set("X-Connect-User", "bob")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if strings.Contains(w.Body.String(), list.ID) {
		t.Fatalf("bob should not see alice's private list")
	}
}

func TestBackupRestoreRoundtrip(t *testing.T) {
	rec := newMemRecords()
	h := api.NewHandler(store.New(rec))

	// Create a task and take a snapshot.
	req := httptest.NewRequest(http.MethodPost, "/tasks", strings.NewReader(`{"title":"Backup Test Task","priority":"high","project":"CoreOne"}`))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("create task: expected 201, got %d", w.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/snapshot", nil)
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("snapshot: expected 200, got %d", w.Code)
	}
	backupJSON := w.Body.Bytes()

	// Restore into a brand-new empty store and verify task & project survive.
	h2 := api.NewHandler(store.New(newMemRecords()))
	req = httptest.NewRequest(http.MethodPost, "/backup/restore", bytes.NewReader(backupJSON))
	w = httptest.NewRecorder()
	h2.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("restore: expected 200, got %d: %s", w.Code, w.Body.String())
	}

	req = httptest.NewRequest(http.MethodGet, "/snapshot", nil)
	w = httptest.NewRecorder()
	h2.ServeHTTP(w, req)
	if !strings.Contains(w.Body.String(), "Backup Test Task") || !strings.Contains(w.Body.String(), "CoreOne") {
		t.Fatalf("restored snapshot missing expected task: %s", w.Body.String())
	}
}
