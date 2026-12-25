package platform

import (
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

func TestAndroidTrashRestoreAndPurgeReceipt(t *testing.T) {
	base := t.TempDir()
	lib := filepath.Join(base, "omni_library")
	songDir := filepath.Join(lib, "media_library/audio/music/Artist")
	if err := os.MkdirAll(songDir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(lib, "omnilibrary.json"), []byte(`{"id":"test"}`), 0644); err != nil {
		t.Fatal(err)
	}
	song := filepath.Join(songDir, "test 'song.opus")
	want := []byte("audio-bytes")
	if err := os.WriteFile(song, want, 0644); err != nil {
		t.Fatal(err)
	}

	if err := trashAndroid(song); err != nil {
		t.Fatalf("trashAndroid failed: %v", err)
	}
	if _, err := os.Stat(song); !os.IsNotExist(err) {
		t.Fatalf("original song still exists after trashAndroid: %v", err)
	}

	trashDir := filepath.Join(lib, ".Trash-"+strconv.Itoa(os.Getuid()))
	receipt := TrashReceipt{
		Original:  song,
		Directory: trashDir,
		Name:      "test 'song.opus",
	}
	if err := validateTrashReceipt(receipt); err != nil {
		t.Fatalf("validateTrashReceipt failed: %v", err)
	}

	root, err := os.OpenRoot(lib)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	if err := RestoreTrashReceipt(receipt, root, "media_library/audio/music/Artist/test 'song.opus"); err != nil {
		t.Fatalf("RestoreTrashReceipt failed: %v", err)
	}
	got, err := os.ReadFile(song)
	if err != nil || string(got) != string(want) {
		t.Fatalf("restored mismatch: %v %q", err, got)
	}

	// Trash again and permanently purge.
	if err := trashAndroid(song); err != nil {
		t.Fatalf("second trashAndroid failed: %v", err)
	}
	if err := PurgeTrashReceipt(receipt); err != nil {
		t.Fatalf("PurgeTrashReceipt failed: %v", err)
	}
	if _, err := os.Stat(filepath.Join(trashDir, "files", receipt.Name)); !os.IsNotExist(err) {
		t.Fatal("trashed file still exists after purge")
	}
	if _, err := os.Stat(filepath.Join(trashDir, "info", receipt.Name+".trashinfo")); !os.IsNotExist(err) {
		t.Fatal("trashinfo still exists after purge")
	}
	// Idempotent purge when trash was already emptied.
	if err := PurgeTrashReceipt(receipt); err != nil {
		t.Fatalf("idempotent PurgeTrashReceipt failed: %v", err)
	}
}
