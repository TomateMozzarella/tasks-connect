package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/tomatemozzarella/tasks-connect/internal/store"
)

// NewHandler constructs the HTTP handler served under the module's routesapi mount.
func NewHandler(s *store.Store) http.Handler {
	mux := http.NewServeMux()
	h := &handler{store: s}

	mux.HandleFunc("GET /snapshot", h.getState)

	mux.HandleFunc("GET /tasks", h.listTasks)
	mux.HandleFunc("POST /tasks", h.createTask)
	mux.HandleFunc("POST /tasks/reorder", h.reorderTasks)
	mux.HandleFunc("GET /tasks/{id}", h.getTask)
	mux.HandleFunc("PATCH /tasks/{id}", h.updateTask)
	mux.HandleFunc("DELETE /tasks/{id}", h.deleteTask)

	mux.HandleFunc("POST /tasks/{id}/subtasks", h.addSubtask)
	mux.HandleFunc("PATCH /tasks/{id}/subtasks/{subtaskId}", h.updateSubtask)
	mux.HandleFunc("DELETE /tasks/{id}/subtasks/{subtaskId}", h.deleteSubtask)

	mux.HandleFunc("GET /lists", h.getLists)
	mux.HandleFunc("POST /lists", h.createList)
	mux.HandleFunc("PATCH /lists/{id}", h.updateList)
	mux.HandleFunc("DELETE /lists/{id}", h.deleteList)
	mux.HandleFunc("GET /lists/{id}/export", h.exportList)

	mux.HandleFunc("GET /templates", h.getTemplates)
	mux.HandleFunc("POST /templates", h.createTemplate)
	mux.HandleFunc("DELETE /templates/{id}", h.deleteTemplate)

	mux.HandleFunc("POST /tags", h.createTag)
	mux.HandleFunc("DELETE /tags/{id}", h.deleteTag)

	mux.HandleFunc("PATCH /settings", h.updateSettings)
	mux.HandleFunc("POST /backup/restore", h.restoreBackup)

	return mux
}

type handler struct {
	store *store.Store
}

// extractUser resolves the authenticated principal forwarded by Prusa Connect Local.
// When running in single-user local mode without identity headers, it defaults to "local".
func extractUser(r *http.Request) string {
	for _, header := range []string{"X-Connect-User", "X-Prusa-User", "X-Remote-User"} {
		if v := strings.TrimSpace(r.Header.Get(header)); v != "" {
			return v
		}
	}
	return "local"
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
	case errors.Is(err, store.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"error": err.Error()})
	case errors.Is(err, store.ErrInvalid):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
}

func decodeJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 2<<20))
	if err := dec.Decode(dst); err != nil {
		return errors.Join(store.ErrInvalid, err)
	}
	return nil
}

func (h *handler) getState(w http.ResponseWriter, r *http.Request) {
	snap, err := h.store.Snapshot(r.Context(), extractUser(r))
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (h *handler) listTasks(w http.ResponseWriter, r *http.Request) {
	snap, err := h.store.Snapshot(r.Context(), extractUser(r))
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap.Tasks)
}

func (h *handler) createTask(w http.ResponseWriter, r *http.Request) {
	var input store.Task
	if err := decodeJSON(r, &input); err != nil {
		writeErr(w, err)
		return
	}
	created, err := h.store.CreateTask(r.Context(), extractUser(r), input)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *handler) reorderTasks(w http.ResponseWriter, r *http.Request) {
	var body struct {
		OrderedIDs []string `json:"orderedIds"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, err)
		return
	}
	if err := h.store.ReorderTasks(r.Context(), extractUser(r), body.OrderedIDs); err != nil {
		writeErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) getTask(w http.ResponseWriter, r *http.Request) {
	task, err := h.store.GetTask(r.Context(), extractUser(r), r.PathValue("id"))
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, task)
}

func (h *handler) updateTask(w http.ResponseWriter, r *http.Request) {
	var patch store.TaskPatch
	if err := decodeJSON(r, &patch); err != nil {
		writeErr(w, err)
		return
	}
	updated, err := h.store.UpdateTask(r.Context(), extractUser(r), r.PathValue("id"), patch)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (h *handler) deleteTask(w http.ResponseWriter, r *http.Request) {
	if err := h.store.DeleteTask(r.Context(), extractUser(r), r.PathValue("id")); err != nil {
		writeErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) addSubtask(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Title string `json:"title"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, err)
		return
	}
	task, err := h.store.AddSubtask(r.Context(), extractUser(r), r.PathValue("id"), body.Title)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, task)
}

func (h *handler) updateSubtask(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Title     *string `json:"title"`
		Completed *bool   `json:"completed"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, err)
		return
	}
	task, err := h.store.UpdateSubtask(
		r.Context(),
		extractUser(r),
		r.PathValue("id"),
		r.PathValue("subtaskId"),
		body.Title,
		body.Completed,
	)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, task)
}

func (h *handler) deleteSubtask(w http.ResponseWriter, r *http.Request) {
	if _, err := h.store.DeleteSubtask(r.Context(), extractUser(r), r.PathValue("id"), r.PathValue("subtaskId")); err != nil {
		writeErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) getLists(w http.ResponseWriter, r *http.Request) {
	snap, err := h.store.Snapshot(r.Context(), extractUser(r))
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap.Lists)
}

func (h *handler) createList(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name       string           `json:"name"`
		Color      string           `json:"color"`
		Visibility store.Visibility `json:"visibility"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, err)
		return
	}
	created, err := h.store.CreateList(r.Context(), extractUser(r), body.Name, body.Color, body.Visibility)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *handler) updateList(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name       *string           `json:"name"`
		Color      *string           `json:"color"`
		Visibility *store.Visibility `json:"visibility"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, err)
		return
	}
	updated, err := h.store.UpdateList(r.Context(), extractUser(r), r.PathValue("id"), body.Name, body.Color, body.Visibility)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (h *handler) deleteList(w http.ResponseWriter, r *http.Request) {
	if err := h.store.DeleteList(r.Context(), extractUser(r), r.PathValue("id")); err != nil {
		writeErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) exportList(w http.ResponseWriter, r *http.Request) {
	filename, markdown, err := h.store.ExportListMarkdown(r.Context(), extractUser(r), r.PathValue("id"))
	if err != nil {
		writeErr(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(markdown))
}

func (h *handler) getTemplates(w http.ResponseWriter, r *http.Request) {
	snap, err := h.store.Snapshot(r.Context(), extractUser(r))
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, snap.Templates)
}

func (h *handler) createTemplate(w http.ResponseWriter, r *http.Request) {
	var tpl store.ChecklistTemplate
	if err := decodeJSON(r, &tpl); err != nil {
		writeErr(w, err)
		return
	}
	created, err := h.store.CreateTemplate(r.Context(), tpl)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *handler) deleteTemplate(w http.ResponseWriter, r *http.Request) {
	if err := h.store.DeleteTemplate(r.Context(), r.PathValue("id")); err != nil {
		writeErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) createTag(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name  string `json:"name"`
		Color string `json:"color"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, err)
		return
	}
	created, err := h.store.CreateTag(r.Context(), body.Name, body.Color)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *handler) deleteTag(w http.ResponseWriter, r *http.Request) {
	if err := h.store.DeleteTag(r.Context(), r.PathValue("id")); err != nil {
		writeErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) updateSettings(w http.ResponseWriter, r *http.Request) {
	var cfg store.Settings
	if err := decodeJSON(r, &cfg); err != nil {
		writeErr(w, err)
		return
	}
	updated, err := h.store.UpdateSettings(r.Context(), cfg)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (h *handler) restoreBackup(w http.ResponseWriter, r *http.Request) {
	var snap store.StateSnapshot
	if err := decodeJSON(r, &snap); err != nil {
		writeErr(w, err)
		return
	}
	restored, err := h.store.RestoreBackup(r.Context(), extractUser(r), snap)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, restored)
}
