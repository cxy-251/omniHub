package phoneops

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"

	"omnihub/internal/storage"
)

const (
	transferEndMark = "__OMNIHUB_END__"
	smallBatchFiles = 50
	smallBatchBytes = 32 << 20
)

// CategorySpec defines a migratable media_library category and its relative location.
type CategorySpec struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	RelDir string `json:"rel_dir"`
}

var mediaCategories = []CategorySpec{
	{ID: "audio", Label: "音声", RelDir: "media_library/audio"},
	{ID: "manga", Label: "漫画", RelDir: "media_library/manga"},
	{ID: "novels", Label: "小说", RelDir: "media_library/novels"},
	{ID: "gallery", Label: "图片", RelDir: "media_library/gallery"},
	{ID: "shortvideo", Label: "短视频", RelDir: "media_library/shortvideo"},
}

// Categories returns the ordered list of supported migration categories.
func Categories() []CategorySpec {
	out := make([]CategorySpec, len(mediaCategories))
	copy(out, mediaCategories)
	return out
}

// CategoryByID looks up a supported migration category specification.
func CategoryByID(id string) (CategorySpec, bool) {
	for _, c := range mediaCategories {
		if c.ID == id {
			return c, true
		}
	}
	return CategorySpec{}, false
}

// MediaGroup represents a top-level folder group inside a media category (e.g. standard, nsfw, twice).
type MediaGroup struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Files int    `json:"files"`
	Bytes int64  `json:"bytes"`
}

// MediaEntry represents a second-level folder or direct file inside a media category.
type MediaEntry struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Group string `json:"group"`
	IsDir bool   `json:"is_dir"`
	Files int    `json:"files"`
	Bytes int64  `json:"bytes"`
}

// CatalogResult describes selectable groups and detailed items for a source library category.
type CatalogResult struct {
	Category string       `json:"category"`
	Label    string       `json:"label"`
	Groups   []MediaGroup `json:"groups"`
	Entries  []MediaEntry `json:"entries"`
}

// TransferPlan holds the verified plan and per-file resume checkpoints for a category migration.
type TransferPlan struct {
	ID            string `json:"id"`
	Device        string `json:"device"`
	Identity      string `json:"identity"`
	LibraryID     string `json:"library_id"`
	SourceName    string `json:"source_name"`
	Category      string `json:"category"`
	CategoryLabel string `json:"category_label"`
	Source        string `json:"source"`
	Target        string `json:"target"`
	Reserve       int64  `json:"reserve"`
	RemoveSource  bool   `json:"remove_source"`
	Files         []File `json:"files"`
	Total         int64  `json:"total"`
	Needed        int64  `json:"needed"`
	Free          int64  `json:"free"`
}

func isTempOrSidecar(name string) bool {
	lower := strings.ToLower(name)
	for _, suf := range []string{".part", ".crdownload", ".aria2", ".omnihub-part", ".tmp", "-wal", "-shm", "-journal"} {
		if strings.HasSuffix(lower, suf) {
			return true
		}
	}
	return name == "Thumbs.db" || name == ".DS_Store"
}

func eligibleFile(category, rel string, name string) bool {
	if isTempOrSidecar(name) {
		return false
	}
	parts := strings.Split(rel, "/")
	for i, part := range parts {
		if strings.HasPrefix(part, ".") {
			// Gallery subfolder collections store .indexed.json alongside gallery.db to avoid re-indexing.
			if category == "gallery" && len(parts) == 2 && i == 1 && part == ".indexed.json" {
				continue
			}
			return false
		}
	}
	switch category {
	case "manga":
		return strings.EqualFold(filepath.Ext(name), ".cbz")
	case "audio":
		if len(parts) < 2 {
			return false
		}
		return !strings.HasSuffix(strings.ToLower(name), ".db")
	case "novels":
		if len(parts) < 2 {
			return false
		}
		return !strings.HasSuffix(strings.ToLower(name), ".db")
	case "gallery":
		if len(parts) == 1 {
			return name == "gallery.db"
		}
		if parts[0] == "originals" {
			return len(parts) == 2 && strings.HasSuffix(strings.ToLower(name), ".db")
		}
		if len(parts) == 2 {
			return name == "gallery.db" || name == "collection.json" || name == ".indexed.json" || strings.HasSuffix(strings.ToLower(name), ".db")
		}
		return parts[1] == "originals" && len(parts) == 3 && strings.HasSuffix(strings.ToLower(name), ".db")
	case "shortvideo":
		if len(parts) < 2 {
			return false
		}
		if strings.EqualFold(name, "downloaded.txt") {
			return false
		}
		return !strings.HasSuffix(strings.ToLower(name), ".db")
	default:
		return false
	}
}

func groupForRel(category, rel string) string {
	first, _, hasSlash := strings.Cut(rel, "/")
	if category == "gallery" && (!hasSlash || first == "originals") {
		return "."
	}
	return first
}

func entryForRel(category, rel string) (id, name, group string, isDir bool) {
	group = groupForRel(category, rel)
	if category == "gallery" {
		if group == "." {
			return ".", "根目录相册", ".", true
		}
		return group, group, group, true
	}
	parts := strings.Split(rel, "/")
	if len(parts) >= 3 {
		id = parts[0] + "/" + parts[1]
		return id, parts[1] + " (" + parts[0] + ")", group, true
	}
	return rel, parts[len(parts)-1] + " (" + group + ")", group, false
}

// walkCategoryFiles walks root and returns all eligible regular files for category,
// rejecting symlinks and case-insensitive filename collisions.
func walkCategoryFiles(root, category string) ([]File, error) {
	if _, ok := CategoryByID(category); !ok {
		return nil, fmt.Errorf("不支持的资源类型：%s", category)
	}
	if err := localPath(root, ""); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []File{}, nil
		}
		return nil, err
	}
	files := []File{}
	seen := map[string]bool{}
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if p == root {
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("目录含符号链接，请先移开：%s", d.Name())
		}
		if d.IsDir() {
			if strings.HasPrefix(d.Name(), ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return fmt.Errorf("不是普通文件：%s", d.Name())
		}
		rel, _ := filepath.Rel(root, p)
		rel = filepath.ToSlash(rel)
		if !validRel(rel) {
			return errors.New("文件名含不支持的路径或控制字符")
		}
		if !eligibleFile(category, rel, d.Name()) {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		folded := strings.ToLower(rel)
		if seen[folded] {
			return fmt.Errorf("手机不区分大小写，存在同名文件：%s", rel)
		}
		seen[folded] = true
		files = append(files, File{Rel: rel, Size: info.Size(), Modified: info.ModTime().UnixNano()})
		return nil
	})
	sort.Slice(files, func(i, j int) bool { return files[i].Rel < files[j].Rel })
	return files, err
}

// CatalogCategory lists folder groups and sub-entries inside a source category directory.
func CatalogCategory(root, category string) (CatalogResult, error) {
	spec, ok := CategoryByID(category)
	if !ok {
		return CatalogResult{}, fmt.Errorf("不支持的资源类型：%s", category)
	}
	files, err := walkCategoryFiles(root, category)
	if err != nil {
		return CatalogResult{}, err
	}
	groupMap := map[string]*MediaGroup{}
	entryMap := map[string]*MediaEntry{}
	for _, f := range files {
		gid := groupForRel(category, f.Rel)
		g := groupMap[gid]
		if g == nil {
			name := gid
			if gid == "." {
				name = "根目录相册"
			}
			g = &MediaGroup{ID: gid, Name: name}
			groupMap[gid] = g
		}
		g.Files++
		g.Bytes += f.Size

		eid, ename, egroup, isDir := entryForRel(category, f.Rel)
		e := entryMap[eid]
		if e == nil {
			e = &MediaEntry{ID: eid, Name: ename, Group: egroup, IsDir: isDir}
			entryMap[eid] = e
		}
		e.Files++
		e.Bytes += f.Size
	}
	groups := make([]MediaGroup, 0, len(groupMap))
	for _, g := range groupMap {
		groups = append(groups, *g)
	}
	sort.Slice(groups, func(i, j int) bool {
		if groups[i].ID == "." {
			return true
		}
		if groups[j].ID == "." {
			return false
		}
		return groups[i].ID < groups[j].ID
	})
	entries := make([]MediaEntry, 0, len(entryMap))
	for _, e := range entryMap {
		entries = append(entries, *e)
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].ID < entries[j].ID })
	return CatalogResult{Category: spec.ID, Label: spec.Label, Groups: groups, Entries: entries}, nil
}

// SelectCategoryFiles filters category files by group IDs ("groups" mode) or item IDs ("items" mode).
func SelectCategoryFiles(root, category, mode string, all bool, selection []string) ([]File, error) {
	files, err := walkCategoryFiles(root, category)
	if err != nil {
		return nil, err
	}
	if all {
		return files, nil
	}
	wanted := map[string]bool{}
	for _, s := range selection {
		if s != "" {
			wanted[s] = true
		}
	}
	matched := map[string]bool{}
	selected := []File{}
	for _, f := range files {
		if mode == "items" {
			eid, _, _, _ := entryForRel(category, f.Rel)
			if wanted[eid] || wanted[f.Rel] {
				selected = append(selected, f)
				matched[eid] = true
				matched[f.Rel] = true
			}
			continue
		}
		gid := groupForRel(category, f.Rel)
		if wanted[gid] {
			selected = append(selected, f)
			matched[gid] = true
		}
	}
	for s := range wanted {
		if !matched[s] {
			return nil, errors.New("选中的目录或文件已变化，请刷新列表")
		}
	}
	return selected, nil
}

// PrepareGalleryWAL checkpoints any active SQLite WAL before reading gallery .db files,
// preventing stale snapshots when gallery.db-wal is excluded from transfer.
func PrepareGalleryWAL(root string, files []File) ([]File, error) {
	updated := make([]File, len(files))
	copy(updated, files)
	for i := range updated {
		f := &updated[i]
		if !strings.HasSuffix(strings.ToLower(f.Rel), ".db") {
			continue
		}
		if err := localPath(root, f.Rel); err != nil {
			return nil, err
		}
		dbPath := filepath.Join(root, filepath.FromSlash(f.Rel))
		walInfo, err := os.Lstat(dbPath + "-wal")
		if err == nil && walInfo.Size() > 0 {
			db, err := storage.OpenSQLite(dbPath, false)
			if err != nil {
				return nil, fmt.Errorf("无法整理图片数据库 WAL（%s）：%w", f.Rel, err)
			}
			_, cpErr := db.Exec("PRAGMA wal_checkpoint(TRUNCATE)")
			closeErr := db.Close()
			if cpErr != nil || closeErr != nil {
				return nil, fmt.Errorf("图片数据库 WAL 提交失败（%s）：%v", f.Rel, errors.Join(cpErr, closeErr))
			}
			if post, e := os.Lstat(dbPath + "-wal"); e == nil && post.Size() > 0 {
				return nil, fmt.Errorf("图片数据库仍有未提交 WAL，请稍后重试：%s", f.Rel)
			}
		}
		info, err := os.Stat(dbPath)
		if err != nil {
			return nil, err
		}
		f.Size = info.Size()
		f.Modified = info.ModTime().UnixNano()
	}
	return updated, nil
}

func transferDestination(p *TransferPlan, f File) (string, error) {
	spec, ok := CategoryByID(p.Category)
	if !ok {
		return "", fmt.Errorf("不支持的资源类型：%s", p.Category)
	}
	return path.Join(p.Target, spec.RelDir, f.Rel), nil
}

func transferPartial(p *TransferPlan, f File) string {
	return path.Join(p.Target, ".omnihub-transfer", p.ID, Token(f.Rel)+".part")
}

func transferStageDir(p *TransferPlan) string {
	return path.Join(p.Target, ".omnihub-transfer", p.ID, "stage")
}

func parseListing(out []byte) (map[string]int64, error) {
	lines := []string{}
	sc := bufio.NewScanner(bytes.NewReader(out))
	sc.Buffer(make([]byte, 1<<16), 1<<20)
	for sc.Scan() {
		lines = append(lines, sc.Text())
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	if len(lines) == 0 || lines[len(lines)-1] != transferEndMark {
		return nil, errors.New("手机返回文件清单不完整，请检查连接后重试")
	}
	sizes := make(map[string]int64, len(lines))
	for _, line := range lines[:len(lines)-1] {
		rel, raw, ok := strings.Cut(line, "\t")
		if !ok {
			continue
		}
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil {
			continue
		}
		sizes[strings.ToLower(rel)] = n
	}
	return sizes, nil
}

func listRemoteSizes(ctx context.Context, r Remote, dir string) (map[string]int64, error) {
	script := "if test -e " + Quote(dir) + "; then test -d " + Quote(dir) + " && test ! -L " + Quote(dir) + " || exit 40; cd " + Quote(dir) + " && find . -type f -printf '%P\\t%s\\n'; fi; echo " + transferEndMark
	out, err := r.Shell(ctx, script)
	if err != nil {
		return nil, err
	}
	return parseListing(out)
}

func checkRemoteAncestors(ctx context.Context, r Remote, target string, relDirs []string) error {
	const batchSize = 80
	for i := 0; i < len(relDirs); i += batchSize {
		var sb strings.Builder
		sb.WriteString("test -d " + Quote(target) + " && test ! -L " + Quote(target) + " || exit 40\n")
		for _, rel := range relDirs[i:min(i+batchSize, len(relDirs))] {
			p := target
			for _, part := range strings.Split(rel, "/") {
				if part == "" || part == "." {
					continue
				}
				p = path.Join(p, part)
				sb.WriteString("test ! -L " + Quote(p) + " || exit 40\n")
				sb.WriteString("if test -e " + Quote(p) + "; then test -d " + Quote(p) + " || exit 40; fi\n")
			}
		}
		if _, err := r.Shell(ctx, sb.String()); err != nil {
			return err
		}
	}
	return nil
}

// PreviewTransfer checks target directories, existing files, partials and free space in batched shell calls.
func PreviewTransfer(ctx context.Context, r Remote, p *TransferPlan) error {
	spec, ok := CategoryByID(p.Category)
	if !ok {
		return fmt.Errorf("不支持的资源类型：%s", p.Category)
	}
	catRoot := path.Join(p.Target, spec.RelDir)
	existing, err := listRemoteSizes(ctx, r, catRoot)
	if err != nil {
		return err
	}
	partDir := path.Join(p.Target, ".omnihub-transfer", p.ID)
	partials, err := listRemoteSizes(ctx, r, partDir)
	if err != nil {
		return err
	}
	dirSet := map[string]bool{}
	for _, f := range p.Files {
		if !validRel(f.Rel) {
			return errors.New("非法相对路径")
		}
		dir := path.Dir(path.Join(spec.RelDir, f.Rel))
		dirSet[dir] = true
	}
	dirs := make([]string, 0, len(dirSet))
	for d := range dirSet {
		dirs = append(dirs, d)
	}
	sort.Strings(dirs)
	if err := checkRemoteAncestors(ctx, r, p.Target, dirs); err != nil {
		return err
	}
	p.Total = 0
	p.Needed = 0
	for _, f := range p.Files {
		p.Total += f.Size
		if n, ok := existing[strings.ToLower(f.Rel)]; ok {
			if n != f.Size {
				return fmt.Errorf("手机上有同名但大小不同的文件，不覆盖：%s", f.Rel)
			}
			continue
		}
		partKey := strings.ToLower(Token(f.Rel) + ".part")
		n := partials[partKey]
		if n < 0 || n > f.Size {
			n = 0
		}
		p.Needed += f.Size - n
	}
	p.Free, err = Free(ctx, r, p.Target)
	if err != nil {
		return err
	}
	if p.Free-p.Needed < p.Reserve {
		return fmt.Errorf("空间不足：剩余 %.2f GiB，本次还需 %.2f GiB，预留 %.1f GiB", float64(p.Free)/(1<<30), float64(p.Needed)/(1<<30), float64(p.Reserve)/(1<<30))
	}
	return nil
}

// RunTransfer executes a verified USB transfer plan, using batched adb push for small files (< 8 MiB)
// and 8 MiB chunked byte-level resume for large files, with SHA-256 verification before publish and before trash.
func RunTransfer(ctx context.Context, r Remote, p *TransferPlan, checkpoint func(*TransferPlan) error, progress func(Progress), trash func(string) error) error {
	if len(p.ID) != 32 || p.Reserve < 0 || !validAbsolute(p.Target) {
		return errors.New("迁移计划无效")
	}
	spec, ok := CategoryByID(p.Category)
	if !ok {
		return fmt.Errorf("不支持的资源类型：%s", p.Category)
	}
	if err := PreviewTransfer(ctx, r, p); err != nil {
		return err
	}
	var doneBytes int64
	emit := func(phase string, f File, i int, n int64) {
		if progress != nil {
			progress(Progress{phase, f.Rel, i, len(p.Files), doneBytes + n, p.Total})
		}
	}
	pusher, hasPusher := r.(Pusher)

	i := 0
	for i < len(p.Files) {
		if err := ctx.Err(); err != nil {
			return err
		}
		item := &p.Files[i]
		// Already recycled items only verify the phone copy once.
		if item.Recycled {
			dst, err := transferDestination(p, *item)
			if err != nil {
				return err
			}
			h, err := RemoteHash(ctx, r, dst)
			if err != nil || h != item.Hash {
				return fmt.Errorf("已迁移文件的手机副本不可用：%s", item.Rel)
			}
			doneBytes += item.Size
			emit("已完成", *item, i+1, 0)
			i++
			continue
		}

		// Batch small files (< ChunkSize) sharing the same parent directory when Pusher is available.
		if hasPusher && item.Size < ChunkSize && !item.Complete {
			parent := path.Dir(item.Rel)
			end := i
			var batchBytes int64
			for end < len(p.Files) && end-i < smallBatchFiles {
				cand := p.Files[end]
				if cand.Recycled || cand.Complete || cand.Size >= ChunkSize || path.Dir(cand.Rel) != parent {
					break
				}
				if end > i && batchBytes+cand.Size > smallBatchBytes {
					break
				}
				batchBytes += cand.Size
				end++
			}
			if err := transferSmallBatch(ctx, r, pusher, p, spec, i, end, &doneBytes, emit, checkpoint, trash); err != nil {
				return err
			}
			i = end
			continue
		}

		if err := transferSingle(ctx, r, p, spec, i, &doneBytes, emit, checkpoint, trash); err != nil {
			return err
		}
		i++
	}
	_, _ = r.Shell(ctx, "rm -rf "+Quote(path.Join(p.Target, ".omnihub-transfer", p.ID)))
	return nil
}

func transferSingle(ctx context.Context, r Remote, p *TransferPlan, spec CategorySpec, idx int, doneBytes *int64, emit func(string, File, int, int64), checkpoint func(*TransferPlan) error, trash func(string) error) error {
	item := &p.Files[idx]
	f := *item
	dst, err := transferDestination(p, f)
	if err != nil {
		return err
	}
	emit("校验本机文件", f, idx, 0)
	file, err := unchanged(p.Source, f)
	if errors.Is(err, os.ErrNotExist) && f.Complete && p.RemoveSource && len(f.Hash) == 64 {
		h, e := RemoteHash(ctx, r, dst)
		if e != nil || h != f.Hash {
			return fmt.Errorf("来源已不在原位，手机副本校验失败：%s", f.Rel)
		}
		item.Recycled = true
		if e = checkpoint(p); e != nil {
			return e
		}
		*doneBytes += f.Size
		emit("已完成", f, idx+1, 0)
		return nil
	}
	if err != nil {
		return fmt.Errorf("%s：%w", f.Rel, err)
	}
	hash, err := localHash(ctx, file, f.Size)
	if err != nil {
		file.Close()
		return err
	}
	if f.Hash != "" && f.Hash != hash {
		file.Close()
		return fmt.Errorf("来源内容变化：%s", f.Rel)
	}
	item.Hash = hash

	mp := &MangaPlan{
		ID:      p.ID,
		Source:  p.Source,
		Target:  p.Target,
		Reserve: p.Reserve,
	}
	err = transferFileAt(ctx, r, mp, *item, file, dst, transferPartial(p, f), func(phase string, n int64) { emit(phase, f, idx, n) })
	if err == nil {
		st, e := file.Stat()
		if e != nil || st.Size() != f.Size || st.ModTime().UnixNano() != f.Modified {
			err = errors.New("传输期间来源文件发生变化")
		}
	}
	file.Close()
	if err != nil {
		return fmt.Errorf("%s：%w", f.Rel, err)
	}
	item.Complete = true
	if err = checkpoint(p); err != nil {
		return err
	}
	if p.RemoveSource {
		emit("回收本机已校验副本", f, idx, f.Size)
		current, err := unchanged(p.Source, *item)
		if err != nil {
			return err
		}
		h, err := localHash(ctx, current, f.Size)
		current.Close()
		if err != nil || h != hash {
			return errors.New("回收前来源变化，保留本机文件")
		}
		remoteHash, err := RemoteHash(ctx, r, dst)
		if err != nil || remoteHash != hash {
			return errors.New("回收前手机副本不可用，保留本机文件")
		}
		if trash == nil {
			return errors.New("系统回收站不可用")
		}
		if err = trash(filepath.Join(p.Source, filepath.FromSlash(f.Rel))); err != nil {
			return err
		}
		item.Recycled = true
		if err = checkpoint(p); err != nil {
			return err
		}
	}
	*doneBytes += f.Size
	emit("已完成", f, idx+1, 0)
	return nil
}

func transferSmallBatch(ctx context.Context, r Remote, pusher Pusher, p *TransferPlan, spec CategorySpec, start, end int, doneBytes *int64, emit func(string, File, int, int64), checkpoint func(*TransferPlan) error, trash func(string) error) error {
	batch := p.Files[start:end]
	first := batch[0]
	emit("校验本机批次", first, start, 0)

	localPaths := make([]string, len(batch))
	hashes := make([]string, len(batch))
	for k := range batch {
		item := &p.Files[start+k]
		file, err := unchanged(p.Source, *item)
		if err != nil {
			return fmt.Errorf("%s：%w", item.Rel, err)
		}
		h, err := localHash(ctx, file, item.Size)
		st, statErr := file.Stat()
		file.Close()
		if err != nil {
			return err
		}
		if statErr != nil || st.Size() != item.Size || st.ModTime().UnixNano() != item.Modified {
			return fmt.Errorf("来源在校验期间发生变化：%s", item.Rel)
		}
		if item.Hash != "" && item.Hash != h {
			return fmt.Errorf("来源内容变化：%s", item.Rel)
		}
		item.Hash = h
		hashes[k] = h
		localPaths[k] = filepath.Join(p.Source, filepath.FromSlash(item.Rel))
	}

	dstRelDir := path.Dir(path.Join(spec.RelDir, first.Rel))
	dstDir := path.Join(p.Target, dstRelDir)
	stageRel := strings.TrimPrefix(transferStageDir(p), p.Target+"/")
	stageDir := transferStageDir(p)

	// Check which files already exist at destination on phone.
	var checkSB strings.Builder
	checkSB.WriteString("set -e\n")
	checkSB.WriteString(SafeDirs(p.Target, dstRelDir, true))
	for k, f := range batch {
		dst := path.Join(dstDir, path.Base(f.Rel))
		checkSB.WriteString(fmt.Sprintf("if test -e %s; then test -f %s && test ! -L %s || { echo %s >&2; exit 40; }; h=$(sha256sum %s) || { echo %s >&2; exit 48; }; set -- $h; printf '%d\\t%%s\\n' \"$1\"; fi\n", Quote(dst), Quote(dst), Quote(dst), Quote("目标路径异常: "+f.Rel), Quote(dst), Quote("校验失败: "+f.Rel), k))
	}
	checkSB.WriteString("echo " + transferEndMark + "\n")
	out, err := r.Shell(ctx, checkSB.String())
	if err != nil {
		return err
	}
	existingHashes, err := parseBatchHashes(out)
	if err != nil {
		return err
	}

	toPushIdx := []int{}
	toPushPaths := []string{}
	var pushBytes int64
	for k, f := range batch {
		if h, ok := existingHashes[k]; ok {
			if h != hashes[k] {
				return fmt.Errorf("手机已有同名但内容不同的文件，未覆盖：%s", f.Rel)
			}
			continue
		}
		toPushIdx = append(toPushIdx, k)
		toPushPaths = append(toPushPaths, localPaths[k])
		pushBytes += f.Size
	}

	if len(toPushPaths) > 0 {
		free, err := Free(ctx, r, p.Target)
		if err != nil {
			return err
		}
		if free-pushBytes < p.Reserve {
			return errors.New("手机空间不足，已保留当前进度；释放空间后继续")
		}
		prepScript := "rm -rf " + Quote(stageDir) + "\n" + SafeDirs(p.Target, stageRel, true)
		if _, err := r.Shell(ctx, prepScript); err != nil {
			return err
		}
		emit("正在批量传输", first, start, 0)
		if err := pusher.Push(ctx, toPushPaths, stageDir); err != nil {
			_, _ = r.Shell(ctx, "rm -rf "+Quote(stageDir))
			return fmt.Errorf("批量传输中断：%w", err)
		}
		var pubSB strings.Builder
		pubSB.WriteString("set -e\n")
		pubSB.WriteString(SafeDirs(p.Target, dstRelDir, true))
		pubSB.WriteString(SafeDirs(p.Target, stageRel, false))
		for _, k := range toPushIdx {
			f := batch[k]
			base := path.Base(f.Rel)
			srcFile := path.Join(stageDir, base)
			dstFile := path.Join(dstDir, base)
			pubSB.WriteString("test -f " + Quote(srcFile) + " && test ! -L " + Quote(srcFile) + " || { echo " + Quote("暂存文件缺失: "+f.Rel) + " >&2; exit 43; }\n")
			pubSB.WriteString(fmt.Sprintf("test \"$(stat -c %%s %s 2>/dev/null || echo -1)\" = %d || { echo %s >&2; exit 44; }\n", Quote(srcFile), f.Size, Quote("暂存长度不符: "+f.Rel)))
			pubSB.WriteString("test ! -L " + Quote(dstFile) + " && test ! -e " + Quote(dstFile) + " || { echo " + Quote("目标已存在或为链接: "+f.Rel) + " >&2; exit 45; }\n")
			pubSB.WriteString("mv -n " + Quote(srcFile) + " " + Quote(dstFile) + " && test ! -e " + Quote(srcFile) + " || { echo " + Quote("移动发布失败: "+f.Rel) + " >&2; exit 46; }\n")
			pubSB.WriteString(fmt.Sprintf("h=$(sha256sum %s) || { echo %s >&2; exit 48; }; set -- $h; printf '%d\\t%%s\\n' \"$1\"\n", Quote(dstFile), Quote("哈希失败: "+f.Rel), k))
		}
		pubSB.WriteString("rm -rf " + Quote(stageDir) + "\n")
		pubSB.WriteString("echo " + transferEndMark + "\n")
		pubOut, err := r.Shell(ctx, pubSB.String())
		if err != nil {
			_, _ = r.Shell(ctx, "rm -rf "+Quote(stageDir))
			return fmt.Errorf("手机批量校验或发布失败：%w", err)
		}
		publishedHashes, err := parseBatchHashes(pubOut)
		if err != nil {
			return err
		}
		for _, k := range toPushIdx {
			if publishedHashes[k] != hashes[k] {
				return fmt.Errorf("发布后 SHA-256 校验失败：%s", batch[k].Rel)
			}
		}
	}

	for k := range batch {
		p.Files[start+k].Complete = true
	}
	if err := checkpoint(p); err != nil {
		return err
	}

	if p.RemoveSource {
		emit("回收本机已校验副本", first, start, pushBytes)
		var verifySB strings.Builder
		verifySB.WriteString("set -e\n")
		for k, f := range batch {
			current, err := unchanged(p.Source, p.Files[start+k])
			if err != nil {
				return err
			}
			h, err := localHash(ctx, current, f.Size)
			current.Close()
			if err != nil || h != hashes[k] {
				return fmt.Errorf("回收前来源变化，保留本机文件：%s", f.Rel)
			}
			dstFile := path.Join(dstDir, path.Base(f.Rel))
			verifySB.WriteString("test -f " + Quote(dstFile) + " && test ! -L " + Quote(dstFile) + " || { echo " + Quote("回收前校验缺失: "+f.Rel) + " >&2; exit 47; }\n")
			verifySB.WriteString(fmt.Sprintf("h=$(sha256sum %s) || { echo %s >&2; exit 48; }; set -- $h; printf '%d\\t%%s\\n' \"$1\"\n", Quote(dstFile), Quote("回收前哈希失败: "+f.Rel), k))
		}
		verifySB.WriteString("echo " + transferEndMark + "\n")
		vOut, err := r.Shell(ctx, verifySB.String())
		if err != nil {
			return fmt.Errorf("回收前手机副本校验失败，保留本机文件：%w", err)
		}
		vHashes, err := parseBatchHashes(vOut)
		if err != nil {
			return err
		}
		for k, f := range batch {
			if vHashes[k] != hashes[k] {
				return fmt.Errorf("回收前手机副本哈希不匹配，保留本机文件：%s", f.Rel)
			}
		}
		if trash == nil {
			return errors.New("系统回收站不可用")
		}
		for k := range batch {
			if err := trash(localPaths[k]); err != nil {
				return err
			}
			p.Files[start+k].Recycled = true
			if err := checkpoint(p); err != nil {
				return err
			}
		}
	}

	for _, f := range batch {
		*doneBytes += f.Size
	}
	emit("已完成", batch[len(batch)-1], end, 0)
	return nil
}

func parseBatchHashes(out []byte) (map[int]string, error) {
	lines := []string{}
	sc := bufio.NewScanner(bytes.NewReader(out))
	sc.Buffer(make([]byte, 1<<16), 1<<20)
	for sc.Scan() {
		lines = append(lines, sc.Text())
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	if len(lines) == 0 || lines[len(lines)-1] != transferEndMark {
		return nil, errors.New("手机批量校验返回不完整")
	}
	res := map[int]string{}
	for _, line := range lines[:len(lines)-1] {
		idxStr, sum, ok := strings.Cut(line, "\t")
		if !ok {
			continue
		}
		idx, err := strconv.Atoi(strings.TrimSpace(idxStr))
		sum = strings.TrimSpace(sum)
		if err != nil || len(sum) != 64 {
			return nil, errors.New("手机未返回有效 SHA-256")
		}
		res[idx] = sum
	}
	return res, nil
}

// transferFileAt streams a single file to tmp with 8 MiB chunk resume, verifies SHA-256,
// atomically moves to dst without overwriting, and verifies dst SHA-256.
func transferFileAt(ctx context.Context, r Remote, p *MangaPlan, f File, file *os.File, dst, tmp string, emit func(string, int64)) error {
	dirScript := SafeDirs(p.Target, path.Dir(strings.TrimPrefix(dst, p.Target+"/")), true) + SafeDirs(p.Target, path.Dir(strings.TrimPrefix(tmp, p.Target+"/")), true)
	if _, err := r.Shell(ctx, dirScript); err != nil {
		return err
	}
	size, err := RemoteSize(ctx, r, dst)
	if err != nil {
		return err
	}
	if size >= 0 {
		h, err := RemoteHash(ctx, r, dst)
		if err != nil {
			return err
		}
		if size != f.Size || h != f.Hash {
			return errors.New("手机已有同名但内容不同的文件，未覆盖")
		}
		emit("手机已存在，校验通过", f.Size)
		return nil
	}
	offset, err := RemoteSize(ctx, r, tmp)
	if err != nil {
		return err
	}
	if offset < 0 {
		offset = 0
	}
	if offset > 0 {
		emit("校验断点", offset)
		remote, err := RemoteHash(ctx, r, tmp)
		if err != nil {
			return err
		}
		local, err := localHash(ctx, file, min(offset, f.Size))
		if err != nil {
			return err
		}
		if offset > f.Size || remote != local {
			return errors.New("未完成文件的断点校验失败，请重新建立迁移计划")
		}
	}
	for offset < f.Size {
		if err := ctx.Err(); err != nil {
			return err
		}
		n := min(ChunkSize, f.Size-offset)
		free, err := Free(ctx, r, p.Target)
		if err != nil {
			return err
		}
		if free-n < p.Reserve {
			return errors.New("手机空间不足，已保留断点；释放空间后继续")
		}
		script := dirScript + "test ! -L " + Quote(tmp) + " || exit 40\n" + fmt.Sprintf("test \"$(stat -c %%s %s 2>/dev/null || echo 0)\" = %d || exit 42\ncat >> %s", Quote(tmp), offset, Quote(tmp))
		emit("正在传输", offset)
		if err = r.Append(ctx, script, io.NewSectionReader(file, offset, n)); err != nil {
			return fmt.Errorf("连接中断或写入失败；断点已保留，可重新连接后继续：%w", err)
		}
		offset += n
		actual, err := RemoteSize(ctx, r, tmp)
		if err != nil {
			return err
		}
		if actual != offset {
			return errors.New("手机写入长度不一致；断点已保留")
		}
		emit("正在传输", offset)
	}
	if f.Size == 0 {
		if _, err = r.Shell(ctx, dirScript+"test ! -L "+Quote(tmp)+" && touch "+Quote(tmp)); err != nil {
			return err
		}
	}
	emit("核对手机完整文件", f.Size)
	hash, err := RemoteHash(ctx, r, tmp)
	if err != nil {
		return err
	}
	if hash != f.Hash {
		return errors.New("手机完整文件校验失败，未发布")
	}
	_, err = r.Shell(ctx, dirScript+"test ! -L "+Quote(dst)+" && test ! -e "+Quote(dst)+" && mv -n "+Quote(tmp)+" "+Quote(dst)+" && test ! -e "+Quote(tmp))
	if err != nil {
		return fmt.Errorf("目标出现同名文件或发布失败，未覆盖：%w", err)
	}
	hash, err = RemoteHash(ctx, r, dst)
	if err != nil {
		return err
	}
	if hash != f.Hash {
		return errors.New("发布后校验失败")
	}
	return nil
}
