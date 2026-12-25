package store

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// FileRecordStore persists key/value records atomically into a JSON file
// inside the host-granted module data directory (needs.data: true).
type FileRecordStore struct {
	mu      sync.Mutex
	path    string
	loaded  bool
	records map[string][]byte
}

func NewFileRecordStore(dir string) *FileRecordStore {
	return &FileRecordStore{
		path:    filepath.Join(dir, "tasks-records.json"),
		records: make(map[string][]byte),
	}
}

func (f *FileRecordStore) SetDir(dir string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if dir == "" {
		return
	}
	f.path = filepath.Join(dir, "tasks-records.json")
	f.loaded = false
}

func (f *FileRecordStore) ensureLoadedLocked() error {
	if f.loaded {
		return nil
	}
	f.records = make(map[string][]byte)
	raw, err := os.ReadFile(f.path)
	if err != nil {
		if os.IsNotExist(err) {
			f.loaded = true
			return nil
		}
		return err
	}
	var decoded map[string][]byte
	if err := json.Unmarshal(raw, &decoded); err != nil {
		return err
	}
	if decoded != nil {
		f.records = decoded
	}
	f.loaded = true
	return nil
}

func (f *FileRecordStore) saveLocked() error {
	if err := os.MkdirAll(filepath.Dir(f.path), 0o755); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(f.records, "", "  ")
	if err != nil {
		return err
	}
	tmp := f.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, f.path)
}

func (f *FileRecordStore) Get(_ context.Context, key string) ([]byte, bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := f.ensureLoadedLocked(); err != nil {
		return nil, false, err
	}
	v, ok := f.records[key]
	if !ok {
		return nil, false, nil
	}
	return append([]byte(nil), v...), true, nil
}

func (f *FileRecordStore) Put(_ context.Context, key string, value []byte) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := f.ensureLoadedLocked(); err != nil {
		return err
	}
	f.records[key] = append([]byte(nil), value...)
	return f.saveLocked()
}

func (f *FileRecordStore) Delete(_ context.Context, key string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := f.ensureLoadedLocked(); err != nil {
		return err
	}
	delete(f.records, key)
	return f.saveLocked()
}

func (f *FileRecordStore) List(_ context.Context, prefix string) ([]string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := f.ensureLoadedLocked(); err != nil {
		return nil, err
	}
	var keys []string
	for k := range f.records {
		if strings.HasPrefix(k, prefix) {
			keys = append(keys, k)
		}
	}
	return keys, nil
}
