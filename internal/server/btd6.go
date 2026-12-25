package server

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"omnihub/internal/auth"
	"omnihub/internal/games"
)

type btd6Config struct {
	SpeedMultiplier        float64 `json:"speed_multiplier"`
	SpeedOverrideAlways    bool    `json:"speed_override_always"`
	AutoCollectPickups     bool    `json:"auto_collect_pickups"`
	AutoCollectBanks       bool    `json:"auto_collect_banks"`
	InfiniteLives          bool    `json:"infinite_lives"`
	IgnorePlacementOverlap bool    `json:"ignore_placement_overlap"`
	PlaceAnywhere          bool    `json:"place_anywhere"`
	AutoActivateAbilities  bool    `json:"auto_activate_abilities"`
	TowerXpMultiplier      float64 `json:"tower_xp_multiplier"`
	MonkeyMoneyMultiplier  float64 `json:"monkey_money_multiplier"`
	StartingBonusCash      float64 `json:"starting_bonus_cash"`
	ShowInGameOverlay      bool    `json:"show_in_game_overlay"`
	OverlayExpanded        bool    `json:"overlay_expanded"`
	OverlayX               float64 `json:"overlay_x"`
	OverlayY               float64 `json:"overlay_y"`
}

type btd6Status struct {
	Running           bool    `json:"running"`
	UpdatedAtUnix     int64   `json:"updated_at_unix"`
	PlayerReady       bool    `json:"player_ready"`
	MonkeyMoney       int     `json:"monkey_money"`
	KnowledgePoints   int     `json:"knowledge_points"`
	InGame            bool    `json:"in_game"`
	Cash              float64 `json:"cash"`
	Health            float64 `json:"health"`
	Round             int     `json:"round"`
	LastActionMessage string  `json:"last_action_message"`
}

var btd6FileMu sync.Mutex

func defaultBTD6Config() btd6Config {
	return btd6Config{
		SpeedMultiplier:       3.0,
		SpeedOverrideAlways:   true,
		AutoCollectPickups:    true,
		TowerXpMultiplier:     5.0,
		MonkeyMoneyMultiplier: 3.0,
		StartingBonusCash:     100000,
		ShowInGameOverlay:     true,
		OverlayX:              14,
		OverlayY:              104,
	}
}

func clampBTD6Config(c *btd6Config) {
	if c.SpeedMultiplier < 1 || math.IsNaN(c.SpeedMultiplier) {
		c.SpeedMultiplier = 1
	} else if c.SpeedMultiplier > 20 {
		c.SpeedMultiplier = 20
	}
	if c.TowerXpMultiplier < 1 || math.IsNaN(c.TowerXpMultiplier) {
		c.TowerXpMultiplier = 1
	} else if c.TowerXpMultiplier > 50 {
		c.TowerXpMultiplier = 50
	}
	if c.MonkeyMoneyMultiplier < 1 || math.IsNaN(c.MonkeyMoneyMultiplier) {
		c.MonkeyMoneyMultiplier = 1
	} else if c.MonkeyMoneyMultiplier > 50 {
		c.MonkeyMoneyMultiplier = 50
	}
	if c.StartingBonusCash < 0 || math.IsNaN(c.StartingBonusCash) {
		c.StartingBonusCash = 0
	} else if c.StartingBonusCash > 10000000 {
		c.StartingBonusCash = 10000000
	}
	if c.OverlayX < 0 || math.IsNaN(c.OverlayX) {
		c.OverlayX = 0
	}
	if c.OverlayY < 0 || math.IsNaN(c.OverlayY) {
		c.OverlayY = 0
	}
}

func isBTD6Dir(dir string) bool {
	return resolveBTD6AppDir(dir) != ""
}

// resolveBTD6AppDir 返回包含 BloonsTD6.exe 的目录（支持 <gameDir>/BloonsTD6 或直接在 <gameDir>）。
func resolveBTD6AppDir(gameDir string) string {
	for _, candidate := range []string{filepath.Join(gameDir, "BloonsTD6"), gameDir} {
		if info, err := os.Stat(filepath.Join(candidate, "BloonsTD6.exe")); err == nil && info.Mode().IsRegular() {
			return candidate
		}
	}
	return ""
}

func (r *Router) resolveBTD6Paths(libID, id string) (appDir, dataDir string, readOnly bool, err error) {
	category, dir, err := r.gameDir(libID, id)
	if err != nil {
		return "", "", false, err
	}
	if category != "steam" {
		return "", "", false, errors.New("not a steam BTD6 entry")
	}
	appDir = resolveBTD6AppDir(dir)
	if appDir == "" {
		return "", "", false, errors.New("BloonsTD6.exe not found")
	}
	lib := r.findLibrary(libID)
	readOnly = lib == nil || lib.ReadOnly
	return appDir, filepath.Join(appDir, "UserData", "OmniBTD6"), readOnly, nil
}

func readBTD6Config(path string) btd6Config {
	cfg := defaultBTD6Config()
	data, err := os.ReadFile(path)
	if err != nil {
		return cfg
	}
	if json.Unmarshal(data, &cfg) != nil {
		return defaultBTD6Config()
	}
	clampBTD6Config(&cfg)
	return cfg
}

func (r *Router) handleBTD6State(w http.ResponseWriter, req *http.Request) {
	if req.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !r.gameControlAllowed(w, req) || !r.checkSectionAccess(w, req, "games", auth.TargetGUI) {
		return
	}
	q := req.URL.Query()
	libID, id := q.Get("library_id"), q.Get("id")
	appDir, dataDir, readOnly, err := r.resolveBTD6Paths(libID, id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	btd6FileMu.Lock()
	cfg := readBTD6Config(filepath.Join(dataDir, "config.json"))
	var st btd6Status
	hasStatus := false
	if raw, err := os.ReadFile(filepath.Join(dataDir, "status.json")); err == nil && json.Unmarshal(raw, &st) == nil {
		hasStatus = true
	}
	btd6FileMu.Unlock()

	_, modErr := os.Stat(filepath.Join(appDir, "Mods", "OmniBTD6.dll"))
	_, melonErr := os.Stat(filepath.Join(appDir, "version.dll"))

	var active *games.RunStatus
	if r.gameRuns != nil {
		active = r.gameRuns.Active()
	}
	gameRunning := active != nil && active.Key == libID+":"+id && active.State != "exited"
	modLive := hasStatus && st.Running && (time.Now().Unix()-st.UpdatedAtUnix <= 6) && gameRunning

	resp := map[string]any{
		"mod_installed":   modErr == nil,
		"melon_installed": melonErr == nil,
		"read_only":       readOnly,
		"game_running":    gameRunning,
		"mod_live":        modLive,
		"config":          cfg,
	}
	if hasStatus {
		resp["status"] = st
	}
	writeJSON(w, http.StatusOK, resp)
}

func (r *Router) handleBTD6Config(w http.ResponseWriter, req *http.Request) {
	if req.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !r.gameControlAllowed(w, req) || !r.checkSectionAccess(w, req, "games", auth.TargetGUI) {
		return
	}
	var in struct {
		LibraryID string     `json:"library_id"`
		ID        string     `json:"id"`
		Config    btd6Config `json:"config"`
	}
	if err := json.NewDecoder(req.Body).Decode(&in); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	_, dataDir, readOnly, err := r.resolveBTD6Paths(in.LibraryID, in.ID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if readOnly {
		http.Error(w, "library is read-only", http.StatusForbidden)
		return
	}

	clampBTD6Config(&in.Config)
	encoded, err := json.MarshalIndent(in.Config, "", "  ")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	btd6FileMu.Lock()
	defer btd6FileMu.Unlock()
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	cfgPath := filepath.Join(dataDir, "config.json")
	tmpPath := cfgPath + ".tmp"
	if err := os.WriteFile(tmpPath, encoded, 0644); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if err := os.Rename(tmpPath, cfgPath); err != nil {
		_ = os.Remove(tmpPath)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "config": in.Config})
}

func (r *Router) handleBTD6Action(w http.ResponseWriter, req *http.Request) {
	if req.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !r.gameControlAllowed(w, req) || !r.checkSectionAccess(w, req, "games", auth.TargetGUI) {
		return
	}
	var in struct {
		LibraryID string  `json:"library_id"`
		ID        string  `json:"id"`
		Op        string  `json:"op"`
		Amount    float64 `json:"amount"`
	}
	if err := json.NewDecoder(req.Body).Decode(&in); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	switch in.Op {
	case "add_monkey_money", "add_cash":
		if in.Amount <= 0 || in.Amount > 10000000 || math.IsNaN(in.Amount) {
			http.Error(w, "invalid amount", http.StatusBadRequest)
			return
		}
	case "add_knowledge_points":
		if in.Amount <= 0 || in.Amount > 1000 || math.IsNaN(in.Amount) {
			http.Error(w, "invalid amount", http.StatusBadRequest)
			return
		}
	case "unlock_all", "reset_abilities":
		in.Amount = 0
	default:
		http.Error(w, "unknown action", http.StatusBadRequest)
		return
	}

	_, dataDir, readOnly, err := r.resolveBTD6Paths(in.LibraryID, in.ID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if readOnly {
		http.Error(w, "library is read-only", http.StatusForbidden)
		return
	}

	line, _ := json.Marshal(map[string]any{"op": strings.TrimSpace(in.Op), "amount": in.Amount})

	btd6FileMu.Lock()
	defer btd6FileMu.Unlock()
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	f, err := os.OpenFile(filepath.Join(dataDir, "commands.queue"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0644)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	_, writeErr := f.Write(append(line, '\n'))
	closeErr := f.Close()
	if writeErr != nil || closeErr != nil {
		http.Error(w, errors.Join(writeErr, closeErr).Error(), http.StatusInternalServerError)
		return
	}

	var active *games.RunStatus
	if r.gameRuns != nil {
		active = r.gameRuns.Active()
	}
	gameRunning := active != nil && active.Key == in.LibraryID+":"+in.ID && active.State != "exited"
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "game_running": gameRunning})
}
