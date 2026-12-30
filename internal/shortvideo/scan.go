package shortvideo

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"regexp"
	"sort"
	"strings"

	"omnihub/internal/ordering"
)

// 单个目录的条目上限，防止异常目录把扫描拖进无界内存。
const maxDirEntries = 50000

var imageExtensions = map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".webp": true}

// 下载插件的命名：2024-12-05_标题_7444881751299657018；YouTube 下载：2022-04-05_标题_Y8JFxS1HlDo（11 位视频 ID）；
// B 站下载：2019-12-31_标题_BV1GJ411x7h7
var namePattern = regexp.MustCompile(`^(\d{4}-\d{2}-\d{2})_(.*?)(?:_([0-9a-f]{16,}|\d{10,}|BV[0-9A-Za-z]{10}|[A-Za-z0-9_-]{11}))?$`)

// ScanStats 汇总一次扫描的变化。
type ScanStats struct {
	Videos  int `json:"videos"`
	Albums  int `json:"albums"`
	Added   int `json:"added"`
	Updated int `json:"updated"`
	Removed int `json:"removed"`
}

type scannedPost = Post

// Scan 增量同步 dir 下的目录树到 index.db：只写入新增、变化与消失的作品。
// 已入库且原目录已清理的图集保留记录（图片从 albums.db 读取）。
func (s *Store) Scan(ctx context.Context, dir string) (ScanStats, error) {
	var stats ScanStats
	if s.readOnly {
		return stats, errors.New("read-only library cannot be indexed")
	}
	// 先恢复上次转换中断留下的原片，再扫描；否则原片暂时不在时会被当成作品消失。
	if err := RecoverLibrary(dir); err != nil {
		return stats, err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return stats, err
	}
	defer root.Close()

	known, err := s.postSignatures()
	if err != nil {
		return stats, err
	}
	seen := make(map[string]bool, len(known))
	creators := make(map[string]Creator)

	platforms, err := readDir(root, ".")
	if err != nil {
		return stats, err
	}
	for _, platform := range platforms {
		if !platform.IsDir() || hidden(platform.Name()) {
			continue
		}
		creatorDirs, err := readDir(root, platform.Name())
		if err != nil {
			return stats, err
		}
		for _, creatorDir := range creatorDirs {
			if err := ctx.Err(); err != nil {
				return stats, err
			}
			if !creatorDir.IsDir() || hidden(creatorDir.Name()) {
				continue
			}
			creatorID := platform.Name() + "/" + creatorDir.Name()
			if err := s.scanOne(root, creatorID, platform.Name(), creatorDir.Name(), known, seen, creators, &stats); err != nil {
				return stats, err
			}
			// 频道下按团（或系列）分的子文件夹：放的是视频、不是图集，当成「频道 / 团名」一个分类
			subs, err := videoFolders(root, creatorID)
			if err != nil {
				return stats, err
			}
			for _, sub := range subs {
				if err := s.scanOne(root, creatorID+"/"+sub, platform.Name(), creatorDir.Name()+" / "+sub, known, seen, creators, &stats); err != nil {
					return stats, err
				}
			}
		}
	}

	// 消失的作品：视频与未入库图集删除记录；已入库图集标记为不在磁盘。
	var gone []string
	for id, old := range known {
		if seen[id] {
			continue
		}
		if old.Kind == KindAlbum && old.Imported {
			if old.OnDisk {
				if _, err := s.index.Exec("UPDATE posts SET on_disk=0 WHERE id=?", id); err != nil {
					return stats, err
				}
			}
			creators[old.CreatorID] = Creator{ID: old.CreatorID, Platform: platformOf(old.CreatorID), Name: path.Base(old.CreatorID)}
			continue
		}
		gone = append(gone, id)
	}
	if err := s.removePosts(gone); err != nil {
		return stats, err
	}
	stats.Removed = len(gone)
	return stats, s.replaceCreators(creators)
}

// scanOne 扫一个博主（或「频道 / 团名」子分类）目录，写入新增与变化的作品。
func (s *Store) scanOne(root *os.Root, creatorID, platformName, name string, known map[string]Post, seen map[string]bool, creators map[string]Creator, stats *ScanStats) error {
	posts, err := scanCreator(root, creatorID)
	if err != nil {
		return err
	}
	if len(posts) > 0 {
		creators[creatorID] = Creator{ID: creatorID, Platform: platformName, Name: name}
	}
	var changed []scannedPost
	for _, p := range posts {
		seen[p.ID] = true
		if p.Kind == KindVideo {
			stats.Videos++
		} else {
			stats.Albums++
		}
		old, ok := known[p.ID]
		switch {
		case !ok:
			stats.Added++
		case old.Size != p.Size || old.MTime != p.MTime || old.ImageCount != p.ImageCount || old.Music != p.Music || !old.OnDisk:
			stats.Updated++
		default:
			continue
		}
		changed = append(changed, p)
	}
	return s.writePosts(changed, known)
}

// videoFolders 列出博主目录下放视频（.mp4）、没有图片的子文件夹名（有图片的是图集）。
func videoFolders(root *os.Root, creatorID string) ([]string, error) {
	entries, err := readDir(root, creatorID)
	if err != nil {
		return nil, err
	}
	var out []string
	for _, e := range entries {
		if !e.IsDir() || hidden(e.Name()) {
			continue
		}
		files, err := readDir(root, creatorID+"/"+e.Name())
		if err != nil {
			return nil, err
		}
		videos, images := false, false
		for _, f := range files {
			ext := strings.ToLower(path.Ext(f.Name()))
			videos = videos || f.Type().IsRegular() && ext == ".mp4"
			images = images || f.Type().IsRegular() && imageExtensions[ext]
		}
		if videos && !images {
			out = append(out, e.Name())
		}
	}
	return out, nil
}

// scanCreator 列出一个博主目录下的视频与图集。
func scanCreator(root *os.Root, creatorID string) ([]scannedPost, error) {
	entries, err := readDir(root, creatorID)
	if err != nil {
		return nil, err
	}
	music := make(map[string]bool)
	for _, e := range entries {
		if e.Type().IsRegular() && strings.EqualFold(path.Ext(e.Name()), ".mp3") {
			music[strings.TrimSuffix(e.Name(), path.Ext(e.Name()))] = true
		}
	}
	var posts []scannedPost
	for _, e := range entries {
		name := e.Name()
		if hidden(name) {
			continue
		}
		id := creatorID + "/" + name
		switch {
		case e.Type().IsRegular() && strings.EqualFold(path.Ext(name), ".mp4"):
			info, err := e.Info()
			if err != nil {
				continue // 扫描期间被移走
			}
			p := newPost(id, creatorID, KindVideo, strings.TrimSuffix(name, path.Ext(name)))
			p.Size, p.MTime = info.Size(), info.ModTime().UnixNano()
			posts = append(posts, p)
		case e.IsDir():
			images, size, mtime, err := albumImages(root, id)
			if err != nil {
				return nil, err
			}
			if len(images) == 0 {
				continue
			}
			p := newPost(id, creatorID, KindAlbum, name)
			p.Size, p.MTime, p.ImageCount = size, mtime, len(images)
			if music[name] {
				p.Music = id + ".mp3"
			}
			posts = append(posts, p)
		}
	}
	return posts, nil
}

// albumImages 返回图集目录内按自然序排列的图片文件名及其总大小、最新修改时间。
func albumImages(root *os.Root, dir string) (names []string, size, mtime int64, err error) {
	entries, err := readDir(root, dir)
	if err != nil {
		return nil, 0, 0, err
	}
	for _, e := range entries {
		if !e.Type().IsRegular() || !imageExtensions[strings.ToLower(path.Ext(e.Name()))] {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		names = append(names, e.Name())
		size += info.Size()
		mtime = max(mtime, info.ModTime().UnixNano())
	}
	sort.Slice(names, func(i, j int) bool { return ordering.NaturalLess(names[i], names[j]) })
	return names, size, mtime, nil
}

func newPost(id, creatorID string, kind Kind, base string) Post {
	p := Post{ID: id, CreatorID: creatorID, Kind: kind, Title: base, OnDisk: true}
	if m := namePattern.FindStringSubmatch(base); m != nil {
		p.Published = m[1]
		if strings.TrimSpace(m[2]) != "" {
			p.Title = m[2]
		}
	}
	return p
}

func readDir(root *os.Root, name string) ([]fs.DirEntry, error) {
	f, err := root.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	entries, err := f.ReadDir(maxDirEntries + 1)
	if err != nil && !errors.Is(err, io.EOF) {
		return nil, err
	}
	if len(entries) > maxDirEntries {
		return nil, errors.New("directory exceeds entry limit: " + name)
	}
	return entries, nil
}

func hidden(name string) bool { return strings.HasPrefix(name, ".") }

func platformOf(creatorID string) string {
	platform, _, _ := strings.Cut(creatorID, "/")
	return platform
}
