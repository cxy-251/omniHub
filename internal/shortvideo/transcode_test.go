package shortvideo

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"omnihub/internal/storage"
)

func TestPlanVideosSkipsMV(t *testing.T) {
	dir := t.TempDir()
	write := func(rel string) {
		path := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(rel), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("抖音/博主/2024-01-01_片子_1234567890.mp4")
	write("MV/歌手/2024-01-01_歌_1234567890.mp4")
	store, err := Open(dir, false)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if _, err := store.Scan(context.Background(), dir); err != nil {
		t.Fatal(err)
	}
	videos, err := store.PlanVideos("", "", []string{"抖音", "快手", "TikTok", "小红书"})
	if err != nil {
		t.Fatal(err)
	}
	if len(videos) != 1 || videos[0].ID != "抖音/博主/2024-01-01_片子_1234567890.mp4" {
		t.Fatalf("videos = %+v", videos)
	}
}

func TestUnreadableVideos(t *testing.T) {
	if _, err := exec.LookPath("ffprobe"); err != nil {
		t.Skip("ffprobe missing")
	}
	dir := t.TempDir()
	bad := filepath.Join(dir, "bad.mp4")
	if err := os.WriteFile(bad, []byte("#EXTM3U\n#EXT-X-ENDLIST\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, err := UnreadableVideos(context.Background(), dir, []PlanVideo{
		{ID: "bad.mp4", Codec: "?"},
		{ID: "ok.mp4", Codec: "h264", Width: 720, Height: 1280},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].ID != "bad.mp4" {
		t.Fatalf("unreadable = %+v", got)
	}
}

func TestIndexNeedsTranscode(t *testing.T) {
	if IndexNeedsTranscode("h264", 720, 1280) {
		t.Fatal("indexed h264 within 720 should not need transcode")
	}
	if IndexNeedsTranscode("hevc", 720, 1280) {
		t.Fatal("indexed hevc within 720 should not need transcode")
	}
	if !IndexNeedsTranscode("h264", 1080, 1920) {
		t.Fatal("short side above 720 should already count as needing transcode")
	}
	if !IndexNeedsTranscode("hevc", 1080, 1920) {
		t.Fatal("hevc short side above 720 should count as needing transcode")
	}
	if IndexNeedsTranscode("av1", 1080, 1920) {
		t.Fatal("av1 should not be converted")
	}
	if IndexNeedsTranscode("", 720, 1280) || IndexNeedsTranscode("h264", 0, 0) {
		t.Fatal("unknown index fields should not decide the plan")
	}
}

func TestPlanTranscodeCountsNeedAndSkip(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg missing")
	}
	dir := t.TempDir()
	makeClip := func(name, size, rate, codec string) string {
		path := filepath.Join(dir, name)
		cmd := exec.Command("ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
			"-f", "lavfi", "-i", "testsrc=size="+size+":rate="+rate+":duration=1",
			"-f", "lavfi", "-i", "sine=frequency=440:duration=1",
			"-c:v", codec, "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("make %s: %v %s", name, err, out)
		}
		return path
	}
	skipPath := makeClip("skip.mp4", "720x1280", "30", "libx264")
	fastPath := makeClip("fast.mp4", "720x1280", "60", "libx264")
	bigPath := makeClip("big.mp4", "1080x1920", "30", "libx264")
	videos := []PlanVideo{
		{ID: "skip.mp4", Codec: "h264", Width: 720, Height: 1280},
		{ID: "fast.mp4", Codec: "h264", Width: 720, Height: 1280},
		{ID: "big.mp4", Codec: "h264", Width: 1080, Height: 1920},
	}
	for _, path := range []string{skipPath, fastPath, bigPath} {
		if _, err := os.Stat(path); err != nil {
			t.Fatal(err)
		}
	}
	plan, err := PlanTranscode(context.Background(), dir, videos, 2, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if plan.Files != 3 || plan.Need != 1 || plan.Skip != 2 || plan.Unreadable != 0 || plan.Checked != 3 {
		t.Fatalf("plan = %+v", plan)
	}
	if plan.Size != 1 || plan.FPS != 0 {
		t.Fatalf("reasons = %+v", plan)
	}
}

func TestNeedsTranscode(t *testing.T) {
	ok := MediaInfo{Codec: "h264", PixFmt: "yuv420p", Audio: "aac", Width: 720, Height: 1280, FPS: 30, Duration: 8}
	if NeedsTranscode(ok) {
		t.Fatal("already conforming video should be skipped")
	}
	big := ok
	big.Width, big.Height = 1080, 1920
	if !NeedsTranscode(big) {
		t.Fatal("short side above 720 should transcode")
	}
	fast := ok
	fast.FPS = 60
	if NeedsTranscode(fast) {
		t.Fatal("fps above 30 alone should not force transcode")
	}
	hevc := ok
	hevc.Codec = "hevc"
	if NeedsTranscode(hevc) {
		t.Fatal("hevc within 720 should be skipped")
	}
	hevc.Width, hevc.Height = 1080, 1920
	if !NeedsTranscode(hevc) {
		t.Fatal("hevc short side above 720 should transcode")
	}
	av1 := ok
	av1.Codec = "av1"
	av1.Width, av1.Height = 1080, 1920
	if NeedsTranscode(av1) {
		t.Fatal("av1 should not be converted")
	}
	land := ok
	land.Width, land.Height = 1280, 720
	if NeedsTranscode(land) {
		t.Fatal("landscape 720p h264 30fps should be skipped")
	}
}

func TestOutputSmaller(t *testing.T) {
	if !OutputSmaller(100, 99) {
		t.Fatal("smaller output should replace")
	}
	if OutputSmaller(100, 100) || OutputSmaller(100, 101) || OutputSmaller(0, 10) || OutputSmaller(10, 0) {
		t.Fatal("output that is not smaller must keep the original")
	}
}

func TestTranscodeRealSamples(t *testing.T) {
	dir := os.Getenv("OMNIHUB_TRANSCODE_SAMPLE")
	if dir == "" {
		t.Skip("no sample dir")
	}
	for _, name := range []string{"portrait.mp4", "landscape.mp4"} {
		src := filepath.Join(dir, name)
		if _, err := os.Stat(src); err != nil {
			t.Fatal(err)
		}
		ctx := context.Background()
		info, err := ProbeMedia(ctx, src)
		if err != nil {
			t.Fatal(err)
		}
		dest := filepath.Join(t.TempDir(), name)
		if !NeedsTranscode(info) {
			t.Logf("%s already conforms, skipped: %+v", name, info)
			continue
		}
		if err := TranscodeFile(ctx, src, dest, info); err != nil {
			t.Fatal(err)
		}
		got, err := ProbeMedia(ctx, dest)
		if err != nil {
			t.Fatal(err)
		}
		if err := CheckTranscode(info, got); err != nil {
			t.Fatalf("%s: %v src=%+v out=%+v", name, err, info, got)
		}
		t.Logf("%s %s %dx%d %.2ffps -> %s %dx%d %.2ffps", name, info.Codec, info.Width, info.Height, info.FPS, got.Codec, got.Width, got.Height, got.FPS)
	}
}

func TestTranscodeKeepsShortLastFrameDuration(t *testing.T) {
	src := os.Getenv("OMNIHUB_LOWFPS_SAMPLE")
	if src == "" {
		t.Skip("no low fps sample")
	}
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg missing")
	}
	ctx := context.Background()
	info, err := ProbeMedia(ctx, src)
	if err != nil {
		t.Fatal(err)
	}
	if !NeedsTranscode(info) {
		t.Fatalf("sample should need transcode: %+v", info)
	}
	dest := filepath.Join(t.TempDir(), "out.mp4")
	if err := TranscodeFile(ctx, src, dest, info); err != nil {
		t.Fatal(err)
	}
	got, err := ProbeMedia(ctx, dest)
	if err != nil {
		t.Fatal(err)
	}
	if err := CheckTranscode(info, got); err != nil {
		t.Fatalf("%v src=%+v out=%+v", err, info, got)
	}
}

func TestTranscodeKeepsOrientationAndCaps720p30(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg missing")
	}
	dir := t.TempDir()
	src := filepath.Join(dir, "src.mp4")
	cmd := exec.Command("ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "testsrc=size=1920x1080:rate=60:duration=1",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=1",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", src)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("make sample: %v %s", err, out)
	}
	ctx := context.Background()
	info, err := ProbeMedia(ctx, src)
	if err != nil {
		t.Fatal(err)
	}
	if !NeedsTranscode(info) {
		t.Fatalf("sample should need transcode: %+v", info)
	}
	dest := filepath.Join(dir, "out.mp4.transcoding")
	if err := TranscodeFile(ctx, src, dest, info); err != nil {
		t.Fatal(err)
	}
	got, err := ProbeMedia(ctx, dest)
	if err != nil {
		t.Fatal(err)
	}
	if err := CheckTranscode(info, got); err != nil {
		t.Fatal(err)
	}
	if got.Width <= got.Height {
		t.Fatalf("landscape source became %dx%d", got.Width, got.Height)
	}
	if min(got.Width, got.Height) != 720 {
		t.Fatalf("short side %d", min(got.Width, got.Height))
	}
	if got.FPS > 30.05 {
		t.Fatalf("fps %.2f", got.FPS)
	}
	if got.Codec != "h264" {
		t.Fatalf("codec %s", got.Codec)
	}
	if got.Bitrate <= 0 || got.FPS <= 0 {
		t.Fatalf("missing metrics: %+v", got)
	}
	if _, err := os.Stat(src); err != nil {
		t.Fatal("source was modified")
	}
}

func TestTranscodeKeepsHEVC(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg missing")
	}
	dir := t.TempDir()
	src := filepath.Join(dir, "src.mp4")
	cmd := exec.Command("ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=30:duration=1",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=1",
		"-c:v", "libx265", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-tag:v", "hvc1",
		"-x265-params", "pools=2:frame-threads=2:log-level=error",
		"-c:a", "aac", "-shortest", src)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("make sample: %v %s", err, out)
	}
	ctx := context.Background()
	info, err := ProbeMedia(ctx, src)
	if err != nil {
		t.Fatal(err)
	}
	if info.Codec != "hevc" || !NeedsTranscode(info) {
		t.Fatalf("sample should be hevc and need transcode: %+v", info)
	}
	dest := filepath.Join(dir, "out.mp4")
	if err := TranscodeFile(ctx, src, dest, info); err != nil {
		t.Fatal(err)
	}
	got, err := ProbeMedia(ctx, dest)
	if err != nil {
		t.Fatal(err)
	}
	if err := CheckTranscode(info, got); err != nil {
		t.Fatal(err)
	}
	if got.Codec != "hevc" {
		t.Fatalf("codec changed to %s", got.Codec)
	}
	if min(got.Width, got.Height) != 720 {
		t.Fatalf("short side %d", min(got.Width, got.Height))
	}
	if got.Bitrate <= 0 || got.FPS <= 0 {
		t.Fatalf("missing metrics: %+v", got)
	}
	if info.Bitrate > 0 && got.Bitrate > info.Bitrate {
		t.Fatalf("bitrate raised from %d to %d", info.Bitrate, got.Bitrate)
	}
}

func TestTranscodeDoesNotRaiseBitrate(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg missing")
	}
	dir := t.TempDir()
	src := filepath.Join(dir, "src.mp4")
	cmd := exec.Command("ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=30:duration=1",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=1",
		"-c:v", "libx265", "-preset", "ultrafast", "-b:v", "300k", "-pix_fmt", "yuv420p", "-tag:v", "hvc1",
		"-x265-params", "pools=2:frame-threads=2:log-level=error",
		"-c:a", "aac", "-shortest", src)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("make sample: %v %s", err, out)
	}
	ctx := context.Background()
	info, err := ProbeMedia(ctx, src)
	if err != nil {
		t.Fatal(err)
	}
	if info.Bitrate <= 0 || !NeedsTranscode(info) {
		t.Fatalf("sample should need transcode and have bitrate: %+v", info)
	}
	dest := filepath.Join(dir, "out.mp4")
	if err := TranscodeFile(ctx, src, dest, info); err != nil {
		t.Fatal(err)
	}
	got, err := ProbeMedia(ctx, dest)
	if err != nil {
		t.Fatal(err)
	}
	if err := CheckTranscode(info, got); err != nil {
		t.Fatal(err)
	}
	if got.Bitrate > info.Bitrate {
		t.Fatalf("bitrate raised from %d to %d", info.Bitrate, got.Bitrate)
	}
}

func TestReplaceTranscodedUpdatesIndexAndKeepsThumbnail(t *testing.T) {
	dir := t.TempDir()
	id := "抖音/博主/2024-01-01_片子_1234567890.mp4"
	path := filepath.Join(dir, filepath.FromSlash(id))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("old-video"), 0o644); err != nil {
		t.Fatal(err)
	}
	legacyDir := filepath.Join(filepath.Dir(path), ".thumbs")
	if err := os.MkdirAll(legacyDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, filepath.Base(path)+".webp"), []byte("old-cover"), 0o644); err != nil {
		t.Fatal(err)
	}
	store, err := Open(dir, false)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if _, err := store.Scan(context.Background(), dir); err != nil {
		t.Fatal(err)
	}
	post, ok, err := store.Post(id)
	if err != nil || !ok {
		t.Fatalf("post missing: %v", err)
	}
	if err := store.saveThumbnail(post, 480, 854, []byte("old-jpeg")); err != nil {
		t.Fatal(err)
	}
	marked, err := store.PostsByID([]string{id})
	if err != nil || len(marked) != 1 || !marked[0].HasThumbnail {
		t.Fatalf("thumbnail should be current before replace: %+v %v", marked, err)
	}

	tmp := path + transcodeTempSuffix
	if err := os.WriteFile(tmp, []byte("new-video-bytes"), 0o644); err != nil {
		t.Fatal(err)
	}
	out := MediaInfo{Codec: "hevc", Width: 720, Height: 1280, Duration: 8.5, FPS: 30, Bitrate: 1200000}
	if err := store.ReplaceTranscoded(dir, id, tmp, out); err != nil {
		t.Fatal(err)
	}
	got, ok, err := store.Post(id)
	if err != nil || !ok {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if got.Size != info.Size() || got.MTime != info.ModTime().UnixNano() || got.Codec != "hevc" || got.Width != 720 || got.Height != 1280 || got.Duration != 8.5 || got.FPS != 30 || got.Bitrate != 1200000 {
		t.Fatalf("index = %+v file size=%d mtime=%d", got, info.Size(), info.ModTime().UnixNano())
	}
	data, err := store.Thumbnail(got)
	if err != nil || string(data) != "old-jpeg" {
		t.Fatalf("thumbnail = %q, %v", data, err)
	}
	marked, err = store.PostsByID([]string{id})
	if err != nil || len(marked) != 1 || !marked[0].HasThumbnail {
		t.Fatalf("kept thumbnail not marked: %+v %v", marked, err)
	}
	pending, err := store.PendingThumbnails(8)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range pending {
		if p.ID == id {
			t.Fatal("kept thumbnail was queued for regeneration")
		}
	}
	if _, err := os.Stat(filepath.Join(legacyDir, filepath.Base(path)+".webp")); err != nil {
		t.Fatal("legacy cover was removed")
	}
	if _, err := os.Stat(path + transcodeBakSuffix); !os.IsNotExist(err) {
		t.Fatal("backup was kept")
	}
	if _, err := store.Scan(context.Background(), dir); err != nil {
		t.Fatal(err)
	}
	again, _, err := store.Post(id)
	if err != nil || again.Codec != "hevc" || again.Width != 720 || again.Height != 1280 || again.FPS != 30 || again.Bitrate != 1200000 {
		t.Fatalf("scan cleared probe fields: %+v %v", again, err)
	}
}

func TestUpgradeAddsBitrateAndProbeWritesMetrics(t *testing.T) {
	if _, err := exec.LookPath("ffprobe"); err != nil {
		t.Skip("ffprobe missing")
	}
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg missing")
	}
	dir := t.TempDir()
	index, err := storage.OpenSQLite(filepath.Join(dir, "index.db"), false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := index.Exec(`CREATE TABLE creators (id TEXT PRIMARY KEY, platform TEXT NOT NULL, name TEXT NOT NULL);
CREATE TABLE posts (
	id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
	published TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL, mtime INTEGER NOT NULL,
	image_count INTEGER NOT NULL DEFAULT 0, music TEXT NOT NULL DEFAULT '',
	on_disk INTEGER NOT NULL DEFAULT 1, imported INTEGER NOT NULL DEFAULT 0,
	codec TEXT NOT NULL DEFAULT '', width INTEGER NOT NULL DEFAULT 0, height INTEGER NOT NULL DEFAULT 0,
	duration REAL NOT NULL DEFAULT 0, fps REAL NOT NULL DEFAULT 0, pix_fmt TEXT NOT NULL DEFAULT '', audio TEXT NOT NULL DEFAULT ''
);
PRAGMA user_version = 4;`); err != nil {
		t.Fatal(err)
	}
	if err := index.Close(); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"thumbnails.db", "albums.db"} {
		db, err := storage.OpenSQLite(filepath.Join(dir, name), false)
		if err != nil {
			t.Fatal(err)
		}
		schema := thumbSchema
		if name == "albums.db" {
			schema = albumSchema
		}
		if _, err := db.Exec(schema + `PRAGMA user_version = 4;`); err != nil {
			t.Fatal(err)
		}
		if err := db.Close(); err != nil {
			t.Fatal(err)
		}
	}
	id := "抖音/博主/2024-01-01_片子_1234567890.mp4"
	path := filepath.Join(dir, filepath.FromSlash(id))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=1",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=1",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("make sample: %v %s", err, out)
	}
	store, err := Open(dir, false)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	var version int
	if err := store.index.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != SchemaVersion {
		t.Fatalf("version %d %v", version, err)
	}
	if _, err := store.Scan(context.Background(), dir); err != nil {
		t.Fatal(err)
	}
	pending, err := store.PendingProbes(8)
	if err != nil || len(pending) != 1 || pending[0].ID != id {
		t.Fatalf("pending = %+v %v", pending, err)
	}
	if err := store.ProbeVideo(context.Background(), dir, pending[0]); err != nil {
		t.Fatal(err)
	}
	got, ok, err := store.Post(id)
	if err != nil || !ok {
		t.Fatal(err)
	}
	if got.Codec != "h264" || got.Width != 720 || got.Height != 1280 || got.FPS < 23 || got.FPS > 25 || got.Bitrate <= 0 {
		t.Fatalf("metrics = %+v", got)
	}
	pending, err = store.PendingProbes(8)
	if err != nil || len(pending) != 0 {
		t.Fatalf("still pending = %+v %v", pending, err)
	}
}

func TestScanRestoresInterruptedTranscode(t *testing.T) {
	dir := t.TempDir()
	id := "抖音/博主/2024-01-01_片子_1234567890.mp4"
	path := filepath.Join(dir, filepath.FromSlash(id))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("original"), 0o644); err != nil {
		t.Fatal(err)
	}
	store, err := Open(dir, false)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if _, err := store.Scan(context.Background(), dir); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(path, path+transcodeBakSuffix); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path+transcodeTempSuffix, []byte("partial"), 0o644); err != nil {
		t.Fatal(err)
	}
	stats, err := store.Scan(context.Background(), dir)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Removed != 0 {
		t.Fatalf("interrupted replace removed the post: %+v", stats)
	}
	body, err := os.ReadFile(path)
	if err != nil || string(body) != "original" {
		t.Fatalf("original was not restored: %q %v", body, err)
	}
	if _, err := os.Stat(path + transcodeTempSuffix); !os.IsNotExist(err) {
		t.Fatal("temp file was kept")
	}
	if _, ok, err := store.Post(id); err != nil || !ok {
		t.Fatal("post disappeared from index")
	}
}

func TestTranscodeSkipRecordedAndInvalidatedOnSizeChange(t *testing.T) {
dir := t.TempDir()
id := "抖音/博主/2024-01-01_片子_1234567890.mp4"
path := filepath.Join(dir, filepath.FromSlash(id))
if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
	t.Fatal(err)
}
if err := os.WriteFile(path, []byte("large-video-content-here"), 0o644); err != nil {
	t.Fatal(err)
}
store, err := Open(dir, false)
if err != nil {
	t.Fatal(err)
}
defer store.Close()
if _, err := store.Scan(context.Background(), dir); err != nil {
	t.Fatal(err)
}
info, err := os.Stat(path)
if err != nil {
	t.Fatal(err)
}
if _, err := store.index.Exec("UPDATE posts SET codec='h264', width=1080, height=1920 WHERE id=?", id); err != nil {
	t.Fatal(err)
}
videos, err := store.PlanVideos("", "", []string{"抖音"})
if err != nil || len(videos) != 1 || videos[0].Skipped {
	t.Fatalf("initial videos = %+v, err = %v", videos, err)
}
plan, err := PlanTranscode(context.Background(), dir, videos, 1, nil, nil)
if err != nil || plan.Need != 1 || plan.Skip != 0 {
	t.Fatalf("initial plan should need transcode: %+v, %v", plan, err)
}

if err := store.MarkTranscodeSkipped(id, info.Size(), info.ModTime().UnixNano(), "not smaller"); err != nil {
	t.Fatal(err)
}
videos, err = store.PlanVideos("", "", []string{"抖音"})
if err != nil || len(videos) != 1 || !videos[0].Skipped {
	t.Fatalf("videos after skip = %+v", videos)
}
plan, err = PlanTranscode(context.Background(), dir, videos, 1, nil, nil)
if err != nil || plan.Need != 0 || plan.Skip != 1 {
	t.Fatalf("plan after skip should be skipped: %+v, %v", plan, err)
}

if err := os.WriteFile(path, []byte("new-different-content-longer"), 0o644); err != nil {
	t.Fatal(err)
}
if _, err := store.Scan(context.Background(), dir); err != nil {
	t.Fatal(err)
}
if _, err := store.index.Exec("UPDATE posts SET codec='h264', width=1080, height=1920 WHERE id=?", id); err != nil {
	t.Fatal(err)
}
videos, err = store.PlanVideos("", "", []string{"抖音"})
if err != nil || len(videos) != 1 || videos[0].Skipped {
	t.Fatalf("videos after file modified should not be skipped: %+v", videos)
}
plan, err = PlanTranscode(context.Background(), dir, videos, 1, nil, nil)
if err != nil || plan.Need != 1 || plan.Skip != 0 {
	t.Fatalf("plan after file modified should need transcode again: %+v, %v", plan, err)
}
}
