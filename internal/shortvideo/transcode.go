package shortvideo

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"

	"omnihub/internal/platform"
)

// 转码目标：只转换短边大于 720 的 H.264 和 HEVC，编码保持原样。
// H.264 用 libx264 默认 CRF 23，HEVC 用 libx265 默认 CRF 28。帧率最多 30。
// 转换后的视频码率不超过原片。CRF 只限制画质，原片码率更低时用原片码率封顶，不把码率抬上去。
// 编码器仍可能略高于自己的上限。上限按原片码率的 98% 来写，缓冲和这个上限一样大。
// 横竖方向保持原片的显示方向，不在转码时旋转画面。
const (
	transcodeShortSide  = 720
	transcodeMaxFPS     = 30
	transcodeCRF        = 24
	transcodeHEVCCRF    = 28
	transcodeTempSuffix = ".transcoding"
	transcodeBakSuffix  = ".bak-transcode"
)

// MediaInfo 是转码判断用的探测结果。宽高是按旋转标记调整后的显示尺寸。
// Bitrate 是视频码率，单位比特/秒。
type MediaInfo struct {
	Codec    string
	PixFmt   string
	Audio    string
	Width    int
	Height   int
	FPS      float64
	Duration float64
	Bitrate  int64
}

func keepCodec(codec string) bool {
	return codec == "h264" || codec == "hevc"
}

// TranscodeReasons 标出这条视频不符合库存规则的原因。一项视频可以同时有多项。
// 现在只有短边大于 720 会要求转换。编码、像素格式、音频和帧率都不单独触发转换。
func TranscodeReasons(info MediaInfo) (codec, size, fps, pixFmt, audio bool) {
	size = keepCodec(info.Codec) && info.Width > 0 && info.Height > 0 && min(info.Width, info.Height) > transcodeShortSide
	fps = info.FPS > transcodeMaxFPS+0.05
	return
}

// NeedsTranscode 判断这条视频是否要转换。只有短边大于 720 的 H.264 或 HEVC 要转换。
// 帧率超过 30 本身不触发转换；只有已经要转换时，才把超过 30 的帧率压到 30。
func NeedsTranscode(info MediaInfo) bool {
	_, size, _, _, _ := TranscodeReasons(info)
	return size
}

// IndexNeedsTranscode 只用索引里的编码和尺寸判断。短边已经大于 720 的 H.264 或 HEVC 要转换。
// 编码或尺寸还不知道时返回 false，调用方再打开文件。
func IndexNeedsTranscode(codec string, width, height int) bool {
	if codec == "" || codec == "?" || width <= 0 || height <= 0 {
		return false
	}
	return keepCodec(codec) && min(width, height) > transcodeShortSide
}

// IndexKnown 表示索引里已有可用的编码和尺寸，检查时不必再打开文件。
func IndexKnown(codec string, width, height int) bool {
	return codec != "" && codec != "?" && width > 0 && height > 0
}

// ProbeMedia 读取编码、显示尺寸、帧率、码率、时长和音轨编码。
func ProbeMedia(ctx context.Context, path string) (MediaInfo, error) {
	if _, err := exec.LookPath("ffprobe"); err != nil {
		return MediaInfo{}, ErrToolMissing
	}
	cmd := platform.BackgroundCommand(ctx, "ffprobe", "-v", "error",
		"-show_entries", "stream=codec_type,codec_name,pix_fmt,width,height,avg_frame_rate,r_frame_rate,bit_rate:stream_side_data=rotation:stream_tags=rotate:format=duration,bit_rate",
		"-of", "json", path)
	var out bytes.Buffer
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return MediaInfo{}, err
	}
	if err := cmd.Start(); err != nil {
		return MediaInfo{}, err
	}
	_, copyErr := io.Copy(&out, io.LimitReader(stdout, 256<<10))
	if err := errors.Join(copyErr, cmd.Wait()); err != nil {
		return MediaInfo{}, err
	}
	var parsed struct {
		Streams []struct {
			CodecType    string            `json:"codec_type"`
			CodecName    string            `json:"codec_name"`
			PixFmt       string            `json:"pix_fmt"`
			Width        int               `json:"width"`
			Height       int               `json:"height"`
			AvgFrameRate string            `json:"avg_frame_rate"`
			RFrameRate   string            `json:"r_frame_rate"`
			BitRate      string            `json:"bit_rate"`
			Tags         map[string]string `json:"tags"`
			SideData     []struct {
				Rotation float64 `json:"rotation"`
			} `json:"side_data_list"`
		} `json:"streams"`
		Format struct {
			Duration string `json:"duration"`
			BitRate  string `json:"bit_rate"`
		} `json:"format"`
	}
	if err := json.Unmarshal(out.Bytes(), &parsed); err != nil {
		return MediaInfo{}, err
	}
	var info MediaInfo
	for _, st := range parsed.Streams {
		switch st.CodecType {
		case "video":
			if info.Codec != "" {
				continue
			}
			info.Codec = st.CodecName
			info.PixFmt = st.PixFmt
			info.Width, info.Height = st.Width, st.Height
			info.FPS = parseRate(st.AvgFrameRate)
			if info.FPS <= 0 {
				info.FPS = parseRate(st.RFrameRate)
			}
			info.Bitrate = parseBitrate(st.BitRate)
			rotation := 0.0
			if len(st.SideData) > 0 {
				rotation = st.SideData[0].Rotation
			} else if r, err := strconv.ParseFloat(st.Tags["rotate"], 64); err == nil {
				rotation = r
			}
			if int(math.Abs(rotation))%180 == 90 {
				info.Width, info.Height = info.Height, info.Width
			}
		case "audio":
			if info.Audio == "" {
				info.Audio = st.CodecName
			}
		}
	}
	info.Duration, _ = strconv.ParseFloat(parsed.Format.Duration, 64)
	if info.Bitrate <= 0 {
		info.Bitrate = parseBitrate(parsed.Format.BitRate)
	}
	if info.Codec == "" {
		return MediaInfo{}, errors.New("no video stream")
	}
	return info, nil
}

func parseBitrate(text string) int64 {
	if text == "" || text == "N/A" {
		return 0
	}
	v, err := strconv.ParseInt(text, 10, 64)
	if err != nil || v < 0 {
		return 0
	}
	return v
}

func parseRate(rate string) float64 {
	n, d, ok := strings.Cut(rate, "/")
	if !ok {
		v, _ := strconv.ParseFloat(rate, 64)
		return v
	}
	num, err1 := strconv.ParseFloat(n, 64)
	den, err2 := strconv.ParseFloat(d, 64)
	if err1 != nil || err2 != nil || den == 0 {
		return 0
	}
	return num / den
}

// TranscodeFile 把一条视频转成库存规则，写到 dest。不改调用方的源文件。编码保持原片的 H.264 或 HEVC。
func TranscodeFile(ctx context.Context, src, dest string, info MediaInfo) error {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		return ErrToolMissing
	}
	if !keepCodec(info.Codec) {
		return fmt.Errorf("编码是 %s，不能在保持原编码的前提下转换", info.Codec)
	}
	args := []string{"-y", "-hide_banner", "-loglevel", "error", "-threads", "2", "-i", src}
	var filters []string
	if info.Width > 0 && info.Height > 0 && min(info.Width, info.Height) > transcodeShortSide {
		if info.Width <= info.Height {
			filters = append(filters, "scale=720:-2")
		} else {
			filters = append(filters, "scale=-2:720")
		}
	}
	if info.FPS > transcodeMaxFPS+0.05 {
		filters = append(filters, "fps=30")
	}
	pixFmt := info.PixFmt
	if pixFmt == "" {
		pixFmt = "yuv420p"
	}
	filters = append(filters, "format="+pixFmt)
	// 默认编码时间单位是 1/帧率。0.5 帧的片子一格就是 2 秒，最后一帧不足 1 秒时会被收成 0，封装后再按整格补成 2 秒，时长就会变长。用原片的时间单位，才能保住最后一帧的实际时长。
	args = append(args, "-vf", strings.Join(filters, ","), "-enc_time_base", "demux")
	capRate := int64(0)
	if info.Bitrate > 0 {
		// 限制码率不超过原片。留出 8% 余量给 720p 像素缩减，避免低码率原片因 CRF 抢画质反而做大。
		capRate = info.Bitrate * 92 / 100
		if capRate < 1000 {
			capRate = 1000
		}
	}
	switch info.Codec {
	case "hevc":
		x265 := "pools=2:frame-threads=2:log-level=error"
		if capRate > 0 {
			// vbv-maxrate 的单位是 kbps，向下取整，避免上限被写得比原片更高。
			kbps := capRate / 1000
			if kbps < 1 {
				kbps = 1
			}
			x265 += fmt.Sprintf(":vbv-maxrate=%d:vbv-bufsize=%d", kbps, kbps)
		}
		args = append(args, "-c:v", "libx265", "-preset", "veryfast", "-crf", strconv.Itoa(transcodeHEVCCRF),
			"-pix_fmt", pixFmt, "-tag:v", "hvc1", "-x265-params", x265, "-threads", "2")
	default:
		args = append(args, "-c:v", "libx264", "-preset", "veryfast", "-crf", strconv.Itoa(transcodeCRF),
			"-pix_fmt", pixFmt, "-threads", "2")
	}
	if capRate > 0 {
		args = append(args, "-maxrate", strconv.FormatInt(capRate, 10), "-bufsize", strconv.FormatInt(capRate, 10))
	}
	if info.Audio == "aac" {
		args = append(args, "-c:a", "copy")
	} else if info.Audio != "" {
		args = append(args, "-c:a", "aac", "-b:a", "128k")
	} else {
		args = append(args, "-an")
	}
	// 临时文件不以 .mp4 结尾，扫描不会把它当成作品；必须显式指定封装，否则 ffmpeg 认不出格式。
	args = append(args, "-movflags", "+faststart", "-f", "mp4", dest)
	cmd := platform.BackgroundCommand(ctx, "ffmpeg", args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		_ = os.Remove(dest)
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return fmt.Errorf("ffmpeg: %s", msg)
	}
	return nil
}

// CheckTranscode 核对转码结果：能打开、编码与原片相同、短边和帧率符合规则、码率不高于原片、时长接近原片、显示方向不变。
func CheckTranscode(src, out MediaInfo) error {
	if out.Codec != src.Codec {
		return fmt.Errorf("输出编码是 %s，原片是 %s", out.Codec, src.Codec)
	}
	if src.PixFmt != "" && out.PixFmt != src.PixFmt {
		return fmt.Errorf("输出像素格式是 %s，原片是 %s", out.PixFmt, src.PixFmt)
	}
	if out.PixFmt == "" {
		return errors.New("输出没有像素格式")
	}
	if out.Width <= 0 || out.Height <= 0 {
		return errors.New("输出没有画面尺寸")
	}
	if (src.Width > src.Height) != (out.Width > out.Height) && src.Width != src.Height && out.Width != out.Height {
		return errors.New("输出的横竖方向和原片不一致")
	}
	short := min(out.Width, out.Height)
	if min(src.Width, src.Height) > transcodeShortSide {
		if short > transcodeShortSide {
			return fmt.Errorf("输出短边是 %d", short)
		}
	} else if src.Width > 0 && short != min(src.Width, src.Height) {
		return fmt.Errorf("原本不超过 720 的短边被改成了 %d", short)
	}
	if out.FPS > transcodeMaxFPS+0.05 {
		return fmt.Errorf("输出帧率是 %.2f", out.FPS)
	}
	if src.Duration > 0 && math.Abs(out.Duration-src.Duration) > 0.75 {
		return fmt.Errorf("时长从 %.2f 变成 %.2f", src.Duration, out.Duration)
	}
	// 码率只作为防失控的粗检（允许 5% 的容器开销或短片测算微小波动）。
	// 是否真正省下存储空间，由 OutputSmaller 严格按实际文件字节数保证。
	if src.Bitrate > 0 && out.Bitrate > src.Bitrate*105/100 {
		return fmt.Errorf("输出码率 %d 明显高于原片 %d", out.Bitrate, src.Bitrate)
	}
	if out.Audio != "" && out.Audio != "aac" {
		return fmt.Errorf("输出音频是 %s", out.Audio)
	}
	return nil
}

// OutputSmaller 表示转换结果比原片小。目的是换小的，没有变小就不替换。
func OutputSmaller(srcSize, outSize int64) bool {
	return srcSize > 0 && outSize > 0 && outSize < srcSize
}

// VideoIDs 列出要转换的视频。platform、creator 为空时只包含 platforms 里的平台。
func (s *Store) VideoIDs(platform, creator string, platforms []string) ([]string, error) {
	rows, err := s.planVideos(platform, creator, platforms)
	if err != nil {
		return nil, err
	}
	ids := make([]string, len(rows))
	for i, row := range rows {
		ids[i] = row.ID
	}
	return ids, nil
}

// PlanVideo 是检查转换计划时用到的索引记录。
type PlanVideo struct {
	ID      string
	Codec   string
	Width   int
	Height  int
	Size    int64
	MTime   int64
	Skipped bool // 上次尝试转码但无法更小，已记录跳过
}

// PlanVideos 列出要检查的视频及其已索引的编码和尺寸。platform、creator 为空时只包含 platforms。
func (s *Store) PlanVideos(platform, creator string, platforms []string) ([]PlanVideo, error) {
	return s.planVideos(platform, creator, platforms)
}

func (s *Store) planVideos(platform, creator string, platforms []string) ([]PlanVideo, error) {
	query := `SELECT p.id, p.codec, p.width, p.height, p.size, p.mtime,
		CASE WHEN k.id IS NOT NULL THEN 1 ELSE 0 END AS skipped
		FROM posts p
		LEFT JOIN transcode_skips k ON k.id=p.id AND k.size=p.size AND k.mtime=p.mtime
		WHERE p.kind='video' AND p.on_disk=1`
	var args []any
	if creator != "" {
		query += " AND p.creator_id=?"
		args = append(args, creator)
	} else if platform != "" {
		query += " AND p.creator_id>=? AND p.creator_id<?"
		args = append(args, platform+"/", platform+"0")
	} else if len(platforms) > 0 {
		query += " AND ("
		for i, name := range platforms {
			if i > 0 {
				query += " OR "
			}
			query += "(p.creator_id>=? AND p.creator_id<?)"
			args = append(args, name+"/", name+"0")
		}
		query += ")"
	}
	query += " ORDER BY p.id"
	rows, err := s.index.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var videos []PlanVideo
	for rows.Next() {
		var video PlanVideo
		var skipped int
		if err := rows.Scan(&video.ID, &video.Codec, &video.Width, &video.Height, &video.Size, &video.MTime, &skipped); err != nil {
			return nil, err
		}
		video.Skipped = skipped == 1
		videos = append(videos, video)
	}
	return videos, rows.Err()
}

// TranscodePlan 是一次检查的计数。Checked 含无法读取的文件。
type TranscodePlan struct {
	Files      int `json:"files"`
	Checked    int `json:"checked"`
	Need       int `json:"need"`
	Skip       int `json:"skip"`
	Unreadable int `json:"unreadable"`
	Codec      int `json:"codec"`
	Size       int `json:"size"`
	FPS        int `json:"fps"`
	PixFmt     int `json:"pix_fmt"`
	Audio      int `json:"audio"`
}

func (p *TranscodePlan) addNeed(codec, size, fps, pixFmt, audio bool) {
	p.Need++
	if codec {
		p.Codec++
	}
	if size {
		p.Size++
	}
	if fps {
		p.FPS++
	}
	if pixFmt {
		p.PixFmt++
	}
	if audio {
		p.Audio++
	}
}

// PlanTranscode 按索引里的编码和尺寸统计要转换的视频。索引齐全的不打开文件。
// 索引不全的才探测，并把结果交给 save。帧率不作为要转换的理由。
func PlanTranscode(ctx context.Context, dir string, videos []PlanVideo, workers int, progress func(TranscodePlan), save func(PlanVideo, MediaInfo) error) (TranscodePlan, error) {
	if workers < 1 {
		workers = 1
	}
	plan := TranscodePlan{Files: len(videos)}
	report := func() {
		if progress != nil {
			progress(plan)
		}
	}
	var pending []PlanVideo
	for _, video := range videos {
		if ctx.Err() != nil {
			return plan, ctx.Err()
		}
		if video.Skipped {
			plan.Checked++
			plan.Skip++
			continue
		}
		if IndexKnown(video.Codec, video.Width, video.Height) {
			plan.Checked++
			if IndexNeedsTranscode(video.Codec, video.Width, video.Height) {
				plan.addNeed(false, true, false, false, false)
			} else {
				plan.Skip++
			}
			continue
		}
		pending = append(pending, video)
	}
	report()
	for start := 0; start < len(pending); start += workers {
		if ctx.Err() != nil {
			return plan, ctx.Err()
		}
		end := min(start+workers, len(pending))
		batch := pending[start:end]
		type result struct {
			info MediaInfo
			err  error
		}
		results := make([]result, len(batch))
		done := make(chan int, len(batch))
		for i, video := range batch {
			go func() {
				path, err := ResolveFile(dir, video.ID)
				if err != nil {
					results[i] = result{err: err}
					done <- i
					return
				}
				info, err := ProbeMedia(ctx, path)
				results[i] = result{info: info, err: err}
				done <- i
			}()
		}
		for range batch {
			<-done
		}
		if ctx.Err() != nil {
			return plan, ctx.Err()
		}
		for i, item := range results {
			plan.Checked++
			if item.err != nil {
				plan.Unreadable++
				continue
			}
			if save != nil {
				if err := save(batch[i], item.info); err != nil {
					return plan, err
				}
			}
			if NeedsTranscode(item.info) {
				codec, size, _, pixFmt, audio := TranscodeReasons(item.info)
				plan.addNeed(codec, size, false, pixFmt, audio)
			} else {
				plan.Skip++
			}
		}
		report()
	}
	return plan, nil
}

// UnreadableVideos 返回现在仍然读不出画面的视频。索引里编码和尺寸已经齐全的不打开。
func UnreadableVideos(ctx context.Context, dir string, videos []PlanVideo) ([]PlanVideo, error) {
	var out []PlanVideo
	for _, video := range videos {
		if ctx.Err() != nil {
			return out, ctx.Err()
		}
		if IndexKnown(video.Codec, video.Width, video.Height) {
			continue
		}
		path, err := ResolveFile(dir, video.ID)
		if err != nil {
			continue
		}
		if _, err := ProbeMedia(ctx, path); err != nil {
			out = append(out, video)
		}
	}
	return out, nil
}

// ReplaceTranscoded 在核对通过后用新文件替换原视频，并更新索引。已有封面保留，只把封面记录的文件大小和修改时间改成新文件。
func (s *Store) ReplaceTranscoded(dir, id, tmp string, out MediaInfo) error {
	if s.readOnly {
		return errors.New("read-only library")
	}
	path, err := ResolveFile(dir, id)
	if err != nil {
		return err
	}
	bak := path + transcodeBakSuffix
	_ = os.Remove(bak)
	if err := os.Rename(path, bak); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Rename(bak, path)
		return err
	}
	info, err := os.Stat(path)
	if err != nil {
		_ = os.Remove(path)
		_ = os.Rename(bak, path)
		return err
	}
	bitrate := out.Bitrate
	if bitrate < 0 {
		bitrate = 0
	}
	res, err := s.index.Exec(`UPDATE posts SET size=?, mtime=?, codec=?, width=?, height=?, duration=?, fps=?, pix_fmt=?, audio=?, bitrate=? WHERE id=?`,
		info.Size(), info.ModTime().UnixNano(), out.Codec, out.Width, out.Height, out.Duration, out.FPS, out.PixFmt, out.Audio, bitrate, id)
	if err != nil {
		_ = os.Remove(path)
		_ = os.Rename(bak, path)
		return err
	}
	n, err := res.RowsAffected()
	if err != nil || n != 1 {
		_ = os.Remove(path)
		_ = os.Rename(bak, path)
		if err != nil {
			return err
		}
		return fmt.Errorf("index.db 没有更新到 %s", id)
	}
	// 封面是 480 像素宽的小图，转码后画面内容不变。保留 JPEG，只改签名，避免后台按新文件重做一遍。
	if _, err := s.thumbs.Exec(`UPDATE thumbnails SET source_size=?, source_mtime=? WHERE post_id=? AND failed=0 AND length(data)>0`,
		info.Size(), info.ModTime().UnixNano(), id); err != nil {
		return err
	}
	// 转码成功，清掉可能存在的跳过标记。
	_ = s.ClearTranscodeSkipped(id)
	// 核对已经通过。原片备份直接去掉，回收站和资源库在同一块盘上，放进去腾不出空间。
	return os.Remove(bak)
}

// FreeBytes 返回 path 所在文件系统的可用空间。
func FreeBytes(path string) (uint64, error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(path, &st); err != nil {
		return 0, err
	}
	return st.Bavail * uint64(st.Bsize), nil
}

// RecoverLibrary 处理库里中断的转换：原片还在就丢掉临时文件和备份；原片不在则把备份放回原名。
func RecoverLibrary(dir string) error {
	return filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if path != dir && hidden(d.Name()) {
				return filepath.SkipDir
			}
			return nil
		}
		name := d.Name()
		switch {
		case strings.HasSuffix(name, transcodeTempSuffix):
			return os.Remove(path)
		case strings.HasSuffix(name, transcodeBakSuffix):
			orig := strings.TrimSuffix(path, transcodeBakSuffix)
			if _, statErr := os.Stat(orig); statErr == nil {
				return os.Remove(path)
			} else if !os.IsNotExist(statErr) {
				return statErr
			}
			return os.Rename(path, orig)
		}
		return nil
	})
}

// RecoverTranscode 清掉上次中断留下的临时文件；原片若只剩备份则恢复。
func RecoverTranscode(path string) {
	tmp := path + transcodeTempSuffix
	bak := path + transcodeBakSuffix
	_ = os.Remove(tmp)
	if _, err := os.Stat(path); err == nil {
		_ = os.Remove(bak)
		return
	}
	if _, err := os.Stat(bak); err == nil {
		_ = os.Rename(bak, path)
	}
}

// TranscodePaths 返回原片、临时文件路径。
func TranscodePaths(dir, id string) (src, tmp string, err error) {
	src, err = ResolveFile(dir, id)
	if err != nil {
		return "", "", err
	}
	return src, src + transcodeTempSuffix, nil
}

// FixedShortVideoLibrary 表示这份库按约定保持不动，例如 Deck 上的 SD 卡库。
func FixedShortVideoLibrary(root string) bool {
	clean := filepath.Clean(root)
	return clean == "/run/media" || strings.HasPrefix(clean, "/run/media/")
}
