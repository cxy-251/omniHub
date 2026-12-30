import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtCore
import omniHub.Media 1.0

// 多联放映（短视频与相册共用）：2/3 屏并排。domain 决定每屏放什么：
//   shortvideo  视频（mpv），播完换下一条；横屏只在播放时旋转显示，不改文件
//   gallery     图片只放竖图，按设定的秒数自动轮播
// 每屏独立频道（推荐、我的点赞、平台/分组），顶栏只有一套控件，操作焦点屏；点屏或按 1/2/3 切换焦点。
// 点赞、移到回收站、伴听（全局音声引擎，伴听时视频静音）、记住每屏位置、弹出独立窗口——两种内容同一套代码。
// 快捷键都作用于焦点屏（1/2/3 选屏），完整列表见 shortcuts（界面上「⌨ 快捷键」或按 ? 显示）。
FocusScope {
    id: matrix
    property string domain: "shortvideo"
    readonly property bool isVideo: domain === "shortvideo"
    property bool detached: false
    // 全局音声播放引擎（伴听用）；伴听进行时所有视频屏静音。
    property var audioEngine: null
    property var audioAlbums: []
    property var audioArtists: []
    readonly property var accompanyOptions: {
        var list = [{value: "", label: "🎧 伴听：关"}]
        audioAlbums.forEach(function (a) { list.push({value: a.id, label: "有声书 · " + a.title, title: a.title}) })
        if (audioArtists.length) {
            list.push({value: "@music/liked", label: "音乐 · 我的点赞", music: true})
            audioArtists.filter(function (a) { return a.main_artist }).forEach(function (a) {
                list.push({value: a.id, label: "音乐 · " + a.title, music: true})
            })
        }
        // An album already playing from the music page may not be a whole-artist queue.
        if (audioEngine && audioEngine.active && !list.some(function (a) { return a.value === audioEngine.albumId }))
            list.push({value: audioEngine.albumId, label: "当前 · " + audioEngine.albumTitle})
        return list
    }
    readonly property bool accompanying: !!(audioEngine && audioEngine.player.playing)
    property bool fullscreen: false
    signal exitRequested()
    signal detachRequested()
    signal fullscreenToggled()

    property int focused: 0
    // 打开时默认暂停：视频停在第一帧、图片不轮播，按「全部播放」开始。
    property bool playing: false
    // 设置读出并补齐各屏配置后才开始加载；否则各屏会先按默认值加载同一条，再换成记住的那条。
    property bool ready: false
    // 顶栏：进入后显示 3 秒；之后鼠标移到顶边出现，离开 1.5 秒收起；📌 固定后常显。
    property bool barPinned: false
    property bool barShown: true
    // 顶栏里的下拉框展开时，列表在顶栏外面，鼠标移到列表上也不能收起；收起列表后重新计时
    readonly property bool barMenuOpen: channelBox.popup.visible || albumBox.popup.visible
    onBarMenuOpenChanged: if (!barMenuOpen) revealBar()
    readonly property bool barVisible: barPinned || barShown || barHover.hovered || topEdge.hovered || barMenuOpen
    Timer { id: barTimer; interval: 3000; running: true; onTriggered: matrix.barShown = false }
    function revealBar() { barShown = true; barTimer.interval = 1500; barTimer.restart() }
    function setAllPlaying(on) {
        playing = on
        for (var i = 0; i < repeater.count; i++) { var item = repeater.itemAt(i); if (item) item.setPaused(!on) }
    }

    FeedApi { id: feed; domain: matrix.domain }
    ApiClient { id: api }
    function refreshAudioArtists() {
        if (audioEngine) api.getJSON("/api/media/audio/artists", function (list) { matrix.audioArtists = list })
    }
    Connections {
        target: matrix.audioEngine
        function onMusicChanged(catalog) { if (catalog) matrix.refreshAudioArtists() }
        function onErrorChanged() { if (matrix.audioEngine.error) matrix.say(matrix.audioEngine.error) }
    }

    // 开发验证：OMNIHUB_DEV_MATRIX=<秒> 自动全部播放，并按这个间隔打印各屏丢帧统计。
    Timer {
        interval: typeof devMatrix !== "undefined" && devMatrix > 0 ? devMatrix * 1000 : 5000; repeat: true
        running: typeof devMatrix !== "undefined" && devMatrix > 0
        onTriggered: {
            if (!matrix.playing) matrix.setAllPlaying(true)
            for (var i = 0; i < repeater.count; i++) { var item = repeater.itemAt(i); if (item) console.log("matrix-stats", i, item.post ? item.post.id : "-", JSON.stringify(item.stats())) }
        }
    }

    Settings {
        id: prefs
        category: matrix.isVideo ? "matrix" : "matrix_gallery"
        property int screens: 3
        property bool focusAudio: true
        property int slideSeconds: 5
        property bool shortcutsSeen: false   // 第一次打开时提示一次「按 ? 查看快捷键」
        // 每屏：{channel, shuffle, muted, seed, index, postId, pos}
        property var slots: []
    }

    // 频道：推荐、我的点赞、平台（短视频与相册图库）、📌 固定的分组、其余分组。
    readonly property var channels: {
        var list = [{value: "recommend", label: "推荐"}, {value: "liked", label: "♥ 我的点赞"}]
        var seen = {}
        var availGroups = isVideo ? feed.groups.filter(function (g) { return g.platform !== "MV" }) : feed.groups
        availGroups.forEach(function (g) { if (g.platform && !seen[g.platform]) { seen[g.platform] = true; list.push({value: "tag:platform:" + g.platform, label: g.platform}) } })
        var groups = isVideo ? availGroups : availGroups.filter(function (g) { return !g.platform && g.count > 0 })
        var label = function (g, pinned) { return (pinned ? "📌 " : "") + (g.platform ? g.platform + " · " : "") + g.label + "（" + g.count + "）" }
        feed.pins.forEach(function (id) { var g = groups.find(function (x) { return x.id === id }); if (g) list.push({value: "group:" + g.id, label: label(g, true)}) })
        groups.forEach(function (g) { if (feed.pins.indexOf(g.id) < 0) list.push({value: "group:" + g.id, label: label(g, false)}) })
        return list
    }
    // 旧版保存的频道（""、"抖音"、"抖音/博主"）换成新写法。
    function normChannel(c) {
        if (!c) return "recommend"
        if (c === "liked" || c === "recommend" || c.indexOf("group:") === 0 || c.indexOf("tag:") === 0) return c
        return c.indexOf("/") >= 0 ? "group:" + c : "tag:platform:" + c
    }
    function newSlot() { return {channel: "recommend", shuffle: true, muted: false, seed: Math.floor(Math.random() * 1e9), index: 0, postId: "", pos: 0} }
    // 各屏状态在内存里随时更新，写进设置文件最多每分钟一次（另外关掉多联放映时写一次）：
    // Qt 写设置文件要等数据落盘，在界面线程上做；磁盘忙时（如星际争霸启动时大量读盘）一次能拖一两秒，
    // 以前每切一个视频、每 10 秒记位置都写，就成了每隔几秒卡一下（2026-10-27 客户端卡顿记录）。
    property var slots: []
    Timer { id: persistSlots; interval: 60000; onTriggered: prefs.slots = matrix.slots }
    function slotConfig(i) {
        var c = matrix.slots[i] || {channel: "recommend", shuffle: true, muted: false, seed: 0, index: 0, postId: "", pos: 0}
        return c.channel === normChannel(c.channel) ? c : Object.assign({}, c, {channel: normChannel(c.channel)})
    }
    Component.onCompleted: {
        var all = (prefs.slots || []).slice()
        if (all.length < 3) {
            while (all.length < 3) all.push(newSlot())
            prefs.slots = all
        }
        matrix.slots = all
        ready = true
        if (!prefs.shortcutsSeen) { say("按 ? 查看快捷键"); prefs.shortcutsSeen = true }
        feed.loadGroups()
        if (audioEngine) api.getJSON("/api/media/audio/albums?limit=100", function (list) { matrix.audioAlbums = list })
        refreshAudioArtists()
    }
    function setSlot(i, changes) {
        var all = matrix.slots.slice()
        while (all.length <= i) all.push(newSlot())
        all[i] = Object.assign({}, slotConfig(i), changes)
        matrix.slots = all
        if (!persistSlots.running) persistSlots.start()
    }
    // 关闭前记下各屏位置。
    function savePositions() {
        for (var i = 0; i < repeater.count; i++) { var item = repeater.itemAt(i); if (item) item.savePosition() }
    }
    Component.onDestruction: { savePositions(); prefs.slots = matrix.slots }
    Timer { interval: 10000; repeat: true; running: matrix.playing; onTriggered: matrix.savePositions() }

    // 快捷键（按焦点屏设计）。说明面板与按钮提示都从这张表生成，改键只改这里。
    readonly property var shortcuts: [
        ["1 / 2 / 3", "选焦点屏"],
        ["Z", "焦点屏点赞 / 取消"],
        ["← / →", "焦点屏上一条 / 下一条"],
        ["↑ / ↓", "焦点屏后退 / 前进 5 秒", "video"],
        ["空格", "焦点屏暂停 / 继续"],
        ["P", "全部播放 / 全部暂停"],
        ["Delete", "焦点屏移到回收站（3 秒内按两次）"],
        ["M", "焦点屏静音 / 取消", "video"],
        ["B", "伴听暂停 / 继续"],
        ["Tab", "固定 / 收起顶栏"],
        ["F", "全屏（独立窗口）"],
        ["? 或 H", "显示 / 隐藏快捷键说明"],
        ["Esc", "退出全屏 / 关闭说明 / 返回浏览"]
    ]
    property bool helpShown: false
    property string toast: ""
    function say(text) { toast = text; toastTimer.restart() }
    Timer { id: toastTimer; interval: 2200; onTriggered: matrix.toast = "" }

    // 回收站要在 3 秒内按两次（键盘与按钮共用一个确认状态）。
    property bool trashArmed: false
    Timer { id: trashDisarm; interval: 3000; onTriggered: matrix.trashArmed = false }
    function trashFocused() {
        var slot = repeater.itemAt(focused)
        if (!slot || !slot.post) return
        if (trashArmed) { trashArmed = false; slot.trash(); say("已移到回收站") }
        else { trashArmed = true; trashDisarm.restart(); say("再按一次移到回收站") }
    }
    function toggleAccompany() {
        if (!audioEngine || !audioEngine.active) { say("先在顶栏选择伴听音乐或有声书"); return }
        audioEngine.togglePlay()
    }

    focus: true
    Keys.onPressed: function (event) {
        var slot = repeater.itemAt(focused)
        var k = event.key
        if (k === Qt.Key_Escape) { if (helpShown) helpShown = false; else if (matrix.fullscreen) matrix.fullscreenToggled(); else matrix.exitRequested() }
        else if (k === Qt.Key_Question || k === Qt.Key_H || k === Qt.Key_Slash) helpShown = !helpShown
        else if (k === Qt.Key_Tab) barPinned = !barPinned
        else if (k === Qt.Key_F && matrix.detached) matrix.fullscreenToggled()
        else if (k >= Qt.Key_1 && k < Qt.Key_1 + prefs.screens) focused = k - Qt.Key_1
        else if (k === Qt.Key_P) setAllPlaying(!playing)
        else if (k === Qt.Key_B) toggleAccompany()
        else if (!slot) return
        else if (k === Qt.Key_Space) slot.togglePause()
        else if (k === Qt.Key_Right) slot.step(1)
        else if (k === Qt.Key_Left) slot.step(-1)
        else if ((k === Qt.Key_Up || k === Qt.Key_Down) && slot.video) slot.video.seekRelative(k === Qt.Key_Up ? -5 : 5)
        else if (k === Qt.Key_Z) { slot.toggleLike(); if (slot.post) say(slot.post.liked ? "已取消点赞" : "♥ 已点赞（屏 " + (focused + 1) + "）") }
        else if (k === Qt.Key_Delete) trashFocused()
        else if (k === Qt.Key_M && matrix.isVideo) setSlot(focused, {muted: !slotConfig(focused).muted})
        else return
        event.accepted = true
    }

    Item {
        anchors.fill: parent
        // 顶栏：全局设置 + 焦点屏控件（标题显示在各屏底部，顶栏只放控件）
        Rectangle {
            id: barBox
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            height: 40
            z: 2
            visible: matrix.barVisible
            color: "#e6161b22"
            HoverHandler { id: barHover; onHoveredChanged: if (!hovered) matrix.revealBar() }
            RowLayout {
                id: bar
                anchors.fill: parent; anchors.leftMargin: 8; anchors.rightMargin: 8
                spacing: 4
                property var cfg: matrix.slotConfig(matrix.focused)
                // itemAt() 不发通知；读 count 让格子创建后重新求值。
                property var slotItem: { repeater.count; return repeater.itemAt(matrix.focused) }
                Chip { text: matrix.detached ? "关闭窗口" : "浏览"; onClicked: matrix.exitRequested() }
                Chip { text: "弹出窗口"; visible: !matrix.detached; onClicked: matrix.detachRequested() }
                Chip { text: matrix.fullscreen ? "退出全屏" : "全屏"; visible: matrix.detached; onClicked: matrix.fullscreenToggled() }
                Rectangle { width: 1; height: 20; color: "#30363d" }
                Chip { text: "2 屏"; selected: prefs.screens === 2; onClicked: { prefs.screens = 2; matrix.focused = Math.min(matrix.focused, 1) } }
                Chip { text: "3 屏"; selected: prefs.screens === 3; onClicked: prefs.screens = 3 }
                Chip { visible: matrix.isVideo; text: "焦点出声"; selected: prefs.focusAudio; onClicked: prefs.focusAudio = !prefs.focusAudio }
                Chip {
                    // 图片轮播间隔
                    visible: !matrix.isVideo
                    text: prefs.slideSeconds + " 秒/张"
                    onClicked: { var c = [3, 5, 8, 15]; prefs.slideSeconds = c[(c.indexOf(prefs.slideSeconds) + 1) % c.length] }
                }
                Chip { text: matrix.playing ? "⏸ 全部暂停" : "▶ 全部播放"; selected: matrix.playing; onClicked: matrix.setAllPlaying(!matrix.playing); ToolTip.visible: hovered; ToolTip.text: "P" }
                Rectangle { width: 1; height: 20; color: "#30363d" }
                Label { text: "屏 " + (matrix.focused + 1); color: "#58a6ff"; font.pixelSize: 13 }
                ComboBox {
                    id: channelBox
                    Layout.fillWidth: true
                    Layout.maximumWidth: 280
                    Layout.minimumWidth: 120
                    implicitHeight: 28
                    font.pixelSize: 13
                    textRole: "label"; valueRole: "value"
                    model: matrix.channels
                    currentIndex: Math.max(0, indexOfValue(bar.cfg.channel))
                    onActivated: matrix.setSlot(matrix.focused, {channel: currentValue, index: 0, postId: "", pos: 0, seed: Math.floor(Math.random() * 1e9)})
                }
                // 推荐频道本身就是随机的；其它频道可选顺序/随机。
                Chip { visible: bar.cfg.channel !== "recommend"; text: bar.cfg.shuffle ? "随机" : "顺序"; onClicked: matrix.setSlot(matrix.focused, {shuffle: !bar.cfg.shuffle, index: 0, postId: "", pos: 0}) }
                Chip { text: "◀"; onClicked: if (bar.slotItem) bar.slotItem.step(-1); ToolTip.visible: hovered; ToolTip.text: "上一条（←）" }
                Chip { text: bar.slotItem && bar.slotItem.paused ? "▶" : "⏸"; onClicked: if (bar.slotItem) bar.slotItem.togglePause(); ToolTip.visible: hovered; ToolTip.text: "焦点屏暂停 / 继续（空格）" }
                Chip { text: "▶▶"; onClicked: if (bar.slotItem) bar.slotItem.step(1); ToolTip.visible: hovered; ToolTip.text: "下一条（→）" }
                Chip { visible: matrix.isVideo; text: bar.cfg.muted ? "🔇" : "🔊"; selected: bar.cfg.muted; onClicked: matrix.setSlot(matrix.focused, {muted: !bar.cfg.muted}); ToolTip.visible: hovered; ToolTip.text: "静音（M）" }
                Chip {
                    readonly property bool liked: !!(bar.slotItem && bar.slotItem.post && bar.slotItem.post.liked)
                    text: liked ? "♥ 已赞" : "♡ 点赞"; selected: liked
                    enabled: !!(bar.slotItem && bar.slotItem.post)
                    onClicked: bar.slotItem.toggleLike()
                    ToolTip.visible: hovered; ToolTip.text: "焦点屏点赞（Z）"
                }
                Chip {
                    // 3 秒内点两次才移到回收站（与 Delete 键共用确认）。短视频进系统回收站；相册只在 omniHub 里隐藏（原图库只读），都能恢复。
                    text: matrix.trashArmed ? "再点一次确认" : "🗑 回收站"; selected: matrix.trashArmed
                    enabled: !!(bar.slotItem && bar.slotItem.post)
                    onClicked: matrix.trashFocused()
                    ToolTip.visible: hovered; ToolTip.text: "移到回收站（Delete 按两次）"
                }
                // 伴听共用全局引擎：音乐集合／歌手队列，有声书继续断点；选「关」暂停。
                ComboBox {
                    id: albumBox
                    visible: !!matrix.audioEngine && matrix.accompanyOptions.length > 1
                    Layout.preferredWidth: 160
                    implicitHeight: 28
                    font.pixelSize: 13
                    textRole: "label"; valueRole: "value"
                    model: matrix.accompanyOptions
                    currentIndex: matrix.accompanying ? Math.max(0, matrix.accompanyOptions.findIndex(function (a) { return a.value === matrix.audioEngine.albumId })) : 0
                    onActivated: {
                        if (!currentValue) { matrix.audioEngine.player.pause(); return }
                        var source = matrix.accompanyOptions[currentIndex]
                        if (matrix.audioEngine.albumId === currentValue && matrix.audioEngine.active) matrix.audioEngine.player.play()
                        else if (source.music) matrix.audioEngine.open(source.value, source.label.slice("音乐 · ".length), 0, true)
                        else matrix.audioEngine.continueAlbum(source.value, source.title)
                    }
                    ToolTip.visible: hovered && matrix.accompanying
                    ToolTip.text: matrix.accompanying && matrix.audioEngine.track ? "正在伴听：" + matrix.audioEngine.track.title : ""
                }
                Item { Layout.fillWidth: true }
                Chip { text: "⌨ 快捷键"; selected: matrix.helpShown; onClicked: matrix.helpShown = !matrix.helpShown; ToolTip.visible: hovered; ToolTip.text: "? 或 H" }
                Chip { text: "📌"; selected: matrix.barPinned; onClicked: matrix.barPinned = !matrix.barPinned; ToolTip.visible: hovered; ToolTip.text: "固定顶栏（Tab）" }
            }
        }
        // 顶边感应条：鼠标移到最上方时显示顶栏；触屏点顶边同样显示。
        Item {
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            height: 10
            z: 3
            HoverHandler { id: topEdge; onHoveredChanged: if (hovered) matrix.revealBar() }
            TapHandler { onTapped: matrix.revealBar() }
        }

        RowLayout {
            anchors.fill: parent
            spacing: 2
            Repeater {
                id: repeater
                model: prefs.screens
                delegate: Rectangle {
                    id: slot
                    required property int index
                    readonly property var cfg: matrix.slotConfig(index)
                    readonly property bool audible: matrix.isVideo && !matrix.accompanying && !cfg.muted && (!prefs.focusAudio || matrix.focused === index)
                    property var post: null
                    property int total: 0
                    property bool paused: !matrix.playing
                    property double shownAt: 0
                    readonly property string caption: !post ? (error || "加载中…")
                        : matrix.isVideo ? post.creator_id.split("/")[1] + " · " + post.published + " · " + post.title + "（" + (cfg.index + 1) + "/" + total + "）"
                        : (cfg.index + 1) + " / " + total
                    property string error: ""
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    color: "black"
                    border.color: matrix.focused === index ? "#58a6ff" : "transparent"
                    border.width: 2
                    readonly property var video: matrix.isVideo ? content.item : null

                    function load() {
                        if (!matrix.ready) return
                        var q = feed.path("sequence") + "?" + (matrix.isVideo ? "" : "portrait=1&") + "channel=" + encodeURIComponent(cfg.channel) + "&seed=" + cfg.seed + "&index=" + cfg.index
                        if (matrix.isVideo) q += "&kind=video"
                        if (cfg.shuffle && cfg.channel !== "recommend") q += "&order=shuffle"
                        error = ""
                        post = null   // 新内容到达前不保存位置，免得把上一条的 ID 记到新序号下
                        if (typeof devMatrix !== "undefined" && devMatrix > 0) console.log("matrix-load", index, q, cfg.postId, cfg.pos)
                        var resume = cfg.postId && cfg.pos > 1 ? {id: cfg.postId, pos: cfg.pos} : null
                        slotApi.send("GET", q, null, function (result) {
                            total = result.total
                            post = result.item
                            shownAt = Date.now()
                            feed.event(post, "view")
                            if (slot.video) {
                                slot.video.source = slotApi.localFile(post, post.id)
                                // 同一条视频才接着上次的位置放；序列变了（比如有视频移进回收站）就从头放。
                                if (resume && resume.id === post.id) slot.video.position = resume.pos
                                if (slot.paused) slot.video.pause()   // 默认暂停：停在第一帧
                            }
                        })
                    }
                    // auto 为 true 表示自动换下一条（播完、轮播到时），不算「划走」。
                    function step(delta, auto) {
                        if (post && !auto && delta > 0 && Date.now() - shownAt < 2000) feed.event(post, "skip")
                        var n = Math.max(1, total)
                        matrix.setSlot(index, {index: (cfg.index + delta + n) % n, postId: "", pos: 0})
                    }
                    function setPaused(p) {
                        paused = p
                        if (slot.video) { if (p) slot.video.pause(); else slot.video.play() }
                    }
                    function togglePause() { setPaused(!paused) }
                    function stats() { return slot.video ? slot.video.stats() : ({}) }
                    function savePosition() {
                        if (!post) return
                        var pos = slot.video && slot.video.mediaLoaded ? Math.floor(slot.video.position) : 0
                        matrix.setSlot(index, {postId: post.id, pos: pos})
                    }
                    function toggleLike() {
                        if (!post) return
                        var target = post, liked = !post.liked
                        feed.like(target, liked, function () {
                            if (slot.post === target) slot.post = Object.assign({}, target, {liked: liked})
                        })
                    }
                    function trash() {
                        if (!post) return
                        var target = post
                        if (slot.video) slot.video.source = ""   // 先放开文件
                        feed.trash(target, function () {
                            // 序列少了这一条，同一序号就是下一条。
                            matrix.setSlot(index, {postId: "", pos: 0})
                            slot.load()
                        })
                    }
                    ApiClient { id: slotApi; onErrorChanged: slot.error = error }
                    Component.onDestruction: savePosition()
                    // 频道、顺序、序号或种子变化时重新取；静音和位置变化不重新加载。
                    readonly property string sequenceKey: cfg.channel + "|" + cfg.shuffle + "|" + cfg.seed + "|" + cfg.index
                    onSequenceKeyChanged: load()
                    Connections { target: matrix; function onReadyChanged() { slot.load() } }
                    Component.onCompleted: load()

                    // 内容：视频屏用 mpv，图片屏用 Image（按屏幕尺寸解码，切走即释放）。
                    Loader {
                        id: content
                        anchors.fill: parent
                        anchors.margins: 2
                        sourceComponent: matrix.isVideo ? videoScreen : imageScreen
                        onLoaded: if (slot.post) slot.load()
                    }
                    Component {
                        id: videoScreen
                        Item {
                            readonly property bool landscape: !!(slot.post && slot.post.width > slot.post.height)
                            MpvItem {
                                anchors.centerIn: parent
                                width: parent.landscape ? parent.height : parent.width
                                height: parent.landscape ? parent.width : parent.height
                                rotation: parent.landscape ? 90 : 0
                                volume: slot.audible ? 100 : 0
                                onPlaybackEnded: { feed.event(slot.post, "complete"); slot.step(1, true) }
                            }
                        }
                    }
                    Component {
                        id: imageScreen
                        Image {
                            fillMode: Image.PreserveAspectFit
                            asynchronous: true
                            sourceSize: Qt.size(width, height)
                            source: slot.post ? backendApi.apiUrl("/api/media/gallery/original?library_id=" + encodeURIComponent(slot.post.library_id) + "&id=" + encodeURIComponent(slot.post.id)
                                                              + (slot.post.collection ? "&collection=" + encodeURIComponent(slot.post.collection) : "")) : ""
                            BusyIndicator { anchors.centerIn: parent; running: parent.status === Image.Loading }
                        }
                    }
                    // 图片轮播：播放中且图片已显示时，按设定秒数换下一张。
                    Timer {
                        interval: prefs.slideSeconds * 1000
                        running: !matrix.isVideo && !slot.paused && !!slot.post && content.item && content.item.status === Image.Ready
                        onTriggered: slot.step(1, true)
                    }
                    TapHandler { onTapped: { matrix.focused = slot.index; matrix.forceActiveFocus() } }
                    // 底部：进度细条（视频）+ 标题条（静音/伴听、点赞标记 + 说明）
                    Rectangle {
                        anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
                        anchors.margins: 2
                        height: 22
                        color: "#99000000"
                        Rectangle {
                            anchors.left: parent.left; anchors.top: parent.top
                            height: 2; color: "#58a6ff"
                            visible: !!slot.video
                            width: slot.video && slot.video.duration > 0 ? parent.width * Math.min(1, slot.video.position / slot.video.duration) : 0
                        }
                        Label {
                            anchors.fill: parent; anchors.leftMargin: 6; anchors.rightMargin: 6
                            verticalAlignment: Text.AlignVCenter
                            elide: Text.ElideRight
                            font.pixelSize: 12
                            color: slot.error ? "#f85149" : "#e6edf3"
                            text: (matrix.isVideo && !slot.audible ? (matrix.accompanying ? "🎧 " : "🔇 ") : "") + (slot.post && slot.post.liked ? "♥ " : "") + slot.caption
                        }
                    }
                }
            }
        }

        // 提示条（点赞、回收站确认等）
        Rectangle {
            visible: matrix.toast !== ""
            z: 5
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom; anchors.bottomMargin: 40
            width: toastLabel.implicitWidth + 28; height: 34; radius: 17
            color: "#e6161b22"; border.color: "#58a6ff"
            Label { id: toastLabel; anchors.centerIn: parent; text: matrix.toast; color: "#e6edf3"; font.pixelSize: 14 }
        }
        // 快捷键说明（? / H 或顶栏「⌨ 快捷键」）
        Rectangle {
            visible: matrix.helpShown
            z: 6
            anchors.centerIn: parent
            width: helpColumn.implicitWidth + 48; height: helpColumn.implicitHeight + 40
            radius: 10; color: "#f20d1117"; border.color: "#30363d"
            TapHandler { onTapped: matrix.helpShown = false }
            Column {
                id: helpColumn
                anchors.centerIn: parent
                spacing: 6
                Label { text: "快捷键（作用于焦点屏，蓝框的那一屏）"; color: "#e6edf3"; font.pixelSize: 15; font.bold: true; bottomPadding: 4 }
                Repeater {
                    // 第三项为 "video" 的只在视频屏有用，相册轮播里不显示。
                    model: matrix.shortcuts.filter(function (s) { return matrix.isVideo || s[2] !== "video" })
                    delegate: Row {
                        required property var modelData
                        spacing: 14
                        Rectangle {
                            width: 96; height: 24; radius: 4; color: "#21262d"; border.color: "#30363d"
                            Label { anchors.centerIn: parent; text: modelData[0]; color: "#58a6ff"; font.pixelSize: 13; font.family: "monospace" }
                        }
                        Label { anchors.verticalCenter: parent.verticalCenter; text: modelData[1]; color: "#c9d1d9"; font.pixelSize: 13 }
                    }
                }
                Label { text: "按 Esc 或点击任意处关闭"; color: "#6e7681"; font.pixelSize: 11; topPadding: 4 }
            }
        }
    }
}
