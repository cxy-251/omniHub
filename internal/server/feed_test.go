package server

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"omnihub/internal/auth"
	"omnihub/internal/gallery"
	"omnihub/internal/library"
	"omnihub/internal/userstate"
)

func TestGalleryFeedTrashRestorePurge(t *testing.T) {
	base := t.TempDir()
	libDir := filepath.Join(base, "lib")
	galDir := filepath.Join(libDir, "media_library/gallery")
	if err := os.MkdirAll(galDir, 0755); err != nil {
		t.Fatal(err)
	}
	db, err := gallery.OpenMetaDB(galDir)
	if err != nil {
		t.Fatal(err)
	}
	photoID := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	if err := db.UpsertPhoto(&gallery.Photo{
		ID: photoID, Filename: "a.jpg", SizeBytes: 123, MimeType: "image/jpeg",
		Width: 100, Height: 200, Volume: "vol01.db", ColorFamily: 1, ColorHex: "#ff0000", CreatedAt: time.Now(),
	}); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}

	mgr := library.NewManager()
	lib, err := mgr.AddLibrary(libDir, true)
	if err != nil {
		t.Fatal(err)
	}
	state, err := userstate.Open(filepath.Join(base, "state.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer state.Close()
	authDB, err := auth.OpenDB(filepath.Join(base, "auth.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer authDB.Close()

	router := &Router{
		libMgr:    mgr,
		authDB:    authDB,
		userState: state,
		metaDB:    map[string]*gallery.MetaDB{},
	}
	defer router.dropMetaDB(galDir)

	call := func(user *auth.User, action string, body any) *httptest.ResponseRecorder {
		data, _ := json.Marshal(body)
		req := httptest.NewRequest(http.MethodPost, "/api/feed/gallery/"+action, bytes.NewReader(data))
		req = req.WithContext(context.WithValue(req.Context(), auth.UserContextKey, user))
		res := httptest.NewRecorder()
		router.handleFeed(res, req)
		return res
	}

	admin := &auth.User{ID: 1, Role: auth.RoleAdmin, Level: auth.LevelAdmin}
	user := &auth.User{ID: 2, Role: auth.RoleUser, Level: 10}

	if r := call(user, "trash", map[string]string{"id": photoID}); r.Code != 403 {
		t.Fatalf("non-admin trash returned %d", r.Code)
	}
	if r := call(admin, "trash", map[string]string{"id": photoID}); r.Code != 200 {
		t.Fatalf("trash failed: %d %s", r.Code, r.Body.String())
	}
	hidden, _ := state.Hidden(context.Background(), "gallery")
	if hidden[photoID] != lib.ID {
		t.Fatalf("expected photo hidden, got %+v", hidden)
	}
	if r := call(admin, "restore", map[string]string{"id": photoID}); r.Code != 200 {
		t.Fatalf("restore failed: %d %s", r.Code, r.Body.String())
	}
	hidden, _ = state.Hidden(context.Background(), "gallery")
	if len(hidden) != 0 {
		t.Fatalf("expected hidden empty after restore, got %+v", hidden)
	}
	if r := call(admin, "trash", map[string]string{"id": photoID}); r.Code != 200 {
		t.Fatal(r.Body.String())
	}
	if r := call(user, "purge", map[string]string{"id": photoID}); r.Code != 403 {
		t.Fatalf("non-admin purge returned %d", r.Code)
	}
	if r := call(admin, "purge", map[string]string{"id": photoID}); r.Code != 200 {
		t.Fatalf("purge failed: %d %s", r.Code, r.Body.String())
	}
	ro, err := gallery.OpenMetaDBReadOnly(galDir)
	if err != nil {
		t.Fatal(err)
	}
	defer ro.Close()
	p, err := ro.GetPhoto(photoID)
	if err != nil || p == nil || p.DeletedAt == nil {
		t.Fatalf("expected photo marked deleted_at after purge, got %+v %v", p, err)
	}
}
