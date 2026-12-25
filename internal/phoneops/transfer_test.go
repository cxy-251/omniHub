package phoneops

import (
	"bytes"
	"context"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"omnihub/internal/storage"
)

type pushLocalRemote struct {
	localRemote
	pushed [][]string
}

func (r *pushLocalRemote) Push(ctx context.Context, files []string, remoteDir string) error {
	cp := make([]string, len(files))
	copy(cp, files)
	r.pushed = append(r.pushed, cp)
	if err := os.MkdirAll(remoteDir, 0700); err != nil {
		return err
	}
	for _, src := range files {
		data, err := os.ReadFile(src)
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(remoteDir, filepath.Base(src)), data, 0600); err != nil {
			return err
		}
	}
	return nil
}

func mustWriteFile(t *testing.T, path string, data []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
}

func TestCatalogAndSelectionAllCategories(t *testing.T) {
	root := t.TempDir()

	// audio: skips root json & .db, keeps standard/nsfw/music
	audioRoot := filepath.Join(root, "media_library/audio")
	mustWriteFile(t, filepath.Join(audioRoot, "standard_catalog.json"), []byte("{}"))
	mustWriteFile(t, filepath.Join(audioRoot, "standard/BookA/01.mp3"), []byte("a1"))
	mustWriteFile(t, filepath.Join(audioRoot, "nsfw/track1.mp3"), []byte("n1"))
	mustWriteFile(t, filepath.Join(audioRoot, "music/Artist/Album/s.opus"), []byte("m1"))
	cat, err := CatalogCategory(audioRoot, "audio")
	if err != nil {
		t.Fatal(err)
	}
	if len(cat.Groups) != 3 {
		t.Fatalf("audio groups = %d, want 3", len(cat.Groups))
	}
	sel, err := SelectCategoryFiles(audioRoot, "audio", "groups", false, []string{"standard"})
	if err != nil || len(sel) != 1 || sel[0].Rel != "standard/BookA/01.mp3" {
		t.Fatalf("audio select failed: %+v %v", sel, err)
	}

	// manga: includes standard & nsfw cbz, skips manga.db & .temp
	mangaRoot := filepath.Join(root, "media_library/manga")
	mustWriteFile(t, filepath.Join(mangaRoot, "manga.db"), []byte("db"))
	mustWriteFile(t, filepath.Join(mangaRoot, ".temp/tmp.cbz"), []byte("tmp"))
	mustWriteFile(t, filepath.Join(mangaRoot, "standard/S1.cbz"), []byte("s1"))
	mustWriteFile(t, filepath.Join(mangaRoot, "nsfw/N1.cbz"), []byte("n1"))
	sel, err = SelectCategoryFiles(mangaRoot, "manga", "groups", false, []string{"nsfw"})
	if err != nil || len(sel) != 1 || sel[0].Rel != "nsfw/N1.cbz" {
		t.Fatalf("manga select failed: %+v %v", sel, err)
	}

	// novels: skips .cache & .classics_cache & .download_queue.json
	novelsRoot := filepath.Join(root, "media_library/novels")
	mustWriteFile(t, filepath.Join(novelsRoot, ".download_queue.json"), []byte("[]"))
	mustWriteFile(t, filepath.Join(novelsRoot, "standard/.classics_cache/x.json"), []byte("{}"))
	mustWriteFile(t, filepath.Join(novelsRoot, "standard/古腾堡/book.epub"), []byte("epub1"))
	mustWriteFile(t, filepath.Join(novelsRoot, "nsfw/分类/story.epub"), []byte("epub2"))
	sel, err = SelectCategoryFiles(novelsRoot, "novels", "groups", true, nil)
	if err != nil || len(sel) != 2 {
		t.Fatalf("novels select failed: %+v %v", sel, err)
	}

	// gallery: root "." + subcollection "X", skips -wal/-shm, keeps .indexed.json
	galRoot := filepath.Join(root, "media_library/gallery")
	mustWriteFile(t, filepath.Join(galRoot, "gallery.db"), []byte("rootdb"))
	mustWriteFile(t, filepath.Join(galRoot, "gallery.db-wal"), []byte("wal"))
	mustWriteFile(t, filepath.Join(galRoot, "originals/originals_vol01.db"), []byte("v1"))
	mustWriteFile(t, filepath.Join(galRoot, "X/collection.json"), []byte(`{"name":"X","nsfw":true}`))
	mustWriteFile(t, filepath.Join(galRoot, "X/gallery.db"), []byte("xdb"))
	mustWriteFile(t, filepath.Join(galRoot, "X/.indexed.json"), []byte(`[]`))
	mustWriteFile(t, filepath.Join(galRoot, "X/originals/originals_vol01.db"), []byte("xv1"))
	sel, err = SelectCategoryFiles(galRoot, "gallery", "groups", false, []string{"X"})
	if err != nil || len(sel) != 4 {
		t.Fatalf("gallery X select failed: %+v %v", sel, err)
	}
	selRoot, err := SelectCategoryFiles(galRoot, "gallery", "groups", false, []string{"."})
	if err != nil || len(selRoot) != 2 {
		t.Fatalf("gallery root select failed: %+v %v", selRoot, err)
	}

	// shortvideo: skips index.db, downloaded.txt, .thumbs; keeps videos and collection.json
	svRoot := filepath.Join(root, "media_library/shortvideo")
	mustWriteFile(t, filepath.Join(svRoot, "index.db"), []byte("idx"))
	mustWriteFile(t, filepath.Join(svRoot, "抖音/作者A/downloaded.txt"), []byte("123\n"))
	mustWriteFile(t, filepath.Join(svRoot, "抖音/作者A/.thumbs/1.webp"), []byte("thumb"))
	mustWriteFile(t, filepath.Join(svRoot, "抖音/作者A/v1.mp4"), []byte("mp4"))
	mustWriteFile(t, filepath.Join(svRoot, "X/collection.json"), []byte(`{"nsfw":true}`))
	sel, err = SelectCategoryFiles(svRoot, "shortvideo", "groups", false, []string{"抖音"})
	if err != nil || len(sel) != 1 || sel[0].Rel != "抖音/作者A/v1.mp4" {
		t.Fatalf("shortvideo select failed: %+v %v", sel, err)
	}
}

func TestPrepareGalleryWAL(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "X", "gallery.db")
	if err := os.MkdirAll(filepath.Dir(dbPath), 0700); err != nil {
		t.Fatal(err)
	}
	db, err := storage.OpenSQLite(dbPath, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec("CREATE TABLE t (x INT); INSERT INTO t VALUES (1);"); err != nil {
		t.Fatal(err)
	}
	walInfo, err := os.Stat(dbPath + "-wal")
	if err != nil || walInfo.Size() == 0 {
		_ = db.Close()
		t.Fatalf("expected non-empty WAL before checkpoint: %v", err)
	}
	_ = db.Close()

	// Re-open without closing to simulate active WAL left on disk.
	db2, err := storage.OpenSQLite(dbPath, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db2.Exec("INSERT INTO t VALUES (2)"); err != nil {
		t.Fatal(err)
	}
	files, err := SelectCategoryFiles(dir, "gallery", "groups", false, []string{"X"})
	if err != nil {
		_ = db2.Close()
		t.Fatal(err)
	}
	_ = db2.Close()

	// Create a real non-empty WAL again and leave connection closed? No, test checkpoint directly with open handle:
	db3, err := storage.OpenSQLite(dbPath, false)
	if err != nil {
		t.Fatal(err)
	}
	defer db3.Close()
	if _, err := db3.Exec("INSERT INTO t VALUES (3)"); err != nil {
		t.Fatal(err)
	}
	updated, err := PrepareGalleryWAL(dir, files)
	if err != nil {
		t.Fatalf("PrepareGalleryWAL failed: %v", err)
	}
	if len(updated) != 1 || updated[0].Size == 0 {
		t.Fatalf("unexpected updated files: %+v", updated)
	}
	if st, err := os.Stat(dbPath + "-wal"); err == nil && st.Size() != 0 {
		t.Fatalf("WAL still non-empty: %d", st.Size())
	}
}

func TestRunTransferMixedBatchAndResumeAndTrash(t *testing.T) {
	root := t.TempDir()
	src := filepath.Join(root, "src/media_library/audio")
	dst := filepath.Join(root, "phone")
	if err := os.MkdirAll(dst, 0700); err != nil {
		t.Fatal(err)
	}
	trashDir := filepath.Join(root, "trash")
	if err := os.MkdirAll(trashDir, 0700); err != nil {
		t.Fatal(err)
	}

	small1 := bytes.Repeat([]byte("track1-data-"), 200)
	small2 := bytes.Repeat([]byte("track2 '中文'-"), 200)
	large := bytes.Repeat([]byte("LARGE-AUDIO-0123456789abcdef"), 350000) // ~9.8 MB >= ChunkSize (8 MiB)

	mustWriteFile(t, filepath.Join(src, "standard/Book1/01.mp3"), small1)
	mustWriteFile(t, filepath.Join(src, "standard/Book1/02 '中文.mp3"), small2)
	mustWriteFile(t, filepath.Join(src, "standard/Book1/03_full.opus"), large)

	files, err := SelectCategoryFiles(src, "audio", "groups", false, []string{"standard"})
	if err != nil {
		t.Fatal(err)
	}
	plan := &TransferPlan{
		ID:            strings.Repeat("b", 32),
		Category:      "audio",
		CategoryLabel: "音声",
		Source:        src,
		Target:        dst,
		RemoveSource:  false,
		Files:         files,
	}
	r := &pushLocalRemote{}
	r.cut = true // Simulate USB drop mid-large-file after small batch finishes.
	save := func(*TransferPlan) error { return nil }

	if err := RunTransfer(context.Background(), r, plan, save, nil, nil); err == nil {
		t.Fatal("expected simulated disconnect on large file")
	}
	if len(r.pushed) != 1 || len(r.pushed[0]) != 2 {
		t.Fatalf("expected 1 small batch push of 2 files, got %+v", r.pushed)
	}
	if !plan.Files[0].Complete || !plan.Files[1].Complete || plan.Files[2].Complete {
		t.Fatalf("unexpected completion state after disconnect: %+v", plan.Files)
	}

	// Resume: small files already Complete are verified without re-pushing, large file resumes from partial.
	if err := RunTransfer(context.Background(), r, plan, save, nil, nil); err != nil {
		t.Fatalf("resume failed: %v", err)
	}
	if len(r.pushed) != 1 {
		t.Fatalf("small files should not be re-pushed on resume, got %d pushes", len(r.pushed))
	}
	if got, _ := os.ReadFile(filepath.Join(dst, "media_library/audio/standard/Book1/03_full.opus")); !bytes.Equal(got, large) {
		t.Fatal("large resumed file bytes mismatch")
	}

	// Re-run with RemoveSource=true: verifies remote hashes and trashes all 3 source files.
	plan.RemoveSource = true
	trashed := 0
	trashFn := func(p string) error {
		trashed++
		return os.Rename(p, filepath.Join(trashDir, filepath.Base(p)))
	}
	if err := RunTransfer(context.Background(), r, plan, save, nil, trashFn); err != nil {
		t.Fatalf("trash pass failed: %v", err)
	}
	if trashed != 3 {
		t.Fatalf("trashed = %d, want 3", trashed)
	}
	for _, f := range plan.Files {
		if !f.Recycled {
			t.Fatalf("file not marked recycled: %+v", f)
		}
	}
}

func TestRunTransferConflictAndSpaceGuards(t *testing.T) {
	root := t.TempDir()
	src := filepath.Join(root, "src/media_library/novels")
	dst := filepath.Join(root, "phone")
	mustWriteFile(t, filepath.Join(src, "standard/Classics/a.epub"), []byte("new-content"))
	mustWriteFile(t, filepath.Join(dst, "media_library/novels/standard/Classics/A.EPUB"), []byte("diff"))

	files, err := SelectCategoryFiles(src, "novels", "groups", false, []string{"standard"})
	if err != nil {
		t.Fatal(err)
	}
	plan := &TransferPlan{
		ID:       strings.Repeat("c", 32),
		Category: "novels",
		Source:   src,
		Target:   dst,
		Files:    files,
	}
	r := &pushLocalRemote{}
	if err := PreviewTransfer(context.Background(), r, plan); err == nil || !strings.Contains(err.Error(), "不覆盖") {
		t.Fatalf("expected case-insensitive conflict error, got %v", err)
	}
	// Space guard check
	os.Remove(filepath.Join(dst, "media_library/novels/standard/Classics/A.EPUB"))
	r.free = true
	plan.Reserve = 1
	if err := PreviewTransfer(context.Background(), r, plan); err == nil || !strings.Contains(err.Error(), "空间不足") {
		t.Fatalf("expected space error, got %v", err)
	}
}

func TestADBShellStreamsLargeScriptsViaStdin(t *testing.T) {
	binDir := t.TempDir()
	adb := filepath.Join(binDir, "adb")
	// Mock adb: fail like Android adbd when inline shell script exceeds 65KB; execute stdin when `sh -s` is used.
	script := `#!/bin/sh
if [ "$1" = "-s" ]; then shift 2; fi
if [ "$1" = "shell" ] && [ "$2" = "-T" ]; then
  if [ "$3" = "sh" ] && [ "$4" = "-s" ]; then
    exec sh -s
  fi
  if [ "${#3}" -gt 65000 ]; then
    echo "error: closed" >&2
    exit 1
  fi
  exec sh -c "$3"
fi
exit 1
`
	if err := os.WriteFile(adb, []byte(script), 0700); err != nil {
		t.Fatal(err)
	}
	a := ADB{Path: adb, Serial: "dev1"}
	large := strings.Repeat("echo ok\n", 12000) // ~96 KB > 65 KB
	out, err := a.Shell(context.Background(), large)
	if err != nil {
		t.Fatalf("large ADB.Shell failed: %v", err)
	}
	if strings.Count(string(out), "ok") != 12000 {
		t.Fatalf("unexpected output line count: %d", strings.Count(string(out), "ok"))
	}
}

var _ io.Reader = (*bytes.Reader)(nil)
var _ = exec.ErrNotFound
