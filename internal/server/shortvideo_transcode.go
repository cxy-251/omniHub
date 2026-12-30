package server

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"

	"omnihub/internal/library"
	"omnihub/internal/platform"
	"omnihub/internal/shortvideo"
	"omnihub/internal/staging"
)

func shortVideoPlatform(name string) bool {
	for _, platform := range staging.BrowserPlatforms {
		if name == platform {
			return true
		}
	}
	return false
}

type transcodeRequest struct {
	LibraryID string `json:"library_id"`
	Platform  string `json:"platform"`
	Creator   string `json:"creator"`
}

func (r *Router) transcodeTarget(body transcodeRequest) (*library.Library, *shortvideo.Store, string, error) {
	if body.LibraryID == "" || strings.ContainsAny(body.LibraryID+body.Platform+body.Creator, "\x00") {
		return nil, nil, "", errors.New("请选择媒体库")
	}
	if body.Creator != "" && (body.Platform == "" || !strings.HasPrefix(body.Creator, body.Platform+"/")) {
		return nil, nil, "", errors.New("博主和平台不一致")
	}
	if body.Platform != "" && !shortVideoPlatform(body.Platform) {
		return nil, nil, "", errors.New("只转换短视频，MV 等不转换")
	}
	if body.Creator != "" {
		platform, _, _ := strings.Cut(body.Creator, "/")
		if !shortVideoPlatform(platform) {
			return nil, nil, "", errors.New("只转换短视频，MV 等不转换")
		}
	}
	var lib *library.Library
	for _, item := range r.libMgr.ListLibraries() {
		if item.ID == body.LibraryID {
			lib = item
			break
		}
	}
	if lib == nil || !lib.IsOnline {
		return nil, nil, "", errors.New("媒体库不在线")
	}
	if lib.ReadOnly || shortvideo.FixedShortVideoLibrary(lib.RootPath) {
		return nil, nil, "", errors.New("这份短视频库保持不动，不能转换")
	}
	store, dir, err := r.svStore(lib)
	if err != nil {
		return nil, nil, "", err
	}
	return lib, store, dir, nil
}

// visiblePlanVideos 去掉已经在短视频回收站里的视频。回收站只隐藏，文件还在库里。
func (r *Router) visiblePlanVideos(ctx context.Context, store *shortvideo.Store, libraryID, platform, creator string) ([]shortvideo.PlanVideo, error) {
	videos, err := store.PlanVideos(platform, creator, staging.BrowserPlatforms)
	if err != nil || r.userState == nil {
		return videos, err
	}
	hidden, err := r.userState.Hidden(ctx, "shortvideo")
	if err != nil {
		return nil, err
	}
	if len(hidden) == 0 {
		return videos, nil
	}
	kept := videos[:0]
	for _, video := range videos {
		if lib, ok := hidden[video.ID]; ok && lib == libraryID {
			continue
		}
		kept = append(kept, video)
	}
	return kept, nil
}

type unreadableFile struct {
	ID   string `json:"id"`
	Size int64  `json:"size"`
}

type overlongPlanResult struct {
	Files   int                        `json:"files"`
	Bytes   int64                      `json:"bytes"`
	Samples []shortvideo.OverlongVideo `json:"samples"`
}

func (r *Router) listOverlongShortVideos(body transcodeRequest) (overlongPlanResult, error) {
	_, store, _, err := r.transcodeTarget(body)
	if err != nil {
		return overlongPlanResult{}, err
	}
	list, err := store.OverlongVideos(body.Platform, body.Creator, staging.BrowserPlatforms, 60.0)
	if err != nil {
		return overlongPlanResult{}, err
	}
	totalBytes := int64(0)
	for _, v := range list {
		totalBytes += v.Size
	}
	samples := list
	if len(samples) > 12 {
		samples = samples[:12]
	}
	return overlongPlanResult{
		Files:   len(list),
		Bytes:   totalBytes,
		Samples: samples,
	}, nil
}

func (r *Router) trashOverlongShortVideos(libraryID, platformName, creator string) {
	w := r.svJobs
	lib, store, dir, err := r.transcodeTarget(transcodeRequest{LibraryID: libraryID, Platform: platformName, Creator: creator})
	if err != nil {
		w.finish("trash-overlong", "", err)
		return
	}
	list, err := store.OverlongVideos(platformName, creator, staging.BrowserPlatforms, 60.0)
	if err != nil {
		w.finish("trash-overlong", "", err)
		return
	}
	ctx := w.begin("trash-overlong", len(list))
	moved := 0
	freedBytes := int64(0)
	for _, video := range list {
		if ctx.Err() != nil {
			w.finish("trash-overlong", fmt.Sprintf("已取消：移进系统回收站 %d 个超长视频", moved), nil)
			return
		}
		path, err := shortvideo.ResolveFile(dir, video.ID)
		if err != nil {
			w.note(video.ID + "：文件路径解析失败，" + err.Error())
			w.progress(len(list))
			continue
		}
		if err := platform.Trash(path); err != nil {
			w.note(video.ID + "：移入系统回收站失败，" + err.Error())
			w.progress(len(list))
			continue
		}
		_ = store.RemovePosts([]string{video.ID})
		if r.userState != nil {
			_ = r.userState.RemoveLikes(ctx, "shortvideo", video.ID)
		}
		moved++
		freedBytes += video.Size
		w.note(fmt.Sprintf("%s（%.1f 秒，%.1f MB）：已移进系统回收站", video.ID, video.Duration, float64(video.Size)/1e6))
		w.progress(len(list))
	}
	r.dropFeedOrders()
	sizeMb := float64(freedBytes) / 1e6
	sizeStr := fmt.Sprintf("%.1f MB", sizeMb)
	if freedBytes >= 1e9 {
		sizeStr = fmt.Sprintf("%.2f GB", float64(freedBytes)/1e9)
	}
	w.finish("trash-overlong", fmt.Sprintf("%s：已移进系统回收站 %d 个超长视频，释放 %s 空间", lib.Name, moved, sizeStr), nil)
	w.poke()
}

func (r *Router) listUnreadableShortVideos(body transcodeRequest) ([]unreadableFile, error) {
	lib, store, dir, err := r.transcodeTarget(body)
	if err != nil {
		return nil, err
	}
	videos, err := r.visiblePlanVideos(context.Background(), store, lib.ID, body.Platform, body.Creator)
	if err != nil {
		return nil, err
	}
	bad, err := shortvideo.UnreadableVideos(context.Background(), dir, videos)
	if err != nil {
		return nil, err
	}
	out := make([]unreadableFile, 0, len(bad))
	for _, video := range bad {
		out = append(out, unreadableFile{ID: video.ID, Size: video.Size})
	}
	return out, nil
}

func (r *Router) trashUnreadableShortVideos(libraryID, platform, creator string) {
	w := r.svJobs
	lib, store, dir, err := r.transcodeTarget(transcodeRequest{LibraryID: libraryID, Platform: platform, Creator: creator})
	if err != nil {
		w.finish("trash-unreadable", "", err)
		return
	}
	if r.userState == nil {
		w.finish("trash-unreadable", "", errors.New("回收站不可用"))
		return
	}
	videos, err := r.visiblePlanVideos(w.ctx, store, lib.ID, platform, creator)
	if err != nil {
		w.finish("trash-unreadable", "", err)
		return
	}
	ctx := w.begin("trash-unreadable", 0)
	bad, err := shortvideo.UnreadableVideos(ctx, dir, videos)
	if err != nil {
		w.finish("trash-unreadable", "", err)
		return
	}
	w.mu.Lock()
	w.total = len(bad)
	w.mu.Unlock()
	moved := 0
	for _, video := range bad {
		if ctx.Err() != nil {
			w.finish("trash-unreadable", fmt.Sprintf("已取消：移进短视频回收站 %d", moved), nil)
			return
		}
		if err := r.userState.SetHidden(ctx, "shortvideo", video.ID, lib.ID, true); err != nil {
			w.finish("trash-unreadable", fmt.Sprintf("移进短视频回收站 %d", moved), err)
			return
		}
		_ = r.userState.RemoveLikes(ctx, "shortvideo", video.ID)
		moved++
		w.note(video.ID + "：已移进短视频回收站")
		w.progress(len(bad))
	}
	r.dropFeedOrders()
	w.finish("trash-unreadable", fmt.Sprintf("%s：移进短视频回收站 %d", lib.Name, moved), nil)
}

// transcodePlanStatus 是管理页显示的检查结果。Ready 为真时计数才是这次检查的最终结果。
type transcodePlanStatus struct {
	LibraryID  string `json:"library_id"`
	Library    string `json:"library"`
	Platform   string `json:"platform"`
	Creator    string `json:"creator"`
	Files      int    `json:"files"`
	Checked    int    `json:"checked"`
	Need       int    `json:"need"`
	Skip       int    `json:"skip"`
	Unreadable int    `json:"unreadable"`
	Codec      int    `json:"codec"`
	Size       int    `json:"size"`
	FPS        int    `json:"fps"`
	PixFmt     int    `json:"pix_fmt"`
	Audio      int    `json:"audio"`
	Ready      bool   `json:"ready"`
}

func (r *Router) setTranscodePlan(plan transcodePlanStatus) {
	w := r.svJobs
	w.mu.Lock()
	copy := plan
	w.transcodePlan = &copy
	w.detail = fmt.Sprintf("已检查 %d/%d，要转换 %d，可跳过 %d，无法读取 %d", plan.Checked, plan.Files, plan.Need, plan.Skip, plan.Unreadable)
	w.mu.Unlock()
}

func (r *Router) planShortVideoTranscodeJob(libraryID, platform, creator string) {
	w := r.svJobs
	lib, store, dir, err := r.transcodeTarget(transcodeRequest{LibraryID: libraryID, Platform: platform, Creator: creator})
	if err != nil {
		w.finish("transcode-plan", "", err)
		return
	}
	videos, err := r.visiblePlanVideos(w.ctx, store, lib.ID, platform, creator)
	if err != nil {
		w.finish("transcode-plan", "", err)
		return
	}
	base := transcodePlanStatus{LibraryID: lib.ID, Library: lib.Name, Platform: platform, Creator: creator, Files: len(videos)}
	r.setTranscodePlan(base)
	ctx := w.begin("transcode-plan", len(videos))
	plan, err := shortvideo.PlanTranscode(ctx, dir, videos, parallelism(), func(next shortvideo.TranscodePlan) {
		base.Checked, base.Need, base.Skip, base.Unreadable = next.Checked, next.Need, next.Skip, next.Unreadable
		base.Codec, base.Size, base.FPS, base.PixFmt, base.Audio = next.Codec, next.Size, next.FPS, next.PixFmt, next.Audio
		r.setTranscodePlan(base)
		w.mu.Lock()
		w.done = next.Checked
		w.total = next.Files
		w.mu.Unlock()
	}, func(video shortvideo.PlanVideo, info shortvideo.MediaInfo) error {
		return store.SaveMediaInfo(video.ID, video.Size, video.MTime, info)
	})
	base.Checked, base.Need, base.Skip, base.Unreadable = plan.Checked, plan.Need, plan.Skip, plan.Unreadable
	base.Codec, base.Size, base.FPS, base.PixFmt, base.Audio = plan.Codec, plan.Size, plan.FPS, plan.PixFmt, plan.Audio
	if err != nil {
		r.setTranscodePlan(base)
		w.finish("transcode-plan", fmt.Sprintf("检查未完成：已检查 %d/%d，要转换 %d", plan.Checked, plan.Files, plan.Need), err)
		return
	}
	base.Ready = true
	r.setTranscodePlan(base)
	w.finish("transcode-plan", fmt.Sprintf("%s：要转换 %d，可跳过 %d，无法读取 %d", lib.Name, plan.Need, plan.Skip, plan.Unreadable), nil)
}

func (r *Router) transcodeShortVideo(libraryID, platform, creator string) {
	w := r.svJobs
	ctx := w.begin("transcode", 0)
	w.mu.Lock()
	w.detail = "正在核对视频清单…"
	w.mu.Unlock()

	lib, store, dir, err := r.transcodeTarget(transcodeRequest{LibraryID: libraryID, Platform: platform, Creator: creator})
	if err != nil {
		w.finish("transcode", "", err)
		return
	}
	videos, err := r.visiblePlanVideos(w.ctx, store, lib.ID, platform, creator)
	if err != nil {
		w.finish("transcode", "", err)
		return
	}
	if err := shortvideo.RecoverLibrary(dir); err != nil {
		w.finish("transcode", "", err)
		return
	}
	// 进度只统计要打开处理的视频。库里已经合格或已标记跳过的会直接跳过，不计入总数。
	work := 0
	for _, video := range videos {
		if video.Skipped {
			continue
		}
		if shortvideo.IndexKnown(video.Codec, video.Width, video.Height) && !shortvideo.IndexNeedsTranscode(video.Codec, video.Width, video.Height) {
			continue
		}
		work++
	}
	w.mu.Lock()
	w.total = work
	w.detail = ""
	w.mu.Unlock()
	converted, skipped, failed := 0, 0, 0
	for _, video := range videos {
		id := video.ID
		if ctx.Err() != nil {
			w.finish("transcode", fmt.Sprintf("已取消：转换 %d，跳过 %d，失败 %d", converted, skipped, failed), nil)
			return
		}
		if video.Skipped {
			skipped++
			continue
		}
		if shortvideo.IndexKnown(video.Codec, video.Width, video.Height) && !shortvideo.IndexNeedsTranscode(video.Codec, video.Width, video.Height) {
			skipped++
			continue
		}
		if !r.coolDown("转换", func() bool { return ctx.Err() == nil }) {
			w.finish("transcode", fmt.Sprintf("已暂停：转换 %d，跳过 %d，失败 %d", converted, skipped, failed), nil)
			return
		}
		src, tmp, err := shortvideo.TranscodePaths(dir, id)
		if err != nil {
			failed++
			w.note(id + "：" + err.Error())
			w.progress(work)
			continue
		}
		shortvideo.RecoverTranscode(src)
		info, err := shortvideo.ProbeMedia(ctx, src)
		if err != nil {
			failed++
			w.note(id + "：无法读取，" + err.Error())
			w.progress(work)
			continue
		}
		if err := store.SaveMediaInfo(id, video.Size, video.MTime, info); err != nil {
			failed++
			w.note(id + "：探测结果没有写入数据库，" + err.Error())
			w.progress(work)
			continue
		}
		if !shortvideo.NeedsTranscode(info) {
			skipped++
			w.progress(work)
			continue
		}
		srcInfo, statErr := os.Stat(src)
		free, freeErr := shortvideo.FreeBytes(dir)
		if statErr != nil || freeErr != nil || free < uint64(srcInfo.Size()) {
			failed++
			w.note(id + "：剩余空间不够放下转换中的临时文件，原片保留。")
			w.progress(work)
			continue
		}
		if err := shortvideo.TranscodeFile(ctx, src, tmp, info); err != nil {
			failed++
			w.note(id + "：" + err.Error())
			w.progress(work)
			continue
		}
		out, err := shortvideo.ProbeMedia(ctx, tmp)
		if err == nil {
			err = shortvideo.CheckTranscode(info, out)
		}
		if err != nil {
			_ = removeIfExists(tmp)
			failed++
			w.note(id + "：核对未通过，原片保留。" + err.Error())
			w.progress(work)
			continue
		}
		outInfo, outErr := os.Stat(tmp)
		if outErr != nil {
			_ = removeIfExists(tmp)
			failed++
			w.note(id + "：转换结果读不到，原片保留。" + outErr.Error())
			w.progress(work)
			continue
		}
		if !shortvideo.OutputSmaller(srcInfo.Size(), outInfo.Size()) {
			_ = removeIfExists(tmp)
			_ = store.MarkTranscodeSkipped(id, srcInfo.Size(), srcInfo.ModTime().UnixNano(), "not smaller")
			skipped++
			w.note(fmt.Sprintf("%s：转换后 %d 字节，没有小于原片 %d 字节，原片保留，已标记跳过。", id, outInfo.Size(), srcInfo.Size()))
			w.progress(work)
			continue
		}
		if err := store.ReplaceTranscoded(dir, id, tmp, out); err != nil {
			failed++
			w.note(id + "：替换失败，" + err.Error())
			w.progress(work)
			continue
		}
		converted++
		w.progress(work)
	}
	w.finish("transcode", fmt.Sprintf("%s：转换 %d，跳过 %d，失败 %d", lib.Name, converted, skipped, failed), nil)
	w.poke()
}

func removeIfExists(path string) error {
	err := os.Remove(path)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}
