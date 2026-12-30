package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"mime"
	"net/http"
	"os"

	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/webdav"

	"omnihub/internal/audio"
	"omnihub/internal/auth"
	"omnihub/internal/catalog"
	"omnihub/internal/gallery"
	"omnihub/internal/games"
	"omnihub/internal/library"
	"omnihub/internal/manga"
	"omnihub/internal/mega"
	"omnihub/internal/shortvideo"
	"omnihub/internal/tasks"
	"omnihub/internal/text"
	"omnihub/internal/tools"
	"omnihub/internal/userstate"
	"omnihub/web"
)

// Router 负责 HTTP 请求的统一路由分发与鉴权控制。
type Router struct {
	mux            *http.ServeMux
	libMgr         *library.Manager
	music          musicState
	authDB         *auth.DB
	authMid        *auth.Middleware
	davAuth        davAuthCache
	davLocks       webdav.LockSystem
	clipboard      *tools.ClipboardManager
	pdfWork        *tools.PDFWorkspace
	taskMgr        *tasks.Manager
	taskRegistry   *tasks.Registry
	gameRuns       *games.Manager
	gameTools      games.Tools
	sc2            sc2State
	jm             jmState
	btCatalog      btCatalogState
	stateDir       string
	cacheDir       string // 可重新生成的数据（SC2 助手与虚拟环境、只读库的游戏日志），不放进主库的全局状态目录
	webGames       *webGameGrants
	webGameReads   chan struct{}
	webGameOpens   chan struct{}
	progressDB     *audio.ProgressDB
	userState      *userstate.DB
	megaClient     *mega.Client
	downloads      dlState
	galleryRatios  ratioCache
	galleryImport  galleryImporter
	staging        stagingWorker
	feed           feedState
	textCatalog    *catalog.Catalog
	novelCatalog   *catalog.Catalog
	audioCatalog   *catalog.Catalog
	audioMetadata  *audio.MetadataCache
	mangaReaders   *manga.ReaderCache
	mangaDiscovery *manga.DiscoveryCache
	mangaCatalog   *catalog.Catalog
	mediaReads     chan struct{}

	// 专区数据库连接复用缓存（第 12.2 节避免高频请求重复 Open 与 Migrate）
	dbMu         sync.RWMutex
	runtimeMu    sync.RWMutex
	closed       bool
	metaDB       map[string]*gallery.MetaDB // 按图库目录
	galleryIndex galleryIndexer
	nsfwMarks    nsfwMarks
	svStores     map[string]*shortvideo.Store
	gameArt      map[string]*games.ArtStore
	svJobs       *svWorker
	mangaDB      map[string]*manga.DB

	phoneADB, phoneDir string // 经数据线同步短视频的手机（ConfigurePhone）
	deviceOps          *deviceOperations
}

// NewRouter 创建路由分发器实例。
func NewRouter(libMgr *library.Manager, authDB *auth.DB, stateDir, localToken string, registries ...*tasks.Registry) (*Router, error) {
	// 初始化音频断点数据库
	if stateDir == "" {
		return nil, errors.New("router state directory is required")
	}
	registry, err := tasks.NewRegistry(nil, "")
	if err != nil {
		return nil, err
	}
	if len(registries) > 0 && registries[0] != nil {
		registry = registries[0]
	}
	audioDBPath := filepath.Join(stateDir, "audio_progress.db")
	progDB, err := audio.OpenProgressDB(audioDBPath)
	if err != nil {
		return nil, fmt.Errorf("open audio progress: %w", err)
	}
	readingDB, err := userstate.Open(filepath.Join(stateDir, "user_state.db"))
	if err != nil {
		return nil, errors.Join(fmt.Errorf("open user state: %w", err), progDB.Close())
	}

	r := &Router{
		mux:            http.NewServeMux(),
		metaDB:         make(map[string]*gallery.MetaDB),
		svStores:       make(map[string]*shortvideo.Store),
		gameArt:        make(map[string]*games.ArtStore),
		svJobs:         newSVWorker(),
		deviceOps:      newDeviceOperations(filepath.Join(stateDir, "phone-operations")),
		mangaDB:        make(map[string]*manga.DB),
		libMgr:         libMgr,
		authDB:         authDB,
		authMid:        auth.NewMiddleware(authDB, localToken),
		davLocks:       webdav.NewMemLS(),
		clipboard:      tools.NewClipboardManager(50),
		pdfWork:        tools.NewPDFWorkspace(filepath.Join(userCacheDir(), "pdf-workspace")),
		taskMgr:        tasks.NewManager(),
		taskRegistry:   registry,
		gameRuns:       games.NewManagerWithRecorder(gamePlayRecorder(readingDB)),
		stateDir:       stateDir,
		cacheDir:       userCacheDir(),
		webGames:       newWebGameGrants(),
		webGameReads:   make(chan struct{}, 16),
		webGameOpens:   make(chan struct{}, 2),
		progressDB:     progDB,
		userState:      readingDB,
		textCatalog:    catalog.New(".txt", ".epub", ".md", ".rst"),
		novelCatalog:   catalog.New(".epub", ".txt"),
		audioCatalog:   catalog.New(audio.FileExtensions()...),
		audioMetadata:  audio.NewMetadataCache(),
		mangaReaders:   manga.NewReaderCache(),
		mangaDiscovery: manga.NewDiscoveryCache(),
		mangaCatalog:   catalog.New(".cbz"),
		mediaReads:     make(chan struct{}, 2),
	}
	// 网页游戏的游玩时长：授权结束时按「打开 → 最后一次确认还在玩」记一次，不到 30 秒的不算。
	r.webGames.onEnd = func(g webGameGrant) {
		if g.userID <= 0 || r.userState == nil || g.gameID == "" || g.seen.Sub(g.started) < 30*time.Second {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := r.userState.RecordGamePlay(ctx, g.userID, g.gameID, g.started, g.seen); err != nil {
			log.Printf("web game play time not saved: %v", err)
		}
	}
	r.registerRoutes()
	go r.runShortVideoWorker()
	// 路由关闭时随短视频后台任务的上下文一起取消
	go r.prewarmFeeds(r.svJobs.ctx)
	r.startGalleryIndex() // 只放了原图分卷的图库：后台建索引
	return r, nil
}

// getMetaDB 返回资源库根目录相册（原来的相册）的 gallery.db。
func (r *Router) getMetaDB(root string) (*gallery.MetaDB, error) {
	galleryDir, err := r.moduleDirectory(root, "media_library/gallery", "gallery.db")
	if err != nil {
		return nil, err
	}
	return r.getMetaDBAt(galleryDir)
}

func (r *Router) getMangaDB(root string) (*manga.DB, error) {
	return r.getMangaDBMode(root, r.libMgr.IsReadOnly(root))
}

func (r *Router) getMangaDBMode(root string, readOnly bool) (*manga.DB, error) {
	r.dbMu.Lock()
	defer r.dbMu.Unlock()
	if r.closed {
		return nil, errors.New("router is closed")
	}
	readOnly = readOnly || r.libMgr.IsReadOnly(root)
	key := fmt.Sprintf("%s:%t", root, readOnly)
	if db := r.mangaDB[key]; db != nil {
		return db, nil
	}
	mangaDir, err := r.moduleDirectory(root, "media_library/manga", "manga.db")
	if err != nil {
		return nil, err
	}
	open := manga.OpenDB
	if readOnly {
		open = manga.OpenDBReadOnly
	}

	mDB, err := open(mangaDir)
	if err != nil {
		return nil, err
	}
	r.mangaDB[key] = mDB
	return mDB, nil
}

// CanReconfigure requires all owned task and game processes to have exited.
func (r *Router) CanReconfigure() bool {
	if !r.runtimeMu.TryRLock() {
		return false
	}
	defer r.runtimeMu.RUnlock()
	return !r.taskMgr.HasRunningTasks() && !r.gameRuns.HasRunning() && !r.deviceOps.snapshot().Running
}

// Close 在 HTTP 服务完成退出后关闭所有模块连接，允许重复调用。
func (r *Router) Close() error {
	// 后台工作会获取数据库锁，必须先停止它再关闭连接。
	r.deviceOps.close()
	r.svJobs.close()
	r.svJobs.mu.Lock()
	phoneReview := r.svJobs.phoneReview
	r.svJobs.mu.Unlock()
	r.closePhoneForward(phoneReview)
	r.runtimeMu.Lock()
	defer r.runtimeMu.Unlock()
	r.dbMu.Lock()
	defer r.dbMu.Unlock()
	if r.closed {
		return nil
	}
	r.closed = true
	r.audioMetadata.Close()
	r.mangaDiscovery.Close()
	r.webGames.close()
	if r.megaClient != nil {
		r.megaClient.Close()
	}
	var errs []error
	for _, db := range r.metaDB {
		errs = append(errs, db.Close())
	}
	for _, s := range r.gameArt {
		errs = append(errs, s.Close())
	}
	for _, db := range r.svStores {
		errs = append(errs, db.Close())
	}
	for _, db := range r.mangaDB {
		errs = append(errs, db.Close())
	}
	// Drain game statistics before closing the captured global state database.
	errs = append(errs, r.closeSC2Host(), r.gameRuns.Close(), r.progressDB.Close(), r.userState.Close(), r.taskMgr.Close(), r.mangaReaders.Close())
	return errors.Join(errs...)
}

func (r *Router) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	r.authMid.Handler(r.protectRoutes(r.mux)).ServeHTTP(w, req)
}

func (r *Router) registerRoutes() {
	// 基础状态与健康检查
	r.mux.HandleFunc("/api/health", func(w http.ResponseWriter, req *http.Request) {
		writeJSON(w, http.StatusOK, map[string]interface{}{"status": "ok"})
	})

	// 用户系统与状态接口
	r.mux.HandleFunc("/api/devices/", r.handleDeviceOperations)
	r.mux.HandleFunc("/api/auth/status", r.handleAuthStatus)
	r.mux.HandleFunc("/api/sections", r.handleSections)
	r.mux.HandleFunc("/api/auth/setup", r.handleAuthSetup)
	r.mux.HandleFunc("/api/auth/login", r.handleAuthLogin)
	r.mux.HandleFunc("/api/auth/logout", r.handleLogout)
	r.mux.HandleFunc("/api/auth/password", r.handleOwnPassword)
	r.mux.HandleFunc("/api/admin/devices", r.handleDevices)
	r.mux.HandleFunc("/api/admin/sessions", r.handleSessionSettings)

	// 媒体库管理接口
	r.mux.HandleFunc("/api/library/list", r.handleLibraryList)

	// 画廊接口
	r.mux.HandleFunc("/api/media/gallery/list", r.handleGalleryList)
	r.mux.HandleFunc("/api/media/gallery/collections", r.handleGalleryCollections)
	r.mux.HandleFunc("/api/media/gallery/colors", r.handleGalleryColors)
	r.mux.HandleFunc("/api/media/gallery/ratios", r.handleGalleryRatios)
	r.mux.HandleFunc("/api/media/gallery/thumbnail", r.handleGalleryThumbnail)
	r.mux.HandleFunc("/api/media/gallery/original", r.handleGalleryOriginal)
	r.mux.HandleFunc("/api/media/gallery/trash", r.handleGalleryTrash)
	r.mux.HandleFunc("/api/media/gallery/admin/import", r.handleGalleryImport)
	r.mux.HandleFunc("/api/staging/", r.handleStaging)
	r.mux.HandleFunc("/api/cookies", r.handleCookies)
	r.mux.HandleFunc("/api/cookies/", r.handleCookies)

	// 短视频与图集接口
	r.mux.HandleFunc("/api/media/shortvideo/stream", r.handleShortVideoStream)
	r.mux.HandleFunc("/api/media/shortvideo/posts", r.handleShortVideoPosts)
	r.mux.HandleFunc("/api/media/shortvideo/creators", r.handleShortVideoCreators)
	r.mux.HandleFunc("/api/media/shortvideo/sequence", r.handleShortVideoSequence)
	r.mux.HandleFunc("/api/media/shortvideo/admin/", r.handleShortVideoAdmin)
	r.mux.HandleFunc("/api/media/shortvideo/album/image", r.handleShortVideoAlbumImage)
	r.mux.HandleFunc("/api/media/shortvideo/thumbnail", r.handleShortVideoThumbnail)

	// 文本业务接口
	r.mux.HandleFunc("/api/media/text/list", r.handleTextList)
	r.mux.HandleFunc("/api/media/text/progress", r.handleTextProgress)
	r.mux.HandleFunc("/api/media/text/chunk", r.handleTextChunk)
	r.mux.HandleFunc("/api/media/text/epub", r.handleTextEpub)
	r.mux.HandleFunc("/api/media/text/epub/book", r.handleEpubBook)
	r.mux.HandleFunc("/api/media/text/epub/cover", r.handleEpubCover)
	r.mux.HandleFunc("/api/media/text/novels", r.handleNovels)
	r.mux.HandleFunc("/api/media/text/novel-categories", r.handleNovelCategories)
	r.mux.HandleFunc("/api/media/text/recent", r.handleRecentText)
	r.mux.HandleFunc("/api/media/text/docs", r.handleDocsTree)
	r.mux.HandleFunc("/api/media/text/raw", r.handleDocRaw)
	r.mux.HandleFunc("/api/media/text/epub-content/", r.handleEpubContent)

	// 音频业务接口
	r.mux.HandleFunc("/api/media/audio/albums", r.handleAudioAlbums)
	r.mux.HandleFunc("/api/media/audio/album", r.handleAudioAlbum)
	r.mux.HandleFunc("/api/media/audio/stream", r.handleAudioStream)
	r.mux.HandleFunc("/api/media/audio/cover", r.handleAudioCover)
	r.mux.HandleFunc("/api/media/audio/metadata", r.handleAudioMetadata)
	r.mux.HandleFunc("/api/media/audio/lyrics", r.handleAudioLyrics)
	r.mux.HandleFunc("/api/media/audio/artists", r.handleAudioArtists)
	r.mux.HandleFunc("/api/media/audio/artist", r.handleAudioArtist)
	r.mux.HandleFunc("/api/media/audio/progress", r.handleAudioProgress)
	r.mux.HandleFunc("/api/media/audio/tracks", r.handleAudioTracks)
	r.mux.HandleFunc("/api/media/audio/recent", r.handleAudioRecent)
	r.mux.HandleFunc("/api/media/audio/music/", r.handleMusic)

	// 漫画业务接口
	r.mux.HandleFunc("/api/media/manga/list", r.handleMangaList)
	r.mux.HandleFunc("/api/media/manga/pages", r.handleMangaPages)
	r.mux.HandleFunc("/api/media/manga/page-list", r.handleMangaPageList)
	r.mux.HandleFunc("/api/media/manga/cover", r.handleMangaCover)
	r.mux.HandleFunc("/api/media/manga/custom-cover", r.handleMangaCustomCover)
	r.mux.HandleFunc("/api/media/manga/page", r.handleMangaPage)
	r.mux.HandleFunc("/api/media/manga/progress", r.handleMangaProgress)
	r.mux.HandleFunc("/api/media/manga/recent", r.handleMangaRecent)
	r.mux.HandleFunc("/api/media/manga/likes", r.handleMangaLikes)

	// 游戏中心接口（双端过滤）
	r.mux.HandleFunc("/api/games/list", r.handleGamesList)
	r.mux.HandleFunc("/api/games/icon", r.handleGameIcon)
	r.mux.HandleFunc("/api/games/art", r.handleGameArt)
	r.mux.HandleFunc("/api/games/favorite", r.handleGameFavorite)
	r.mux.HandleFunc("/api/games/mark-delete", r.handleGameMarkDelete)
	r.mux.HandleFunc("/api/games/delete", r.handleGameDelete)
	r.mux.HandleFunc("/api/sc2/status", r.handleSC2Status)
	r.mux.HandleFunc("/api/sc2/maps", r.handleSC2Maps)
	r.mux.HandleFunc("/api/sc2/thumb", r.handleSC2Thumb)
	r.mux.HandleFunc("/api/sc2/mods", r.handleSC2Mods)
	r.mux.HandleFunc("/api/sc2/play", r.handleSC2Play)
	r.mux.HandleFunc("/api/sc2/control", r.handleSC2Control)
	r.mux.HandleFunc("/api/sc2/replays", r.handleSC2Replays)
	r.mux.HandleFunc("/api/btd6/state", r.handleBTD6State)
	r.mux.HandleFunc("/api/btd6/config", r.handleBTD6Config)
	r.mux.HandleFunc("/api/btd6/action", r.handleBTD6Action)
	r.mux.HandleFunc("/api/games/web/open", r.handleWebGameOpen)
	r.mux.HandleFunc("/game-content/", r.handleWebGameAsset)
	r.mux.HandleFunc("/api/games/launch", r.handleGameLaunch)
	r.mux.HandleFunc("/api/games/session", r.handleGameSession)
	r.mux.HandleFunc("/api/games/stop", r.handleGameStop)
	r.mux.HandleFunc("/api/native/progress", r.handleNativeProgress)

	// 任务调试台接口
	r.mux.HandleFunc("/api/tasks/catalog", r.handleTasksCatalog)
	r.mux.HandleFunc("/api/tasks/run", r.handleTasksRun)
	r.mux.HandleFunc("/api/tasks/stop", r.handleTasksStop)
	r.mux.HandleFunc("/api/tasks/logs", r.handleTasksLogs)

	// 权限管理 Admin 接口
	r.mux.HandleFunc("/api/admin/permissions", r.handleAdminPermissions)
	r.mux.HandleFunc("/api/admin/subsections", r.handleAdminSubsections)
	r.mux.HandleFunc("/api/admin/users", r.handleAdminUsers)
	r.mux.HandleFunc("/api/admin/users/create", r.handleAccountChange)
	r.mux.HandleFunc("/api/admin/users/status", r.handleAccountChange)
	r.mux.HandleFunc("/api/admin/users/password", r.handleAccountChange)

	// 局域网小工具接口
	r.mux.HandleFunc("/api/tools/clipboard", r.handleToolsClipboard)
	r.mux.HandleFunc("/api/tools/metrics", r.handleToolsMetrics)
	r.mux.HandleFunc("/api/tools/disk-top", r.handleToolsDiskTop)
	r.mux.HandleFunc("/api/tools/wol", r.handleToolsWOL)
	r.mux.HandleFunc("/api/tools/lanscan", r.handleToolsLANScan)
	r.mux.HandleFunc("/api/tools/shared/files", r.handleToolsSharedFiles)
	r.mux.HandleFunc("/api/tools/shared/upload", r.handleToolsSharedUpload)
	r.mux.HandleFunc("/api/tools/shared/zip", r.handleToolsSharedZip)
	r.mux.HandleFunc("/api/tools/shared/file", r.handleToolsSharedFile)
	r.mux.HandleFunc("/api/tools/shared/preview", r.handleToolsSharedPreview)
	r.mux.HandleFunc("/api/tools/shared/delete", r.handleToolsSharedDelete)
	r.mux.HandleFunc("/api/tools/pdf/docs", r.handleToolsPDFDocs)
	r.mux.HandleFunc("/api/tools/pdf/upload", r.handleToolsPDFUpload)
	r.mux.HandleFunc("/api/tools/pdf/import-shared", r.handleToolsPDFImportShared)
	r.mux.HandleFunc("/api/tools/pdf/sample", r.handleToolsPDFSample)
	r.mux.HandleFunc("/api/tools/pdf/delete", r.handleToolsPDFDelete)
	r.mux.HandleFunc("/api/tools/pdf/render", r.handleToolsPDFRender)
	r.mux.HandleFunc("/api/tools/pdf/download", r.handleToolsPDFDownload)
	r.mux.HandleFunc("/api/tools/pdf/save-shared", r.handleToolsPDFSaveShared)
	r.mux.HandleFunc("/api/tools/pdf/arrange", r.handleToolsPDFArrange)
	r.mux.HandleFunc("/api/tools/pdf/split", r.handleToolsPDFSplit)
	r.mux.HandleFunc("/api/tools/pdf/watermark", r.handleToolsPDFWatermark)
	r.mux.HandleFunc("/api/tools/pdf/optimize", r.handleToolsPDFOptimize)
	r.mux.HandleFunc("/api/tools/pdf/security", r.handleToolsPDFSecurity)
	r.mux.HandleFunc("/api/tools/pdf/text", r.handleToolsPDFText)
	r.mux.HandleFunc("/api/tools/pdf/export-images", r.handleToolsPDFExportImages)
	r.mux.HandleFunc("/api/tools/pdf/images-to-pdf", r.handleToolsPDFImagesToPDF)
	r.mux.HandleFunc("/api/tools/speed", r.handleToolsSpeed)
	r.mux.HandleFunc("/api/tools/webshell", r.handleToolsWebShell)
	r.mux.HandleFunc(davPrefix, r.handleWebDAV)
	r.mux.HandleFunc(davPrefix+"/", r.handleWebDAV)

	// MEGA 客户端接口 (第 10.2 节)
	r.mux.HandleFunc("/api/mega/", r.handleMega)
	r.mux.HandleFunc("/api/downloads/", r.handleDownloads)
	r.mux.HandleFunc("/api/downloads/manga/", r.handleJM)
	r.mux.HandleFunc("/api/downloads/bt/", r.handleBTManga)
	r.mux.HandleFunc("/api/feed/", r.handleFeed)

	// Legacy primary-only paths cannot safely host game scripts in the UI origin.
	r.mux.HandleFunc("/standalone_games/", func(w http.ResponseWriter, req *http.Request) {
		http.Error(w, "open games through the indexed web entry", http.StatusGone)
	})

	// 实验室接口
	r.mux.HandleFunc("/api/weblab/rubiks/solve", r.handleWebLabRubiksSolve)

	// 嵌入式 Web 根路由静态文件
	r.mux.Handle("/", web.Handler())
}

// --- 鉴权与媒体库 ---

func (r *Router) handleAuthStatus(w http.ResponseWriter, req *http.Request) {
	user := auth.UserFromContext(req.Context())
	hasAdmin, err := r.authDB.HasAdmin()
	if err != nil {
		http.Error(w, "authentication store unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"logged_in":      user.ID > 0,
		"user":           user,
		"has_admin":      hasAdmin,
		"authentication": auth.AuthenticationMethod(req.Context()),
	})
}

func (r *Router) handleAuthSetup(w http.ResponseWriter, req *http.Request) {
	if !auth.IsTrustedLocalFromContext(req.Context()) {
		http.Error(w, "administrator setup requires trusted local client", http.StatusForbidden)
		return
	}
	if req.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	hasAdmin, _ := r.authDB.HasAdmin()
	if hasAdmin {
		http.Error(w, "admin already exists", http.StatusForbidden)
		return
	}

	var payload struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(req.Body).Decode(&payload); err != nil || payload.Username == "" || payload.Password == "" {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	user, err := r.authDB.CreateInitialAdmin(payload.Username, payload.Password)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	token, err := auth.GenerateSecureToken()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	timeout := r.authDB.SessionIdleTimeout()
	if err := r.authDB.CreateSession(user.ID, token, timeout); err != nil {
		http.Error(w, "failed to create session", http.StatusInternalServerError)
		return
	}

	auth.SetSessionCookie(w, req, token, time.Now().UTC().Add(timeout))

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status": "ok",
		"token":  token,
		"user":   user,
	})
}

func (r *Router) handleAuthLogin(w http.ResponseWriter, req *http.Request) {
	if req.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var payload struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	user, err := r.authDB.Authenticate(req.RemoteAddr, payload.Username, payload.Password)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
		return
	}

	token, err := auth.GenerateSecureToken()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	timeout := r.authDB.SessionIdleTimeout()
	if err := r.authDB.CreateVerifiedSession(req.Context(), user, token, timeout); err != nil {
		http.Error(w, "failed to create session", http.StatusInternalServerError)
		return
	}

	if cookie, err := req.Cookie(auth.DeviceCookie); err == nil && len(cookie.Value) == 64 {
		if err = r.authDB.RevokeCredential(req.Context(), "", auth.HashToken(cookie.Value)); err != nil {
			http.Error(w, "device credential cleanup failed", 503)
			return
		}
		r.webGames.revokeCredential(auth.HashToken(cookie.Value))
	}
	clearDeviceCookie(w, req)
	auth.SetSessionCookie(w, req, token, time.Now().UTC().Add(timeout))

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status": "ok",
		"token":  token,
		"user":   user,
	})
}

func (r *Router) handleLibraryList(w http.ResponseWriter, req *http.Request) {
	libs := r.libMgr.ListLibraries()
	primary := r.libMgr.GetPrimary()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"libraries": libs,
		"primary":   primary,
	})
}

// --- 画廊模块 ---

func (r *Router) handleGalleryList(w http.ResponseWriter, req *http.Request) {
	if !r.checkSectionAccess(w, req, "gallery", auth.TargetAll) {
		return
	}

	r.listGalleryLibraries(w, req)
}

func (r *Router) handleGalleryThumbnail(w http.ResponseWriter, req *http.Request) {
	photoID := req.URL.Query().Get("id")
	primary := r.galleryLibrary(w, req)
	if primary == nil {
		return
	}
	if photoID == "" || len(photoID) > 256 {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	collDir, ok := r.galleryCollectionFor(w, req, primary, req.URL.Query().Get("collection"))
	if !ok {
		return
	}
	metaDB, err := r.getMetaDBAt(collDir)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}

	thumb, err := metaDB.GetThumbnail(photoID)
	if errors.Is(err, gallery.ErrImageCapacity) {
		http.Error(w, "thumbnail exceeds read capacity", 413)
		return
	}
	if err != nil || len(thumb) == 0 {
		http.Error(w, "thumbnail not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", http.DetectContentType(thumb))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// 照片 ID 是内容哈希，内容不变，可长期缓存。
	w.Header().Set("Cache-Control", "private, max-age=2592000, immutable")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(thumb)
}

func (r *Router) handleGalleryOriginal(w http.ResponseWriter, req *http.Request) {
	photoID := req.URL.Query().Get("id")
	primary := r.galleryLibrary(w, req)
	if primary == nil {
		return
	}
	if photoID == "" || len(photoID) > 256 {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	key := req.URL.Query().Get("collection")
	collDir, ok := r.galleryCollectionFor(w, req, primary, key)
	if !ok {
		return
	}
	metaDB, err := r.getMetaDBAt(collDir)
	if err != nil {
		http.Error(w, "gallery index unavailable", 503)
		return
	}
	photo, err := metaDB.GetPhoto(photoID)
	if err != nil || photo == nil {
		http.Error(w, "photo not found", 404)
		return
	}
	// The index owns the volume mapping. A query parameter cannot select arbitrary DBs.
	if vol := req.URL.Query().Get("vol"); vol != "" && vol != photo.Volume {
		http.Error(w, "incorrect photo volume", 400)
		return
	}
	sub := "originals/" + photo.Volume
	if key != "" {
		sub = key + "/" + sub
	}
	if _, err := r.moduleDirectory(primary.RootPath, "media_library/gallery", sub); err != nil {
		http.Error(w, "original storage boundary invalid", 503)
		return
	}
	data, err := gallery.ReadOriginalDirect(filepath.Join(collDir, "originals"), photo.Volume, photoID)
	if errors.Is(err, gallery.ErrImageCapacity) {
		http.Error(w, "original exceeds read capacity", 413)
		return
	}
	if err != nil || len(data) == 0 {
		http.Error(w, "original image not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", http.DetectContentType(data))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=2592000, immutable")
	if req.URL.Query().Get("download") == "1" {
		name := filepath.Base(photo.Filename)
		if name == "." || name == "/" || name == "" {
			name = photoID
		}
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// handleGalleryTrash 相册目前只读（原图分卷不允许写入，缩略图库随原图变化），拒绝软删除。
func (r *Router) handleGalleryTrash(w http.ResponseWriter, req *http.Request) {
	http.Error(w, "gallery is read-only", http.StatusForbidden)
}

// --- 短视频与图集 ---

// --- 文本 ---

func (r *Router) handleTextList(w http.ResponseWriter, req *http.Request) {
	if !r.checkSectionAccess(w, req, "text", auth.TargetAll) {
		return
	}

	r.listTextLibraries(w, req)
}

func (r *Router) handleTextChunk(w http.ResponseWriter, req *http.Request) {
	relPath := req.URL.Query().Get("path")
	if !r.allowPath(w, req, relPath) {
		return
	}
	startLine, limit := 1, 100
	byteOffset := int64(-1)
	var err error
	if value := req.URL.Query().Get("start"); value != "" {
		startLine, err = strconv.Atoi(value)
		if err != nil {
			http.Error(w, "invalid start line", 400)
			return
		}
	}
	if value := req.URL.Query().Get("limit"); value != "" {
		limit, err = strconv.Atoi(value)
		if err != nil {
			http.Error(w, "invalid chunk limit", 400)
			return
		}
	}
	if value := req.URL.Query().Get("offset"); value != "" {
		byteOffset, err = strconv.ParseInt(value, 10, 64)
		if err != nil || byteOffset < 0 {
			http.Error(w, "invalid byte offset", 400)
			return
		}
	}

	fullPath, err := r.libMgr.ResolveCategoryPath(relPath, "media_library/docs", "media_library/novels")
	if err != nil {
		http.Error(w, "file not found in library", http.StatusNotFound)
		return
	}

	res, err := text.ReadTextChunkContext(req.Context(), fullPath, startLine, limit, byteOffset)
	if err != nil {
		if errors.Is(err, text.ErrBounds) {
			http.Error(w, "invalid chunk bounds", 400)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// --- 音频 ---

func (r *Router) handleAudioAlbums(w http.ResponseWriter, req *http.Request) {
	if !r.checkSectionAccess(w, req, "audio", auth.TargetAll) {
		return
	}
	r.listAudioLibraries(w, req)
}

func (r *Router) handleAudioAlbum(w http.ResponseWriter, req *http.Request) {
	relPath := req.URL.Query().Get("path")
	if !r.allowPath(w, req, relPath) {
		return
	}
	fullPath, err := r.libMgr.ResolveCategoryPath(relPath, "media_library/audio")
	if err != nil {
		http.Error(w, "directory not found", http.StatusNotFound)
		return
	}

	album, err := scanAudioDir(relPath, fullPath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	limit, offset, err := pageBounds(req)
	if err != nil {
		http.Error(w, "invalid page bounds", 400)
		return
	}
	if offset >= len(album.Tracks) {
		album.Tracks = []*audio.Track{}
	} else {
		album.Tracks = album.Tracks[offset : offset+min(limit, len(album.Tracks)-offset)]
	}
	album.ID = relPath
	if album.CoverPath != "" {
		album.CoverPath = strings.TrimSuffix(relPath, "/") + "/" + album.CoverPath
	}
	for _, track := range album.Tracks {
		track.RelPath = strings.TrimSuffix(relPath, "/") + "/" + track.Filename
	}
	writeJSON(w, http.StatusOK, album)
}

func (r *Router) handleAudioStream(w http.ResponseWriter, req *http.Request) {
	relPath := req.URL.Query().Get("path")
	if !r.allowPath(w, req, relPath) {
		return
	}
	fullPath, err := r.libMgr.ResolveCategoryPath(relPath, "media_library/audio")
	if err != nil {
		http.Error(w, "file not found", http.StatusNotFound)
		return
	}
	if !audio.SupportedExtensions[strings.ToLower(filepath.Ext(fullPath))] {
		http.Error(w, "unsupported media format", http.StatusBadRequest)
		return
	}
	info, err := os.Lstat(fullPath)
	if err != nil || !info.Mode().IsRegular() {
		http.Error(w, "audio file unavailable", 404)
		return
	}
	if strings.EqualFold(filepath.Ext(fullPath), ".opus") { // 系统 MIME 表常没有 .opus
		w.Header().Set("Content-Type", "audio/ogg; codecs=opus")
	}
	http.ServeFile(w, req, fullPath)
}

func (r *Router) handleAudioProgress(w http.ResponseWriter, req *http.Request) {
	user := auth.UserFromContext(req.Context())
	if r.progressDB == nil {
		http.Error(w, "progress store unavailable", 503)
		return
	}
	if req.Method != http.MethodGet && req.Method != http.MethodPost {
		http.Error(w, "method not allowed", 405)
		return
	}
	var p struct {
		AudioID  string  `json:"audio_id"`
		Offset   float64 `json:"offset"`
		Duration float64 `json:"duration"`
	}
	p.AudioID = req.URL.Query().Get("audio_id")
	if req.Method == http.MethodPost {
		if err := json.NewDecoder(req.Body).Decode(&p); err != nil {
			http.Error(w, "bad request", 400)
			return
		}
	}
	if !r.allowPath(w, req, p.AudioID) {
		return
	}
	physical, err := r.libMgr.ResolveCategoryPath(p.AudioID, "media_library/audio")
	if err != nil || len(p.AudioID) > 4096 || !audio.SupportedExtensions[strings.ToLower(filepath.Ext(physical))] {
		http.Error(w, "invalid audio identity", 400)
		return
	}
	info, err := os.Lstat(physical)
	if err != nil || !info.Mode().IsRegular() {
		http.Error(w, "audio file unavailable", 404)
		return
	}
	if req.Method == http.MethodGet {
		if user.ID <= 0 {
			writeJSON(w, 200, map[string]float64{"offset": 0})
			return
		}
		offset, err := r.progressDB.GetProgress(user.ID, p.AudioID)
		if err != nil {
			http.Error(w, "read progress failed", 503)
			return
		}
		writeJSON(w, 200, map[string]float64{"offset": offset})
		return
	}
	if user.ID <= 0 {
		http.Error(w, "login required to save progress", 403)
		return
	}
	if err := r.progressDB.SaveProgress(user.ID, p.AudioID, p.Offset, p.Duration); err != nil {
		if errors.Is(err, audio.ErrInvalidProgress) {
			http.Error(w, "invalid progress", 400)
		} else {
			http.Error(w, "progress storage unavailable", 503)
		}
		return
	}
	writeJSON(w, 200, map[string]string{"status": "ok"})
}

// --- 漫画 ---

func (r *Router) handleMangaList(w http.ResponseWriter, req *http.Request) {
	if !r.checkSectionAccess(w, req, "manga", auth.TargetAll) {
		return
	}

	r.listMangaLibraries(w, req)
}

func (r *Router) handleMangaPages(w http.ResponseWriter, req *http.Request) {
	relPath := req.URL.Query().Get("path")
	fullPath, err := r.libMgr.ResolveCategoryPath(relPath, "media_library/manga")
	if err != nil {
		http.Error(w, "cbz not found", http.StatusNotFound)
		return
	}
	lease, err := r.mangaReaders.Acquire(req.Context(), fullPath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer releaseMangaReader(lease)
	reader := lease.Reader

	entries := reader.ListImageEntries()
	for i, entry := range entries {
		entries[i] = manga.EncodeEntry(entry)
	}
	writeJSON(w, http.StatusOK, entries)
}

func (r *Router) handleMangaCover(w http.ResponseWriter, req *http.Request) {
	relPath := req.URL.Query().Get("path")
	logical, lib, identityErr := r.mangaIdentity(relPath)
	if identityErr != nil {
		http.Error(w, "book unavailable", 404)
		return
	}
	_, customCover, coverErr := r.indexedMangaCover(req, logical, lib)
	if coverErr != nil {
		http.Error(w, "book index unavailable", 503)
		return
	}
	fullPath, err := r.libMgr.ResolveCategoryPath(relPath, "media_library/manga")
	if err != nil {
		http.Error(w, "cbz not found", http.StatusNotFound)
		return
	}
	lease, err := r.mangaReaders.Acquire(req.Context(), fullPath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer releaseMangaReader(lease)
	reader := lease.Reader

	coverBytes, err := reader.ReadCoverContext(req.Context(), customCover)
	if err != nil {
		http.Error(w, "cover not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", http.DetectContentType(coverBytes))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(coverBytes)
}

func (r *Router) handleMangaPage(w http.ResponseWriter, req *http.Request) {
	relPath := req.URL.Query().Get("path")
	entry, entryErr := manga.DecodeEntry(req.URL.Query().Get("entry"))
	if entryErr != nil {
		http.Error(w, "invalid page key", 400)
		return
	}
	fullPath, err := r.libMgr.ResolveCategoryPath(relPath, "media_library/manga")
	if err != nil {
		http.Error(w, "cbz not found", http.StatusNotFound)
		return
	}
	lease, err := r.mangaReaders.Acquire(req.Context(), fullPath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer releaseMangaReader(lease)
	reader := lease.Reader
	if expected := req.URL.Query().Get("version"); expected != "" {
		version, err := reader.Version()
		if err != nil || version != expected {
			http.Error(w, "book changed; reopen before reading", 409)
			return
		}
	}

	if !manga.ImageExtensions[strings.ToLower(filepath.Ext(entry))] {
		http.Error(w, "unsupported page format", 400)
		return
	}
	data, err := reader.ReadEntryContext(req.Context(), entry)
	if err != nil {
		http.Error(w, "page not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", http.DetectContentType(data))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// --- 游戏专区 ---

func (r *Router) handleGamesList(w http.ResponseWriter, req *http.Request) {
	if req.Method != http.MethodGet {
		http.Error(w, "method not allowed", 405)
		return
	}
	if !r.checkSectionAccess(w, req, "games", auth.TargetAll) {
		return
	}
	r.handleGameList(w, req)
}

// --- 任务调试台 ---

func (r *Router) handleTasksRun(w http.ResponseWriter, req *http.Request) {
	if !r.runtimeMu.TryRLock() {
		http.Error(w, "game indexing is busy", 409)
		return
	}
	defer r.runtimeMu.RUnlock()
	if auth.IsWANFromContext(req.Context()) {
		http.Error(w, "forbidden: host-level operation blocked from WAN", http.StatusForbidden)
		return
	}
	user := auth.UserFromContext(req.Context())
	if user.Role != auth.RoleAdmin {
		http.Error(w, "forbidden: admin required", http.StatusForbidden)
		return
	}

	if req.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	r.runRegisteredTask(w, req)
}

func (r *Router) handleTasksStop(w http.ResponseWriter, req *http.Request) {
	if auth.IsWANFromContext(req.Context()) {
		http.Error(w, "forbidden: host-level operation blocked from WAN", http.StatusForbidden)
		return
	}
	user := auth.UserFromContext(req.Context())
	if user.Role != auth.RoleAdmin {
		http.Error(w, "forbidden: admin required", http.StatusForbidden)
		return
	}

	if req.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var p struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(req.Body).Decode(&p); err != nil || p.ID == "" {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	if err := r.taskMgr.StopTask(p.ID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "stop_requested"})
}

func (r *Router) handleTasksLogs(w http.ResponseWriter, req *http.Request) {
	taskID := req.URL.Query().Get("id")
	task := r.taskMgr.GetTask(taskID)
	if task == nil {
		http.Error(w, "task not found", http.StatusNotFound)
		return
	}

	r.streamTaskLogs(w, req, task)
}

// --- 权限管理 ---

func (r *Router) handleAdminPermissions(w http.ResponseWriter, req *http.Request) {
	user := auth.UserFromContext(req.Context())
	if user.Role != auth.RoleAdmin {
		http.Error(w, "forbidden: admin required", http.StatusForbidden)
		return
	}

	switch req.Method {
	case http.MethodGet:
		matrix, err := r.authDB.ListSectionPermissions()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, matrix)
	case http.MethodPost:
		var p struct {
			SectionID     string `json:"section_id"`
			RequiredLevel int    `json:"required_level"`
		}
		if err := json.NewDecoder(req.Body).Decode(&p); err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		if err := r.authDB.SetSectionRequiredLevel(p.SectionID, p.RequiredLevel); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (r *Router) handleAdminUsers(w http.ResponseWriter, req *http.Request) {
	user := auth.UserFromContext(req.Context())
	if user.Role != auth.RoleAdmin {
		http.Error(w, "forbidden: admin required", http.StatusForbidden)
		return
	}

	switch req.Method {
	case http.MethodGet:
		limit, offset, err := pageBounds(req)
		if err != nil {
			http.Error(w, "invalid account page", 400)
			return
		}
		users, err := r.authDB.ListUsersPage(req.Context(), limit+1, offset)
		if err != nil {
			accountError(w, err)
			return
		}
		more := len(users) > limit
		if more {
			users = users[:limit]
		}
		w.Header().Set("X-Has-More", strconv.FormatBool(more))
		writeJSON(w, 200, users)
	case http.MethodPost:
		var p struct {
			UserID int64 `json:"user_id"`
			Level  int   `json:"level"`
		}
		if err := json.NewDecoder(req.Body).Decode(&p); err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		if err := r.authDB.UpdateUserLevel(p.UserID, p.Level); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		r.webGames.revokeUser(p.UserID)
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

// --- 局域网小工具 ---

func (r *Router) checkSectionAccess(w http.ResponseWriter, req *http.Request, sectionID string, target auth.TargetFilter) bool {
	user := auth.UserFromContext(req.Context())
	clientTarget := auth.ClientFromContext(req.Context())
	reqLvl, err := r.authDB.GetSectionRequiredLevel(sectionID)
	if err != nil {
		http.Error(w, "permission lookup failed", http.StatusServiceUnavailable)
		return false
	}
	if !auth.CheckAccess(user.Level, reqLvl, target, clientTarget) {
		http.Error(w, "forbidden: insufficient permission level or target mismatch", http.StatusForbidden)
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

// userCacheDir 返回 omniHub 的缓存目录（Linux: ~/.cache/omnihub）。
func userCacheDir() string {
	if dir, err := os.UserCacheDir(); err == nil {
		return filepath.Join(dir, "omnihub")
	}
	return filepath.Join(os.TempDir(), "omnihub-cache")
}
