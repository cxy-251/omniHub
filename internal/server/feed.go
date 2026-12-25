package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"math/rand/v2"
	"net/http"
	"os"
	"path/filepath"
	"runtime/debug"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"omnihub/internal/auth"
	"omnihub/internal/feed"
	"omnihub/internal/gallery"
	"omnihub/internal/library"
	"omnihub/internal/platform"
	"omnihub/internal/shortvideo"
)

// 推荐、点赞、行为记录、固定分组、回收站、多联放映序列：短视频与相册共用的接口 /api/feed/{domain}/...
// 每种内容只实现 feedSource：列出全部条目（带特征标签）、把一页条目渲染成 JSON、移到回收站。
//
// 频道 channel：recommend 推荐 | liked 我的点赞 | hidden 回收站 | group:<分组> | tag:<标签> | 空 = 全部（时间倒序）。
// 筛选：portrait=1 只要竖屏（多联放映），kind=<类型>（短视频的 video / album）。

type feedSource interface {
	// snapshotKey 标识当前数据版本（数据库文件修改时间等），变化时重建条目列表。
	snapshotKey(req *http.Request) (string, error)
	items(req *http.Request) (*feed.Catalog, error)
	render(req *http.Request, items []feed.Item, liked map[string]bool) (any, error)
	groups(req *http.Request, cat *feed.Catalog, allowed func(*feed.Item) bool) any
	trash(req *http.Request, it feed.Item) error
}

type feedSnapshot struct {
	key  string
	cat  *feed.Catalog
	used time.Time
}

type feedOrder struct {
	key   string
	order []int32 // 10 万条用 int32 存，比 int 省一半
}

type feedState struct {
	mu        sync.Mutex
	snapshots map[string]*feedSnapshot // domain → 条目列表
	building  map[string]bool          // 正在后台重建的 domain
	orders    []feedOrder              // 最近的排序结果（翻页、多联放映取片时复用）
}

func (r *Router) feedSources() map[string]feedSource {
	return map[string]feedSource{"shortvideo": svFeed{r}, "gallery": galleryFeed{r}}
}

// snapshot 返回某类内容的全部条目；一小时没人用就释放（相册 10 万条约十几 MB）。
// 索引变了（后台探测编码、生成缩略图时每秒都在写 index.db）时先用旧的，同时在后台重建一份：
// 手机上建一次 10 万条要 8 秒左右，以前每个请求都重建，打开短视频页要等很久。只有还没有任何条目表时才当场建。
func (r *Router) feedSnapshot(req *http.Request, domain string, src feedSource) (*feedSnapshot, error) {
	key, err := src.snapshotKey(req)
	if err != nil {
		return nil, err
	}
	r.feed.mu.Lock()
	if r.feed.snapshots == nil {
		r.feed.snapshots, r.feed.building = map[string]*feedSnapshot{}, map[string]bool{}
	}
	for d, s := range r.feed.snapshots {
		if time.Since(s.used) > time.Hour {
			delete(r.feed.snapshots, d)
		}
	}
	if s := r.feed.snapshots[domain]; s != nil {
		s.used = time.Now()
		if s.key != key && !r.feed.building[domain] {
			r.feed.building[domain] = true
			go r.rebuildFeedSnapshot(req.WithContext(context.WithoutCancel(req.Context())), domain, src)
		}
		r.feed.mu.Unlock()
		return s, nil
	}
	r.feed.mu.Unlock()
	return r.buildFeedSnapshot(req, domain, src, key)
}

func (r *Router) buildFeedSnapshot(req *http.Request, domain string, src feedSource, key string) (*feedSnapshot, error) {
	cat, err := src.items(req)
	if err != nil {
		return nil, err
	}
	s := &feedSnapshot{key: key, cat: cat, used: time.Now()}
	// 建列表时的临时内存（数据库查询结果等）立即还给系统，常驻的只有紧凑的条目表。
	debug.FreeOSMemory()
	r.feed.mu.Lock()
	r.feed.snapshots[domain] = s
	r.feed.mu.Unlock()
	return s, nil
}

func (r *Router) rebuildFeedSnapshot(req *http.Request, domain string, src feedSource) {
	defer func() {
		r.feed.mu.Lock()
		r.feed.building[domain] = false
		r.feed.mu.Unlock()
	}()
	key, err := src.snapshotKey(req)
	if err == nil {
		_, err = r.buildFeedSnapshot(req, domain, src, key)
	}
	if err != nil {
		log.Printf("feed %s: rebuild: %v", domain, err)
	}
}

// prewarmFeeds 在服务启动后先把短视频、相册的条目表建好，第一次打开页面不用等。
func (r *Router) prewarmFeeds(ctx context.Context) {
	select {
	case <-ctx.Done():
		return
	case <-time.After(20 * time.Second):
	}
	for domain, src := range r.feedSources() {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, "/api/feed/"+domain+"/items", nil)
		if err != nil {
			continue
		}
		if _, err := r.feedSnapshot(req, domain, src); err != nil && ctx.Err() == nil {
			log.Printf("feed %s: prewarm: %v", domain, err)
		}
	}
}

type feedQuery struct {
	channel  string
	scope    string // 只看某个平台：tag:platform:<平台>；空表示全部。推荐、点赞、博主、回收站都按它过滤
	seed     int64
	portrait bool
	kind     string
	shuffle  bool
	codecs   string // 逗号分隔；非空时只要这些编码（网页端：浏览器能播的），未探测编码的排除
}

func parseFeedQuery(req *http.Request) feedQuery {
	q := req.URL.Query()
	seed, _ := strconv.ParseInt(q.Get("seed"), 10, 64)
	codecs := q.Get("codecs")
	if len(codecs) > 200 {
		codecs = codecs[:200]
	}
	scope := q.Get("scope")
	if !strings.HasPrefix(scope, "tag:platform:") || len(scope) > 200 {
		scope = ""
	}
	return feedQuery{channel: q.Get("channel"), scope: scope, seed: seed, portrait: q.Get("portrait") == "1", kind: q.Get("kind"), shuffle: q.Get("order") == "shuffle", codecs: codecs}
}

// feedDenied 返回当前账号等级不够的子分类标签。条目带 perm:<子分类> 标签（短视频是 shortvideo/<平台>，
// 相册图库是 gallery/<图库>），见各 items；目录列表是所有人共用的，按账号在这里筛。
func (r *Router) feedDenied(req *http.Request, cat *feed.Catalog) ([]int32, error) {
	access, err := r.accessFor(req)
	if err != nil {
		return nil, err
	}
	var out []int32
	for i, name := range cat.Names {
		if sub, ok := strings.CutPrefix(name, "perm:"); ok {
			section, _, _ := strings.Cut(sub, "/")
			if !access.allowsSub(section, sub) {
				out = append(out, int32(i))
			}
		}
	}
	return out, nil
}

// feedOrderFor 返回频道里的条目顺序（snapshot.items 的下标）。推荐结果按种子缓存，翻页时顺序不变。
// denied 是当前账号看不了的子分类标签（feedDenied），这些条目在哪个频道都不出现。
func (r *Router) feedOrderFor(req *http.Request, domain string, snap *feedSnapshot, q feedQuery, denied []int32) ([]int32, error) {
	ctx := req.Context()
	user := auth.UserFromContext(ctx)
	cacheKey := fmt.Sprintf("%d|%s|%s|%s|%s|%d|%t|%s|%t|%s|%v|%d", user.ID, domain, snap.key, q.channel, q.scope, q.seed, q.portrait, q.kind, q.shuffle, q.codecs, denied, len(r.markedNSFW()))
	r.feed.mu.Lock()
	for _, o := range r.feed.orders {
		if o.key == cacheKey {
			r.feed.mu.Unlock()
			return o.order, nil
		}
	}
	r.feed.mu.Unlock()

	hidden, err := r.userState.Hidden(ctx, domain)
	if err != nil {
		return nil, err
	}
	cat := snap.cat
	kindTag := cat.Lookup("kind:" + q.kind)
	var codecTags []int32
	if q.codecs != "" {
		for _, c := range strings.Split(q.codecs, ",") {
			codecTags = append(codecTags, cat.Lookup("codec:"+strings.TrimSpace(c)))
		}
	}
	videoTag := cat.Lookup("kind:video")
	scopeTag := cat.Lookup(strings.TrimPrefix(q.scope, "tag:"))
	inScope := func(it *feed.Item) bool { return (q.scope == "" || cat.HasTag(it, scopeTag)) && !hasAnyTag(cat, it, denied) }
	group, byGroup := strings.CutPrefix(q.channel, "group:")
	tag, byTag := strings.CutPrefix(q.channel, "tag:")
	if strings.HasPrefix(group, "sub:") { // 相册的成员/子目录标签：按标签筛（照片的 Group 字段存色系）
		tag, byTag, byGroup = group, true, false
	}
	groupID, tagID := cat.Lookup(group), cat.Lookup(tag)
	// 标了 NSFW 的相册图库或短视频平台（如 X）只在只看这个平台、或选中它的频道/博主时出现
	var nsfwPlatforms []int32
	marks := r.markedNSFW()
	for i, name := range cat.Names {
		if p, ok := strings.CutPrefix(name, "nsfw:"); ok &&
			q.scope != "tag:platform:"+p && !(byTag && tag == "platform:"+p) {
			nsfwPlatforms = append(nsfwPlatforms, int32(i))
		}
		if p, ok := strings.CutPrefix(name, "perm:shortvideo/"); ok && marks["shortvideo/"+p] &&
			q.scope != "tag:platform:"+p && !(byGroup && strings.HasPrefix(group, p+"/")) {
			nsfwPlatforms = append(nsfwPlatforms, int32(i))
		}
	}
	keep := func(it *feed.Item) bool {
		if !inScope(it) {
			return false
		}
		if hasAnyTag(cat, it, nsfwPlatforms) {
			return false
		}
		// 编码过滤只针对视频（图集没有编码）；未探测编码的视频也排除。
		if len(codecTags) > 0 && cat.HasTag(it, videoTag) && !hasAnyTag(cat, it, codecTags) {
			return false
		}
		if q.portrait && it.Ratio > 0 && it.Ratio <= 1000 { // 竖屏：高大于宽（方形也排除）
			return false
		}
		if q.kind != "" && !cat.HasTag(it, kindTag) {
			return false
		}
		return true
	}
	var order []int
	switch {
	case q.channel == "hidden":
		for i := range cat.Items {
			if _, ok := hidden[cat.Items[i].ID]; ok && inScope(&cat.Items[i]) {
				order = append(order, i)
			}
		}
	case q.channel == "liked":
		likes, err := r.userState.Likes(ctx, user.ID, domain)
		if err != nil {
			return nil, err
		}
		liked := map[string]bool{}
		for _, id := range likes {
			liked[id] = true
		}
		// 按点赞先后（最近的在前）。
		pos := map[string]int{}
		for k, id := range likes {
			pos[id] = k
		}
		for i := range cat.Items {
			it := &cat.Items[i]
			if _, h := hidden[it.ID]; liked[it.ID] && !h && keep(it) {
				order = append(order, i)
			}
		}
		sort.Slice(order, func(a, b int) bool { return pos[cat.Items[order[a]].ID] < pos[cat.Items[order[b]].ID] })
	default:
		for i := range cat.Items {
			it := &cat.Items[i]
			if _, h := hidden[it.ID]; h || !keep(it) {
				continue
			}
			if (byGroup && it.Group != groupID) || (byTag && !cat.HasTag(it, tagID)) {
				continue
			}
			order = append(order, i)
		}
		if q.channel == "recommend" {
			sig, err := r.feedSignals(ctx, user.ID, domain)
			if err != nil {
				return nil, err
			}
			order = feed.Rank(cat, order, sig, q.seed, time.Now())
			// 排序的临时数组（10 万条约几 MB）用完就还给系统；只在换种子时发生，耗时几十毫秒。
			defer debug.FreeOSMemory()
		}
	}
	if q.shuffle && q.channel != "recommend" {
		rng := rand.New(rand.NewPCG(uint64(q.seed), 0x5eed))
		rng.Shuffle(len(order), func(a, b int) { order[a], order[b] = order[b], order[a] })
	}
	compact := make([]int32, len(order))
	for k, i := range order {
		compact[k] = int32(i)
	}
	r.feed.mu.Lock()
	r.feed.orders = append(r.feed.orders, feedOrder{cacheKey, compact})
	if len(r.feed.orders) > 8 {
		r.feed.orders = r.feed.orders[1:]
	}
	r.feed.mu.Unlock()
	return compact, nil
}

func (r *Router) feedSignals(ctx context.Context, userID int64, domain string) (feed.Signals, error) {
	s := feed.Signals{Liked: map[string]bool{}, Seen: map[string]feed.Seen{}, Pinned: map[string]bool{}}
	var err error
	if s.Profile, err = r.userState.Profile(ctx, userID, domain); err != nil {
		return s, err
	}
	likes, err := r.userState.Likes(ctx, userID, domain)
	if err != nil {
		return s, err
	}
	for _, id := range likes {
		s.Liked[id] = true
	}
	seen, err := r.userState.SeenItems(ctx, userID, domain)
	if err != nil {
		return s, err
	}
	for id, v := range seen {
		s.Seen[id] = feed.Seen{Count: int(v[0]), Last: v[1]}
	}
	pins, err := r.userState.Pins(ctx, userID, domain)
	if err != nil {
		return s, err
	}
	for _, g := range pins {
		s.Pinned[g] = true
	}
	return s, nil
}

func (r *Router) likedSet(ctx context.Context, domain string) map[string]bool {
	out := map[string]bool{}
	if likes, err := r.userState.Likes(ctx, auth.UserFromContext(ctx).ID, domain); err == nil {
		for _, id := range likes {
			out[id] = true
		}
	}
	return out
}

// 行为对偏好的影响（加到条目的每个特征标签上）。
var feedDeltas = map[string]float64{"complete": 1, "dwell": 0.3, "skip": -0.6, "like": 3, "unlike": -3, "trash": -3}

// handleFeed 处理 /api/feed/{domain}/{action}。
func (r *Router) handleFeed(w http.ResponseWriter, req *http.Request) {
	rest := strings.TrimPrefix(req.URL.Path, "/api/feed/")
	domain, action, _ := strings.Cut(rest, "/")
	src := r.feedSources()[domain]
	if src == nil {
		http.NotFound(w, req)
		return
	}
	section := map[string]string{"shortvideo": "shortvideo", "gallery": "gallery"}[domain]
	if !r.checkSectionAccess(w, req, section, auth.TargetAll) {
		return
	}
	snap, err := r.feedSnapshot(req, domain, src)
	if err != nil {
		http.Error(w, "index unavailable: "+err.Error(), http.StatusServiceUnavailable)
		return
	}
	denied, err := r.feedDenied(req, snap.cat)
	if err != nil {
		http.Error(w, "permission store unavailable", http.StatusServiceUnavailable)
		return
	}
	allowed := func(it *feed.Item) bool { return !hasAnyTag(snap.cat, it, denied) }
	ctx := req.Context()
	user := auth.UserFromContext(ctx)
	switch action {
	case "items", "ratios", "sequence":
		q := parseFeedQuery(req)
		if q.channel == "hidden" && (user.Role != auth.RoleAdmin || auth.IsWANFromContext(ctx)) {
			http.Error(w, "admin required", http.StatusForbidden)
			return
		}
		order, err := r.feedOrderFor(req, domain, snap, q, denied)
		if err != nil {
			http.Error(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		switch action {
		case "ratios":
			ratios := make([]int32, len(order))
			for k, i := range order {
				ratios[k] = snap.cat.Items[i].Ratio
			}
			writeJSON(w, http.StatusOK, map[string]any{"ratios": ratios})
		case "items":
			limit, offset, err := pageBounds(req)
			if err != nil || limit > 200 {
				http.Error(w, "invalid page bounds", http.StatusBadRequest)
				return
			}
			w.Header().Set("X-Total-Count", strconv.Itoa(len(order)))
			page := order[min(offset, len(order)):min(offset+limit, len(order))]
			items := make([]feed.Item, len(page))
			for k, i := range page {
				items[k] = snap.cat.Items[i]
			}
			out, err := src.render(req, items, r.likedSet(ctx, domain))
			if err != nil {
				http.Error(w, err.Error(), http.StatusServiceUnavailable)
				return
			}
			writeJSON(w, http.StatusOK, out)
		case "sequence":
			// 多联放映：第 index 条（超出时取模，循环播放）。
			if len(order) == 0 {
				http.Error(w, "频道里没有内容", http.StatusNotFound)
				return
			}
			index, _ := strconv.Atoi(req.URL.Query().Get("index"))
			index = ((index % len(order)) + len(order)) % len(order)
			out, err := src.render(req, []feed.Item{snap.cat.Items[order[index]]}, r.likedSet(ctx, domain))
			if err != nil {
				http.Error(w, err.Error(), http.StatusServiceUnavailable)
				return
			}
			list, _ := out.([]any)
			if len(list) == 0 {
				http.Error(w, "item unavailable", http.StatusServiceUnavailable)
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"total": len(order), "index": index, "item": list[0]})
		}
	case "groups":
		pins, _ := r.userState.Pins(ctx, user.ID, domain)
		writeJSON(w, http.StatusOK, map[string]any{"groups": src.groups(req, snap.cat, allowed), "pins": pins})
	case "like", "event", "pin", "trash", "restore", "purge":
		if req.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var in struct {
			ID     string `json:"id"`
			Liked  bool   `json:"liked"`
			Type   string `json:"type"`
			Group  string `json:"group"`
			Pinned bool   `json:"pinned"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, req.Body, 8<<10)).Decode(&in); err != nil {
			http.Error(w, "invalid body", http.StatusBadRequest)
			return
		}
		if action == "pin" {
			if user.ID <= 0 || in.Group == "" {
				http.Error(w, "login required", http.StatusForbidden)
				return
			}
			if err := r.userState.SetPin(ctx, user.ID, domain, in.Group, in.Pinned); err != nil {
				http.Error(w, err.Error(), http.StatusServiceUnavailable)
				return
			}
			pins, _ := r.userState.Pins(ctx, user.ID, domain)
			writeJSON(w, http.StatusOK, pins)
			return
		}
		i := snap.cat.Find(in.ID)
		if i < 0 || !allowed(&snap.cat.Items[i]) {
			http.Error(w, "unknown item", http.StatusNotFound)
			return
		}
		it := snap.cat.Items[i]
		tags := snap.cat.TagNames(&it)
		switch action {
		case "like":
			if user.ID <= 0 {
				http.Error(w, "login required", http.StatusForbidden)
				return
			}
			if err := r.userState.SetLike(ctx, user.ID, domain, it.ID, in.Liked); err != nil {
				http.Error(w, err.Error(), http.StatusServiceUnavailable)
				return
			}
			delta := feedDeltas["like"]
			if !in.Liked {
				delta = feedDeltas["unlike"]
			}
			_ = r.userState.AdjustProfile(ctx, user.ID, domain, tags, delta)
			writeJSON(w, http.StatusOK, map[string]bool{"liked": in.Liked})
		case "event":
			// view：展示过（记为看过）；complete / dwell / skip：看完、停留较久、很快划走（计入偏好）。
			delta, known := feedDeltas[in.Type]
			if !known && in.Type != "view" {
				http.Error(w, "unknown event", http.StatusBadRequest)
				return
			}
			if user.ID > 0 {
				_ = r.userState.MarkSeen(ctx, user.ID, domain, it.ID)
				if known && in.Type != "like" && in.Type != "unlike" && in.Type != "trash" {
					_ = r.userState.AdjustProfile(ctx, user.ID, domain, tags, delta)
				}
			}
			writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		case "trash", "restore", "purge":
			if user.Role != auth.RoleAdmin || auth.IsWANFromContext(ctx) {
				http.Error(w, "admin required", http.StatusForbidden)
				return
			}
			if action == "restore" {
				err = r.userState.SetHidden(ctx, domain, it.ID, it.Lib, false)
			} else if action == "purge" {
				purger, ok := src.(interface {
					purge(*http.Request, feed.Item) error
				})
				if !ok {
					http.Error(w, "purge unsupported", http.StatusBadRequest)
					return
				}
				err = purger.purge(req, it)
			} else if err = src.trash(req, it); err == nil {
				_ = r.userState.AdjustProfile(ctx, user.ID, domain, tags, feedDeltas["trash"])
			}
			if err != nil {
				http.Error(w, err.Error(), http.StatusConflict)
				return
			}
			r.dropFeedOrders()
			writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		}
	default:
		http.NotFound(w, req)
	}
}

// dropFeedOrders 在条目被移走后清掉缓存的排序（序号要重新算）。
func (r *Router) dropFeedOrders() {
	r.feed.mu.Lock()
	r.feed.orders = nil
	r.feed.mu.Unlock()
}

// fileStamp 是文件的修改时间与大小（数据版本标识用）。
func fileStamp(path string) string {
	info, err := os.Stat(path)
	if err != nil {
		return "-"
	}
	return strconv.FormatInt(info.ModTime().UnixNano(), 36) + "/" + strconv.FormatInt(info.Size(), 36)
}

// --- 短视频 ---

type svFeed struct{ r *Router }

func (s svFeed) snapshotKey(req *http.Request) (string, error) {
	libs, err := s.r.onlineLibraries()
	if err != nil {
		return "", err
	}
	key := "v2:"
	for _, lib := range libs {
		dir, err := s.r.moduleDirectory(lib.RootPath, shortVideoCategory)
		if err != nil {
			continue
		}
		key += lib.ID + ":" + fileStamp(filepath.Join(dir, "index.db")) + fileStamp(filepath.Join(dir, "index.db-wal")) + "|"
	}
	return key, nil
}

func durationTag(d float64) string {
	switch {
	case d <= 0:
		return ""
	case d < 15:
		return "dur:short"
	case d < 60:
		return "dur:mid"
	default:
		return "dur:long"
	}
}

func (s svFeed) items(req *http.Request) (*feed.Catalog, error) {
	libs, err := s.r.onlineLibraries()
	if err != nil {
		return nil, err
	}
	type row struct {
		id, lib, creator string
		tags             []string
		date             int64
		ratio            int
	}
	var rows []row
	for _, lib := range libs {
		store, _, err := s.r.svStore(lib)
		if err != nil {
			continue
		}
		keys, err := store.Keys(shortvideoAll)
		if err != nil {
			return nil, err
		}
		for _, k := range keys {
			parts := strings.SplitN(k.ID, "/", 3)
			if len(parts) != 3 {
				continue
			}
			creator := parts[0] + "/" + parts[1]
			tags := []string{"creator:" + creator, "platform:" + parts[0], "kind:" + string(k.Kind), "perm:" + shortVideoPermSub(parts[0])}
			if t := durationTag(k.Duration); t != "" {
				tags = append(tags, t)
			}
			if k.Codec != "" {
				tags = append(tags, "codec:"+k.Codec)
			}
			r := row{id: k.ID, lib: lib.ID, creator: creator, tags: tags}
			if t, err := time.Parse("2006-01-02", k.Published); err == nil {
				r.date = t.Unix()
			}
			if k.Width > 0 && k.Height > 0 {
				r.ratio = k.Height * 1000 / k.Width
			}
			rows = append(rows, r)
		}
	}
	// 多个库合并后按发布时间倒序（「全部」与分组频道的默认顺序）。
	sort.SliceStable(rows, func(a, b int) bool { return rows[a].date > rows[b].date })
	cat := &feed.Catalog{Items: make([]feed.Item, 0, len(rows))}
	for _, r := range rows {
		cat.Add(r.id, r.lib, r.creator, r.tags, r.date, r.ratio)
	}
	return cat, nil
}

func (s svFeed) render(req *http.Request, items []feed.Item, liked map[string]bool) (any, error) {
	byLib := map[string][]string{}
	for _, it := range items {
		byLib[it.Lib] = append(byLib[it.Lib], it.ID)
	}
	found := map[string]svPost{}
	libs, err := s.r.onlineLibraries()
	if err != nil {
		return nil, err
	}
	for _, lib := range libs {
		ids := byLib[lib.ID]
		if len(ids) == 0 {
			continue
		}
		store, _, err := s.r.svStore(lib)
		if err != nil {
			continue
		}
		posts, err := store.PostsByID(ids)
		if err != nil {
			return nil, err
		}
		for _, p := range posts {
			found[p.ID] = svPost{Post: p, LibraryID: lib.ID, Liked: liked[p.ID]}
		}
	}
	out := make([]any, 0, len(items))
	for _, it := range items {
		if p, ok := found[it.ID]; ok {
			out = append(out, p)
		}
	}
	return out, nil
}

func (s svFeed) groups(req *http.Request, cat *feed.Catalog, allowed func(*feed.Item) bool) any {
	type group struct {
		ID       string `json:"id"`
		Label    string `json:"label"`
		Platform string `json:"platform"`
		Count    int    `json:"count"`
	}
	counts := map[string]int{}
	var ids []string
	for i := range cat.Items {
		if !allowed(&cat.Items[i]) {
			continue
		}
		g := cat.GroupName(&cat.Items[i])
		if counts[g] == 0 {
			ids = append(ids, g)
		}
		counts[g]++
	}
	sort.Strings(ids)
	out := make([]group, 0, len(ids))
	for _, id := range ids {
		platform, name, _ := strings.Cut(id, "/")
		out = append(out, group{ID: id, Label: name, Platform: platform, Count: counts[id]})
	}
	return out
}

func (s svFeed) trash(req *http.Request, it feed.Item) error {
	for _, lib := range s.r.libMgr.ListLibraries() {
		if lib.ID != it.Lib {
			continue
		}
		store, dir, err := s.r.svStore(lib)
		if err != nil {
			return err
		}
		post, ok, err := store.Post(it.ID)
		if err != nil || !ok {
			return errors.New("作品不存在")
		}
		if err := store.TrashPost(dir, post, trashFile); err != nil {
			return err
		}
		_ = s.r.userState.RemoveLikes(req.Context(), "shortvideo", it.ID)
		return nil
	}
	return errors.New("资源库不在线")
}

// --- 相册（只读）：回收站只是隐藏，不改 gallery.db ---

type galleryFeed struct{ r *Router }

var colorNames = []string{"红", "橙", "黄", "绿", "蓝", "紫", "粉", "白", "黑", "灰"}

func (g galleryFeed) snapshotKey(req *http.Request) (string, error) {
	libs, err := g.r.onlineLibraries()
	if err != nil {
		return "", err
	}
	key := "v2:"
	for _, lib := range libs {
		for _, c := range g.r.galleryCollections(lib) {
			key += lib.ID + "/" + c.Key + ":" + fmt.Sprint(c.NSFW) + fileStamp(filepath.Join(c.Dir, "gallery.db")) + fileStamp(filepath.Join(c.Dir, "gallery.db-wal")) + "|"
		}
	}
	return key, nil
}

// hexTags 由主色算出色调（12 档，低饱和为 gray）与明暗（4 档）标签。
func hexTags(hex string) []string {
	var r, gr, b int
	if _, err := fmt.Sscanf(strings.TrimPrefix(hex, "#"), "%02x%02x%02x", &r, &gr, &b); err != nil {
		return nil
	}
	rf, gf, bf := float64(r)/255, float64(gr)/255, float64(b)/255
	mx, mn := math.Max(rf, math.Max(gf, bf)), math.Min(rf, math.Min(gf, bf))
	light := fmt.Sprintf("light:%d", min(3, int(mx*4)))
	if mx == 0 || (mx-mn)/mx < 0.15 {
		return []string{"hue:gray", light}
	}
	var h float64
	switch mx {
	case rf:
		h = math.Mod((gf-bf)/(mx-mn), 6)
	case gf:
		h = (bf-rf)/(mx-mn) + 2
	default:
		h = (rf-gf)/(mx-mn) + 4
	}
	h *= 60
	if h < 0 {
		h += 360
	}
	return []string{fmt.Sprintf("hue:%d", int(h/30)%12), light}
}

// photoSubcategory 从原图相对路径（如 "All photos/1. Nayeon/..." 或 "<作者>/..."）提取子分类（成员名/合集名）。
func photoSubcategory(filename string) string {
	parts := strings.Split(filepath.ToSlash(filename), "/")
	if len(parts) < 2 {
		return ""
	}
	dir := parts[0]
	if strings.EqualFold(dir, "All photos") && len(parts) >= 3 {
		dir = parts[1]
	}
	return strings.TrimSpace(dir)
}

func subcategoryLabel(dir string) string {
	if _, after, ok := strings.Cut(dir, ". "); ok {
		if strings.EqualFold(after, "Group photos") {
			return "Group"
		}
		return after
	}
	return dir
}

// items 列出各资源库各图库的照片。每个图库是一个平台（platform:<图库名>），照片分组为色系；
// 含目录层级的照片额外打上 sub:<图库名>/<子目录> 标签（如成员名），排在颜色标签之前；
// NSFW 图库带 nsfw:<图库名> 标签（只在选中该平台时出现，见 feedOrderFor）。
func (g galleryFeed) items(req *http.Request) (*feed.Catalog, error) {
	libs, err := g.r.onlineLibraries()
	if err != nil {
		return nil, err
	}
	cat := &feed.Catalog{}
	for _, lib := range libs {
		for _, c := range g.r.galleryCollections(lib) {
			if !c.Indexed {
				continue
			}
			db, err := g.r.getMetaDBAt(c.Dir)
			if err != nil {
				return nil, err
			}
			rows, err := db.FeedRows()
			if err != nil {
				return nil, err
			}
			if cat.Items == nil {
				cat.Items = make([]feed.Item, 0, len(rows))
			}
			for _, p := range rows {
				ratio := 1000
				if p.Width > 0 && p.Height > 0 {
					ratio = p.Height * 1000 / p.Width
				}
				shape := "shape:square"
				if ratio > 1100 {
					shape = "shape:portrait"
				} else if ratio < 900 {
					shape = "shape:landscape"
				}
				color := fmt.Sprintf("color:%d", p.ColorFamily)
				tags := append([]string{color, shape, "platform:" + c.Name}, hexTags(p.ColorHex)...)
				if sub := photoSubcategory(p.Filename); sub != "" {
					tags = append(tags, "sub:"+c.Name+"/"+sub)
				}
				subKey := c.Key
				if subKey == "" {
					subKey = "default"
				}
				tags = append(tags, "perm:gallery/"+subKey)
				if c.NSFW {
					tags = append(tags, "nsfw:"+c.Name)
				}
				cat.Add(p.ID, lib.ID, color, tags, 0, ratio)
			}
		}
	}
	return cat, nil
}

func (g galleryFeed) render(req *http.Request, items []feed.Item, liked map[string]bool) (any, error) {
	type likedPhoto struct {
		photoItem
		Liked bool `json:"liked"`
	}
	libs, err := g.r.onlineLibraries()
	if err != nil {
		return nil, err
	}
	byID := map[string]any{}
	for _, lib := range libs {
		var ids []string
		for _, it := range items {
			if it.Lib == lib.ID {
				ids = append(ids, it.ID)
			}
		}
		if len(ids) == 0 {
			continue
		}
		for _, c := range g.r.galleryCollections(lib) {
			if !c.Indexed {
				continue
			}
			db, err := g.r.getMetaDBAt(c.Dir)
			if err != nil {
				return nil, err
			}
			photos, err := db.PhotosByID(ids)
			if err != nil {
				return nil, err
			}
			for _, p := range photos {
				if _, seen := byID[p.ID]; !seen {
					byID[p.ID] = likedPhoto{photoItem{Photo: p, LibraryID: lib.ID, LibraryName: lib.Name, ReadOnly: true, Collection: c.Key}, liked[p.ID]}
				}
			}
		}
	}
	out := make([]any, 0, len(items))
	for _, it := range items {
		if p, ok := byID[it.ID]; ok {
			out = append(out, p)
		}
	}
	return out, nil
}

func (g galleryFeed) groups(req *http.Request, cat *feed.Catalog, allowed func(*feed.Item) bool) any {
	type group struct {
		ID       string `json:"id"`
		Label    string `json:"label"`
		Platform string `json:"platform,omitempty"`
		Count    int    `json:"count"`
	}
	colorOf := map[int32]int{}
	platformOf := map[int32]string{}
	subOf := map[int32]string{}
	nsfwTag := map[int32]bool{}
	for i, name := range cat.Names {
		var c int
		if _, err := fmt.Sscanf(name, "color:%d", &c); err == nil && c >= 0 && c < len(colorNames) {
			colorOf[int32(i)] = c + 1
		} else if p, ok := strings.CutPrefix(name, "platform:"); ok {
			platformOf[int32(i)] = p
		} else if strings.HasPrefix(name, "sub:") {
			subOf[int32(i)] = name
		} else if strings.HasPrefix(name, "nsfw:") {
			nsfwTag[int32(i)] = true
		}
	}
	allCounts := make([]int, len(colorNames))
	platCounts := map[string][]int{}
	subCounts := map[string]int{}
	for i := range cat.Items {
		it := &cat.Items[i]
		if !allowed(it) {
			continue
		}
		c := colorOf[it.Group] - 1
		var plat string
		var isNSFW bool
		for _, t := range it.Tags {
			if p, ok := platformOf[t]; ok {
				plat = p
			} else if sub, ok := subOf[t]; ok {
				subCounts[sub]++
			} else if nsfwTag[t] {
				isNSFW = true
			}
		}
		if plat != "" {
			if platCounts[plat] == nil {
				platCounts[plat] = make([]int, len(colorNames))
			}
			if c >= 0 {
				platCounts[plat][c]++
			}
		}
		if !isNSFW && c >= 0 {
			allCounts[c]++
		}
	}
	out := []group{}
	for c, n := range allCounts {
		if n > 0 {
			out = append(out, group{ID: fmt.Sprintf("color:%d", c), Label: colorNames[c], Count: n})
		}
	}
	var plats []string
	for p := range platCounts {
		plats = append(plats, p)
	}
	sort.Slice(plats, func(i, j int) bool {
		if (plats[i] == "相册") != (plats[j] == "相册") {
			return plats[i] == "相册"
		}
		return plats[i] < plats[j]
	})
	var subKeys []string
	for k := range subCounts {
		subKeys = append(subKeys, k)
	}
	sort.Strings(subKeys)
	for _, p := range plats {
		added := false
		prefix := "sub:" + p + "/"
		for _, k := range subKeys {
			if sub, ok := strings.CutPrefix(k, prefix); ok && subCounts[k] > 0 {
				out = append(out, group{ID: k, Label: subcategoryLabel(sub), Platform: p, Count: subCounts[k]})
				added = true
			}
		}
		for c, n := range platCounts[p] {
			if n > 0 {
				out = append(out, group{ID: fmt.Sprintf("color:%d", c), Label: colorNames[c], Platform: p, Count: n})
				added = true
			}
		}
		if !added {
			out = append(out, group{ID: "color:0", Label: colorNames[0], Platform: p, Count: 0})
		}
	}
	return out
}

func (g galleryFeed) trash(req *http.Request, it feed.Item) error {
	return g.r.userState.SetHidden(req.Context(), "gallery", it.ID, it.Lib, true)
}

// purge marks the photo soft-deleted in gallery.db (preserving read-only cold volumes)
// and clears its recycle-bin/like markers so it is permanently gone from omniHub.
func (g galleryFeed) purge(req *http.Request, it feed.Item) error {
	var targetLib *library.Library
	for _, lib := range g.r.libMgr.ListLibraries() {
		if lib.ID == it.Lib && lib.IsOnline {
			targetLib = lib
			break
		}
	}
	if targetLib == nil {
		return errors.New("资源库不在线")
	}
	if targetLib.ReadOnly {
		return errors.New("只读资源库不能彻底删除照片")
	}
	updated := false
	for _, c := range g.r.galleryCollections(targetLib) {
		if !c.Indexed {
			continue
		}
		roDB, err := g.r.getMetaDBAt(c.Dir)
		if err != nil {
			continue
		}
		photo, err := roDB.GetPhoto(it.ID)
		if err != nil || photo == nil {
			continue
		}
		g.r.dropMetaDB(c.Dir)
		wDB, err := gallery.OpenMetaDB(c.Dir)
		if err != nil {
			return err
		}
		err = wDB.SoftDelete(it.ID, true)
		closeErr := wDB.Close()
		if err != nil {
			return err
		}
		if closeErr != nil {
			return closeErr
		}
		updated = true
		break
	}
	if !updated {
		return errors.New("未找到要删除的照片记录")
	}
	ctx := req.Context()
	_ = g.r.userState.SetHidden(ctx, "gallery", it.ID, it.Lib, false)
	_ = g.r.userState.RemoveLikes(ctx, "gallery", it.ID)
	g.r.feed.mu.Lock()
	delete(g.r.feed.snapshots, "gallery")
	g.r.feed.mu.Unlock()
	return nil
}

// onlineLibraries 返回在线的资源库。
func (r *Router) onlineLibraries() ([]*library.Library, error) {
	var out []*library.Library
	for _, lib := range r.libMgr.ListLibraries() {
		if lib.IsOnline {
			out = append(out, lib)
		}
	}
	return out, nil
}

var (
	shortvideoAll = shortvideo.Filter{}
	trashFile     = platform.Trash
)

// WarmFeeds 在后台预先建好短视频的条目表（约 0.2 秒、几 MB），打开短视频页时不用现等。
// 相册的表较大（10 万条），只在用到时再建。
func (r *Router) WarmFeeds() {
	req, err := http.NewRequest(http.MethodGet, "/", nil)
	if err != nil {
		return
	}
	_, _ = r.feedSnapshot(req, "shortvideo", svFeed{r})
}

func hasAnyTag(cat *feed.Catalog, it *feed.Item, tags []int32) bool {
	for _, t := range tags {
		if cat.HasTag(it, t) {
			return true
		}
	}
	return false
}
