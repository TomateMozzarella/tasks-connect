// Command tasks is a standalone service module for Prusa Connect Local.
// It persists tasks, lists, reusable checklists, and settings in the host's
// stateapi key/value store and exposes a local HTTP API via routesapi.
package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/prusa3d/prusa-connect/sdk/extension"
	"github.com/prusa3d/prusa-connect/sdk/routesapi"
	"github.com/prusa3d/prusa-connect/sdk/stateapi"
	"github.com/prusa3d/prusa-connect/sdk/wire"
	"github.com/prusa3d/prusa-connect/sdk/wirerpc"
	"github.com/tomatemozzarella/tasks-connect/internal/api"
	"github.com/tomatemozzarella/tasks-connect/internal/store"
)

//go:embed openapi.json
var openAPIDoc []byte

const (
	moduleName    = "tasks"
	moduleVersion = extension.Version("0.2.0")
)

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{
		Level: slog.LevelDebug,
	}))
	slog.SetDefault(logger)

	logger.Info("starting tasks module", "version", string(moduleVersion))
	if err := run(logger); err != nil {
		logger.Error("module exited with error", "err", err)
		fmt.Fprintf(os.Stderr, "%s: %v\n", moduleName, err)
		os.Exit(1)
	}
	logger.Info("tasks module stopped cleanly")
}

func handshakeLine() (string, error) {
	return wire.Handshake{
		Protocol: wire.ProtocolMajor,
		MinMinor: wire.MinMinor,
		MaxMinor: wire.MaxMinor,
		Address:  wire.StdioAddress,
	}.Line()
}

func buildInfo() (wirerpc.Info, error) {
	return routesapi.Describe(wirerpc.Info{
		Name:     moduleName,
		Version:  moduleVersion,
		Contract: wirerpc.Contract,
		Serves:   []wirerpc.Method{wirerpc.MethodConfigure},
	}, openAPIDoc)
}

func run(logger *slog.Logger) error {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	// Validate OpenAPI description before announcing readiness to the host.
	info, err := buildInfo()
	if err != nil {
		return fmt.Errorf("build module info: %w", err)
	}

	// Complete the Connect Local stdio handshake before starting wirerpc.
	line, err := handshakeLine()
	if err != nil {
		return fmt.Errorf("build handshake: %w", err)
	}
	if _, err := os.Stdout.WriteString(line); err != nil {
		return fmt.Errorf("write handshake: %w", err)
	}
	logger.Info("stdio handshake sent", "protocol", wire.ProtocolMajor, "min_minor", wire.MinMinor, "max_minor", wire.MaxMinor)

	serves := wirerpc.Methods{}
	conn, err := wirerpc.NewConn(stdioStream{}, wirerpc.Options{
		Role:    wirerpc.RoleChild,
		Methods: serves,
		Logger:  logger,
	})
	if err != nil {
		return fmt.Errorf("init wirerpc: %w", err)
	}

	records := stateapi.NewClient(conn)
	hybrid := newHybridRecords(records, filepath.Join(os.TempDir(), "prusa-connect-tasks"), logger)
	taskStore := store.New(hybrid)
	handler := loggingMiddleware(logger, api.NewHandler(taskStore))

	maps.Copy(serves, wirerpc.Methods{
		wirerpc.MethodInfo: func(context.Context, wirerpc.Call) (any, error) {
			logger.Debug("serving plugin.info", "serves", info.Serves)
			return info, nil
		},
		wirerpc.MethodConfigure: func(ctx context.Context, call wirerpc.Call) (any, error) {
			var settings wirerpc.Settings
			if len(call.Params) > 0 {
				if err := json.Unmarshal(call.Params, &settings); err != nil {
					logger.Warn("failed to decode plugin.configure settings", "err", err)
				}
			}
			if settings.Grants != nil && settings.Grants.Data != "" {
				hybrid.SetDataDir(settings.Grants.Data)
				logger.Info("configured module data directory", "data_dir", settings.Grants.Data)
			}
			var cfg struct {
				DefaultTimezone string `json:"default_timezone"`
			}
			if len(settings.Config) > 0 {
				_ = json.Unmarshal(settings.Config, &cfg)
			}
			if cfg.DefaultTimezone != "" {
				_, _ = taskStore.UpdateSettings(ctx, store.Settings{Timezone: cfg.DefaultTimezone})
			}
			logger.Info("plugin.configure completed", "default_timezone", cfg.DefaultTimezone)
			return nil, nil
		},
		wirerpc.MethodShutdown: func(context.Context, wirerpc.Call) (any, error) {
			logger.Info("received shutdown request from host")
			cancel()
			return nil, nil
		},
		routesapi.MethodServe: routesapi.Serve(handler),
	})

	logger.Info("entering wirerpc serve loop")
	return conn.Serve(ctx)
}

func loggingMiddleware(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rw := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rw, r)
		logger.Debug("http request",
			"method", r.Method,
			"path", r.URL.Path,
			"status", rw.status,
			"duration_ms", time.Since(start).Milliseconds(),
		)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

// stdioStream bridges os.Stdin and os.Stdout as an io.ReadWriteCloser for wirerpc.
type stdioStream struct{}

func (stdioStream) Read(p []byte) (int, error)  { return os.Stdin.Read(p) }
func (stdioStream) Write(p []byte) (int, error) { return os.Stdout.Write(p) }
func (stdioStream) Close() error                { return nil }

// hybridRecords uses the host's stateapi when available and transparently falls
// back to an atomic file store in the host-granted data directory (needs.data: true)
// when the deployment runs without a stateapi record backend.
type hybridRecords struct {
	mu          sync.RWMutex
	client      stateapi.Records
	fileStore   *store.FileRecordStore
	useFallback bool
	logger      *slog.Logger
}

func newHybridRecords(client stateapi.Records, defaultDir string, logger *slog.Logger) *hybridRecords {
	return &hybridRecords{
		client:    client,
		fileStore: store.NewFileRecordStore(defaultDir),
		logger:    logger,
	}
}

func (h *hybridRecords) SetDataDir(dir string) {
	h.fileStore.SetDir(dir)
}

func (h *hybridRecords) isFallback() bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.useFallback
}

func (h *hybridRecords) maybeSwitchFallback(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	if strings.Contains(msg, "-32601") || strings.Contains(msg, "serves no method") || strings.Contains(msg, "STATE_NOT_CONFIGURED") {
		h.mu.Lock()
		if !h.useFallback {
			h.useFallback = true
			if h.logger != nil {
				h.logger.Info("stateapi unavailable on host; switching to persistent module data directory store")
			}
		}
		h.mu.Unlock()
		return true
	}
	return false
}

func (h *hybridRecords) Get(ctx context.Context, key string) ([]byte, bool, error) {
	if h.isFallback() {
		return h.fileStore.Get(ctx, key)
	}
	rec, err := h.client.Get(ctx, stateapi.Key(key))
	if err != nil {
		if h.maybeSwitchFallback(err) {
			return h.fileStore.Get(ctx, key)
		}
		return nil, false, nil
	}
	return rec.Bytes, true, nil
}

func (h *hybridRecords) Put(ctx context.Context, key string, value []byte) error {
	if h.isFallback() {
		return h.fileStore.Put(ctx, key, value)
	}
	_, err := h.client.Put(ctx, stateapi.Key(key), value)
	if err != nil {
		if h.maybeSwitchFallback(err) {
			return h.fileStore.Put(ctx, key, value)
		}
		if h.logger != nil {
			h.logger.Error("stateapi put failed", "key", key, "err", err)
		}
	}
	return err
}

func (h *hybridRecords) Delete(ctx context.Context, key string) error {
	if h.isFallback() {
		return h.fileStore.Delete(ctx, key)
	}
	err := h.client.Delete(ctx, stateapi.Key(key))
	if err != nil {
		if h.maybeSwitchFallback(err) {
			return h.fileStore.Delete(ctx, key)
		}
		if h.logger != nil {
			h.logger.Error("stateapi delete failed", "key", key, "err", err)
		}
	}
	return err
}

func (h *hybridRecords) List(ctx context.Context, prefix string) ([]string, error) {
	if h.isFallback() {
		return h.fileStore.List(ctx, prefix)
	}
	keys, err := h.client.List(ctx, stateapi.Key(prefix))
	if err != nil {
		if h.maybeSwitchFallback(err) {
			return h.fileStore.List(ctx, prefix)
		}
		if h.logger != nil {
			h.logger.Error("stateapi list failed", "prefix", prefix, "err", err)
		}
		return nil, err
	}
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		out = append(out, string(k))
	}
	return out, nil
}
