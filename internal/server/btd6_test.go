package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"omnihub/internal/auth"
	"omnihub/internal/library"
)

func TestBTD6ConfigActionAndAccessBoundaries(t *testing.T) {
	base := t.TempDir()
	authDB, err := auth.OpenDB(filepath.Join(base, "auth.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer authDB.Close()
	if _, err := authDB.CreateUser("admin", "password", auth.RoleAdmin, auth.LevelAdmin); err != nil {
		t.Fatal(err)
	}
	if err := authDB.CreateSession(1, "web-session", time.Hour); err != nil {
		t.Fatal(err)
	}

	mgr := library.NewManager()
	libPath := filepath.Join(base, "lib")
	if err := os.MkdirAll(libPath, 0755); err != nil {
		t.Fatal(err)
	}
	lib, err := mgr.AddLibrary(libPath, true)
	if err != nil {
		t.Fatal(err)
	}

	btd6Dir := filepath.Join(lib.RootPath, "standalone_games", "steam_games", "015 - Bloons TD 6", "BloonsTD6")
	if err := os.MkdirAll(filepath.Join(btd6Dir, "Mods"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(btd6Dir, "BloonsTD6.exe"), []byte("exe"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(btd6Dir, "Mods", "OmniBTD6.dll"), []byte("dll"), 0644); err != nil {
		t.Fatal(err)
	}

	router, err := NewRouter(mgr, authDB, base, "local-secret")
	if err != nil {
		t.Fatal(err)
	}
	defer router.Close()
	handler := auth.NewMiddleware(authDB, "local-secret").Handler(router)
	gameID := "steam/015 - Bloons TD 6"

	// 1. Browser session (non-native client) must be rejected.
	req := httptest.NewRequest(http.MethodGet, "/api/btd6/state?library_id="+lib.ID+"&id=steam%2F015%20-%20Bloons%20TD%206", nil)
	req.RemoteAddr = "127.0.0.1:18000"
	req.AddCookie(&http.Cookie{Name: "omni_token", Value: "web-session"})
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for web session, got %d (%s)", w.Code, w.Body.String())
	}

	// 2. Trusted local GUI client can read initial state.
	req = httptest.NewRequest(http.MethodGet, "/api/btd6/state?library_id="+lib.ID+"&id=steam%2F015%20-%20Bloons%20TD%206", nil)
	req.RemoteAddr = "127.0.0.1:18000"
	req.Header.Set("X-Omni-Local-Token", "local-secret")
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for local state, got %d (%s)", w.Code, w.Body.String())
	}
	var stResp map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &stResp); err != nil {
		t.Fatal(err)
	}
	if stResp["mod_installed"] != true {
		t.Fatalf("expected mod_installed=true, got %v", stResp["mod_installed"])
	}

	// 3. Config update writes clamped JSON atomically.
	cfgBody, _ := json.Marshal(map[string]any{
		"library_id": lib.ID,
		"id":         gameID,
		"config": map[string]any{
			"speed_multiplier":     99,
			"auto_collect_pickups": true,
			"infinite_lives":       true,
			"show_in_game_overlay": true,
		},
	})
	req = httptest.NewRequest(http.MethodPost, "/api/btd6/config", strings.NewReader(string(cfgBody)))
	req.RemoteAddr = "127.0.0.1:18000"
	req.Header.Set("X-Omni-Local-Token", "local-secret")
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 on config save, got %d (%s)", w.Code, w.Body.String())
	}
	savedCfg := readBTD6Config(filepath.Join(btd6Dir, "UserData", "OmniBTD6", "config.json"))
	if savedCfg.SpeedMultiplier != 20 || !savedCfg.InfiniteLives {
		t.Fatalf("unexpected clamped config: %+v", savedCfg)
	}

	// 4. Action queues command and rejects unknown/invalid actions.
	actBody, _ := json.Marshal(map[string]any{
		"library_id": lib.ID,
		"id":         gameID,
		"op":         "add_monkey_money",
		"amount":     10000,
	})
	req = httptest.NewRequest(http.MethodPost, "/api/btd6/action", strings.NewReader(string(actBody)))
	req.RemoteAddr = "127.0.0.1:18000"
	req.Header.Set("X-Omni-Local-Token", "local-secret")
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 on action, got %d (%s)", w.Code, w.Body.String())
	}
	queueBytes, err := os.ReadFile(filepath.Join(btd6Dir, "UserData", "OmniBTD6", "commands.queue"))
	if err != nil || !strings.Contains(string(queueBytes), "add_monkey_money") {
		t.Fatalf("expected queued command, got %q (err=%v)", string(queueBytes), err)
	}

	req = httptest.NewRequest(http.MethodPost, "/api/btd6/action", strings.NewReader(`{"library_id":"`+lib.ID+`","id":"`+gameID+`","op":"bad_op","amount":1}`))
	req.RemoteAddr = "127.0.0.1:18000"
	req.Header.Set("X-Omni-Local-Token", "local-secret")
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid op, got %d", w.Code)
	}
}
