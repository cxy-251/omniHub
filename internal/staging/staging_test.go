package staging

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"testing"

	_ "modernc.org/sqlite"
)

// 插件的已下载名单并进库里时和已有的合并，不能覆盖掉库里多出的记录。
func TestImportMergesRecords(t *testing.T) {
	root := t.TempDir()
	put := func(rel, data string) {
		p := filepath.Join(root, filepath.FromSlash(rel))
		os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	put("media_library/shortvideo/抖音/a/"+RecordFile, "douyin 1\ndouyin 2\n")
	put(Dir+"/b1/media_library/shortvideo/抖音/a/"+RecordFile, "douyin 2\ndouyin 3\n")
	put(Dir+"/b1/media_library/shortvideo/抖音/n/"+RecordFile, "douyin 7\n")
	if _, err := Import(context.Background(), root, "b1", nil, nil); err != nil {
		t.Fatal(err)
	}
	for rel, want := range map[string]string{"a": "douyin 1\ndouyin 2\ndouyin 3\n", "n": "douyin 7\n"} {
		b, _ := os.ReadFile(filepath.Join(root, "media_library/shortvideo/抖音", rel, RecordFile))
		if string(b) != want {
			t.Fatalf("%s = %q, want %q", rel, b, want)
		}
	}
	if _, err := os.Stat(filepath.Join(root, "staging/b1")); err == nil {
		t.Fatal("batch left behind")
	}
}

// 旧位置（库根目录的 staging/）里 omniHub 建的批次搬到 media_library/staging/，别的东西不动。
func TestMigrateLegacyStaging(t *testing.T) {
	root := t.TempDir()
	for _, f := range []string{"staging/b1/" + manifest, "staging/b1/gallery/a.jpg", "staging/other/x.log", "staging/pack.log"} {
		p := filepath.Join(root, filepath.FromSlash(f))
		os.MkdirAll(filepath.Dir(p), 0o755)
		os.WriteFile(p, []byte("x"), 0o644)
	}
	batches, err := List(root)
	if err != nil || len(batches) != 1 || batches[0].Name != "b1" {
		t.Fatalf("batches = %+v, %v", batches, err)
	}
	for f, want := range map[string]bool{Dir + "/b1/gallery/a.jpg": true, "staging/b1": false, "staging/other/x.log": true, "staging/pack.log": true} {
		if _, err := os.Stat(filepath.Join(root, filepath.FromSlash(f))); (err == nil) != want {
			t.Errorf("%s exists = %v, want %v", f, err == nil, want)
		}
	}
}

func TestXArchivePruneOnDeleteAndImportPrecision(t *testing.T) {
	root := t.TempDir()
	adb := filepath.Join(root, ".omni_data", "download-archive-x.txt.gallery-dl.sqlite3")
	if err := os.MkdirAll(filepath.Dir(adb), 0o755); err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", adb)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TABLE archive (entry TEXT PRIMARY KEY);
		INSERT INTO archive (entry) VALUES
		('twitter2040440004447506684_0_1'),
		('twitter2040440004447506684_0_2'),
		('twitter2040444802232160593_0_1'),
		('twitter2040444802232160599_0_1');`); err != nil {
		t.Fatal(err)
	}
	db.Close()

	// Seed gallery/X/gallery.db with one imported active photo (2040444802232160599)
	xgdb := filepath.Join(root, "media_library", "gallery", "X", "gallery.db")
	if err := os.MkdirAll(filepath.Dir(xgdb), 0o755); err != nil {
		t.Fatal(err)
	}
	gdb, err := sql.Open("sqlite", xgdb)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := gdb.Exec(`CREATE TABLE photos (id TEXT PRIMARY KEY, filename TEXT NOT NULL, deleted_at TEXT);
		INSERT INTO photos (id, filename, deleted_at) VALUES ('p1', 'alice/2026-04-04_ok_2040444802232160599_01.jpg', NULL);`); err != nil {
		t.Fatal(err)
	}
	gdb.Close()

	// Create staging batch b1 with two images from tweet 2040440004447506684 and one from 2040444802232160593
	bdir := filepath.Join(root, Dir, "b1")
	imgDir := filepath.Join(bdir, "gallery", "X", "alice")
	if err := os.MkdirAll(imgDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, fn := range []string{
		"2026-04-04_a_2040440004447506684_01.jpg",
		"2026-04-04_a_2040440004447506684_02.jpg",
		"2026-04-04_b_2040444802232160593_01.jpg",
	} {
		if err := os.WriteFile(filepath.Join(imgDir, fn), []byte("img"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	metaJSON := `[
		{"tweet_id":2040440004447506684,"conversation_id":2040440004447506684,"omnihub_gallery":"X","omnihub_files":["alice/2026-04-04_a_2040440004447506684_01.jpg","alice/2026-04-04_a_2040440004447506684_02.jpg"],"omnihub_archive_entries":["twitter2040440004447506684_0_1","twitter2040440004447506684_0_2"]},
		{"tweet_id":2040444802232160593,"conversation_id":2040444802232160593,"omnihub_gallery":"X","omnihub_files":["alice/2026-04-04_b_2040444802232160593_01.jpg"],"omnihub_archive_entries":["twitter2040444802232160593_0_1"]}
	]`
	if err := os.WriteFile(filepath.Join(bdir, "download-meta-test.json"), []byte(metaJSON), 0o644); err != nil {
		t.Fatal(err)
	}

	// 1. Delete single image _01.jpg from b1
	delRel := []string{"gallery/X/alice/2026-04-04_a_2040440004447506684_01.jpg"}
	plan, err := PrepareXArchivePrune(root, "b1", delRel)
	if err != nil {
		t.Fatal(err)
	}
	_ = os.Remove(filepath.Join(bdir, filepath.FromSlash(delRel[0])))
	if err := plan.Apply(); err != nil {
		t.Fatal(err)
	}

	hasEntry := func(e string) bool {
		db, _ := sql.Open("sqlite", adb+"?mode=ro")
		defer db.Close()
		var cnt int
		_ = db.QueryRow("SELECT COUNT(*) FROM archive WHERE entry = ?", e).Scan(&cnt)
		return cnt > 0
	}
	if hasEntry("twitter2040440004447506684_0_1") {
		t.Fatal("deleted image entry still present in archive")
	}
	if !hasEntry("twitter2040440004447506684_0_2") {
		t.Fatal("kept sibling image entry was wrongly removed")
	}

	// 2. Verify appendMeta preserves 19-digit tweet_id precision on remaining metadata
	if _, err := appendMeta(root, "b1", filepath.Join(bdir, "download-meta-test.json")); err != nil {
		t.Fatal(err)
	}
	ml, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(MetaLog)))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(ml), "2040440004447506684") {
		t.Fatalf("64-bit tweet_id lost precision in MetaLog: %s", string(ml))
	}

	// 3. Delete whole batch b1 -> remaining entries in b1 are removed, imported 2040444802232160599 stays
	planAll, err := PrepareXArchivePrune(root, "b1", nil)
	if err != nil {
		t.Fatal(err)
	}
	_ = os.RemoveAll(bdir)
	if err := planAll.Apply(); err != nil {
		t.Fatal(err)
	}
	if hasEntry("twitter2040440004447506684_0_2") || hasEntry("twitter2040444802232160593_0_1") {
		t.Fatal("whole-batch delete left staging entries in archive")
	}
	if !hasEntry("twitter2040444802232160599_0_1") {
		t.Fatal("imported gallery entry was wrongly removed")
	}
}
