package shortvideo

import (
	"context"
	"errors"
	"os/exec"
)

// PendingProbes 返回最多 limit 个尚未探测编码与尺寸的视频，新作品优先。
// 读失败的视频记 codec='?'，文件变化前不再重试。
func (s *Store) PendingProbes(limit int) ([]Post, error) {
	rows, err := s.index.Query("SELECT "+postColumns+" FROM posts WHERE kind='video' AND codec='' ORDER BY published DESC, id DESC LIMIT ?", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var posts []Post
	for rows.Next() {
		p, err := scanPost(rows)
		if err != nil {
			return nil, err
		}
		posts = append(posts, p)
	}
	return posts, rows.Err()
}

// ProbeVideo 用低优先级 ffprobe 读取编码、显示宽高（按旋转调整）、帧率、码率与时长并写入 index.db。
// 文件无法解析时记 codec='?'，文件变化前不再重试。
func (s *Store) ProbeVideo(ctx context.Context, dir string, p Post) error {
	if s.readOnly {
		return errors.New("read-only library")
	}
	if _, err := exec.LookPath("ffprobe"); err != nil {
		return ErrToolMissing
	}
	info := MediaInfo{Codec: "?"}
	if path, err := ResolveFile(dir, p.ID); err == nil {
		if probed, err := ProbeMedia(ctx, path); err == nil {
			info = probed
		}
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	// 只在文件未变时写入，避免覆盖扫描期间更新的记录。
	return s.saveMediaInfo(p.ID, p.Size, p.MTime, info)
}

// SaveMediaInfo 把一次探测结果写入 index.db。文件大小或修改时间对不上时不写。
func (s *Store) SaveMediaInfo(id string, size, mtime int64, info MediaInfo) error {
	if s.readOnly {
		return errors.New("read-only library")
	}
	return s.saveMediaInfo(id, size, mtime, info)
}

func (s *Store) saveMediaInfo(id string, size, mtime int64, info MediaInfo) error {
	bitrate := info.Bitrate
	if bitrate < 0 {
		bitrate = 0
	}
	_, err := s.index.Exec(`UPDATE posts SET codec=?, width=?, height=?, duration=?, fps=?, pix_fmt=?, audio=?, bitrate=? WHERE id=? AND size=? AND mtime=?`,
		info.Codec, info.Width, info.Height, info.Duration, info.FPS, info.PixFmt, info.Audio, bitrate, id, size, mtime)
	return err
}
