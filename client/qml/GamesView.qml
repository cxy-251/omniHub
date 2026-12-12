import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtCore

// 游戏大厅（本地原生游戏）：分类标签 + 卡片网格 + 右侧详情。
// 启动游戏后主窗口保持原样（不最小化、不关闭）；游戏在独立 cgroup，内存不算在 omniHub 名下。
Item {
    id: view

    property bool sc2Requested: false
    signal sc2Opened()
    signal replaysRequested()
    function selectSC2() {
        if (!sc2Requested) return
        var g = gamesList.find(function (x) { return x.kind === "sc2" })
        if (g) { category = "wine"; selected = g; sc2Opened() }
    }
    onSc2RequestedChanged: selectSC2()
    onGamesListChanged: selectSC2()
    property var gamesList: []
    property var active: null          // 正在运行的游戏会话
    property var selected: null
    property string error: ""
    property bool busy: false
    property alias category: prefs.tab

    Settings { id: prefs; category: "games"; property string tab: "__recent"; property string retroGroup: "" }

    readonly property var categoryNames: ({steam: "Steam", unity: "Unity", wine: "Wine", godot: "Godot", unreal: "Unreal", renpy: "Ren'Py", "3ds": "3DS", retro: "模拟器", app: "应用"})
    readonly property var categoryOrder: ["steam", "unity", "wine", "godot", "unreal", "renpy", "3ds", "retro", "app"]
    // 模拟器游戏按系列分组（与网页端、omni-deck 相同），卡片标机种（目录名末尾括号，如 (GBA)）。
    readonly property var franchises: [
        {key: "kov", label: "🐉 三国战纪与街机清版", re: /valour|oriental legend|warriors of fate|三国|西游/i},
        {key: "kof", label: "🥊 拳皇", re: /fighters|kof|热斗/i},
        {key: "mslug", label: "🪖 合金弹头", re: /metal slug|mslug/i},
        {key: "pokemon", label: "🐾 宝可梦", re: /pokemon|宝可梦|口袋妖怪/i},
        {key: "zelda", label: "🗡️ 塞尔达传说", re: /zelda|塞尔达/i},
        {key: "mario", label: "🍄 马里奥与瓦里奥", re: /mario|wario|yoshi|princess peach|马里奥|瓦里奥|耀西|碧姬/i},
        {key: "ff", label: "🔮 最终幻想", re: /final fantasy|最终幻想/i},
        {key: "contra", label: "🔫 魂斗罗", re: /contra|operation c|魂斗罗/i},
        {key: "other", label: "🕹️ 其他复古经典", re: null}
    ]
    function franchiseOf(g) {
        for (var i = 0; i < franchises.length - 1; i++) if (franchises[i].re.test(g.name)) return franchises[i].key
        return "other"
    }
    function systemOf(g) { var m = /\(([^()]+)\)\s*$/.exec(g.name); return g.category === "retro" && m ? m[1] : "" }
    readonly property var retroCounts: {
        var c = {}
        gamesList.forEach(function (g) { if (g.category === "retro") { var k = franchiseOf(g); c[k] = (c[k] || 0) + 1 } })
        return c
    }
    readonly property var counts: {
        var c = {}
        gamesList.forEach(function (g) { c[g.category] = (c[g.category] || 0) + 1 })
        return c
    }
    readonly property var shown: {
        if (category === "__recent")
            return gamesList.filter(function (g) { return !!g.last_played_at }).sort(function (a, b) { return a.last_played_at < b.last_played_at ? 1 : -1 })
        if (category === "__all") return gamesList
        if (category === "__fav") return gamesList.filter(function (g) { return !!g.favorite })
        return gamesList.filter(function (g) { return g.category === category && (category !== "retro" || !prefs.retroGroup || franchiseOf(g) === prefs.retroGroup) })
    }

    function request(method, path, body, done, failed) {
        var url = backendApi.apiUrl(path)
        if (!url) { view.error = "无法连接 omniHub 服务"; return }
        var xhr = new XMLHttpRequest()
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== XMLHttpRequest.DONE || !view) return
            if (xhr.status < 200 || xhr.status >= 300) { view.error = xhr.responseText.trim() || ("请求失败（" + xhr.status + "）"); view.busy = false; if (failed) failed(view.error); return }
            view.error = ""
            done(xhr.responseText ? JSON.parse(xhr.responseText) : null)
        }
        xhr.open(method, url)
        if (body) xhr.setRequestHeader("Content-Type", "application/json")
        xhr.send(body ? JSON.stringify(body) : null)
    }
    function reload() {
        request("GET", "/api/games/list", null, function (list) { view.gamesList = list })
        request("GET", "/api/games/session", null, function (s) { view.active = s && s.state !== "exited" ? s : null; if (view.active) sessionPoll.start() })
    }
    function displayName(g) { var n = g.name.replace(/^\d+\s*-\s*/, ""); return systemOf(g) ? n.replace(/\s*\([^()]+\)\s*$/, "") : n }
    function kindLabel(g) { return g.category === "retro" ? "模拟器 · " + (systemOf(g) || "未知机种") : categoryNames[g.category] }
    function megabytes(mb) { return mb >= 1024 ? (mb / 1024).toFixed(1) + " GB" : mb + " MB" }
    function playTime(sec) {
        if (!sec) return "未玩过"
        var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60)
        return h > 0 ? h + " 小时 " + m + " 分" : Math.max(1, m) + " 分钟"
    }
    function tileColor(c) {
        var h = 0
        for (var i = 0; i < c.length; i++) h = (h * 31 + c.charCodeAt(i)) % 360
        return Qt.hsla(h / 360, 0.4, 0.3, 1)
    }
    function launch(g) {
        busy = true
        request("POST", "/api/games/launch", {library_id: g.library_id, id: g.id}, function (s) {
            view.busy = false
            view.active = s
            sessionPoll.start()
        })
    }
    function toggleFavorite(g) {
        var on = !g.favorite
        request("POST", "/api/games/favorite", {id: g.id, favorite: on}, function () {
            var list = view.gamesList.slice()
            for (var i = 0; i < list.length; i++) if (list[i].id === g.id) { list[i] = Object.assign({}, list[i], {favorite: on}); if (view.selected && view.selected.id === g.id) view.selected = list[i] }
            view.gamesList = list
        })
    }
    function stop() {
        if (!active) return
        request("POST", "/api/games/stop", {id: active.id}, function () { stopPoll.start() })
    }
    // 游戏运行期间低频检查会话，结束后刷新时长。
    Timer { id: sessionPoll; interval: 5000; repeat: true; onTriggered: request("GET", "/api/games/session", null, function (s) { if (!s || s.state === "exited") { view.active = null; sessionPoll.stop(); view.reload() } }) }
    Timer { id: stopPoll; interval: 1500; repeat: true; onTriggered: request("GET", "/api/games/session", null, function (s) { if (!s || s.state === "exited") { view.active = null; stopPoll.stop(); view.reload() } }) }

    Component.onCompleted: reload()
    // 开发验证：devScroll < 0 时选中星际争霸 II（显示对战面板）。
    Timer {
        interval: 300; repeat: true
        running: typeof devScroll !== "undefined" && devScroll < 0 && !view.selected
        onTriggered: { var g = view.gamesList.find(function (x) { return x.kind === "sc2" }); if (g) { view.category = "wine"; view.selected = g } }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 8
        spacing: 6

        Rectangle {
            Layout.fillWidth: true
            visible: !!view.active
            height: 36; radius: 4
            color: "#1f2a3a"; border.color: "#58a6ff"
            RowLayout {
                anchors.fill: parent; anchors.leftMargin: 10; anchors.rightMargin: 6
                Label { Layout.fillWidth: true; color: "#c9d1d9"; text: view.active ? "游戏运行中：" + view.active.key.split(":").slice(1).join(":").split("/").pop() : "" }
                Chip { text: "停止游戏"; onClicked: view.stop() }
            }
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 4
            Chip { text: "最近游玩"; selected: view.category === "__recent"; onClicked: view.category = "__recent" }
            Chip { text: "收藏 · " + view.gamesList.filter(function (g) { return !!g.favorite }).length; selected: view.category === "__fav"; onClicked: view.category = "__fav" }
            Chip { text: "全部 · " + view.gamesList.length; selected: view.category === "__all"; onClicked: view.category = "__all" }
            Rectangle { width: 1; height: 20; color: "#30363d" }
            Repeater {
                model: view.categoryOrder.filter(function (c) { return view.counts[c] })
                delegate: Chip {
                    required property string modelData
                    text: view.categoryNames[modelData] + " · " + view.counts[modelData]
                    selected: view.category === modelData
                    onClicked: view.category = modelData
                }
            }
            Item { Layout.fillWidth: true }
            IconButton { glyph: "list"; size: 30; onClicked: view.reload(); ToolTip.text: "刷新" }
        }
        Flow {
            Layout.fillWidth: true
            visible: view.category === "retro"
            spacing: 4
            Chip { text: "全部系列"; selected: !prefs.retroGroup; onClicked: prefs.retroGroup = "" }
            Repeater {
                model: view.franchises.filter(function (f) { return view.retroCounts[f.key] })
                delegate: Chip {
                    required property var modelData
                    text: modelData.label + " · " + view.retroCounts[modelData.key]
                    selected: prefs.retroGroup === modelData.key
                    onClicked: prefs.retroGroup = modelData.key
                }
            }
        }
        Label {
            Layout.fillWidth: true; wrapMode: Text.Wrap; font.pixelSize: 12
            visible: text.length > 0
            color: view.error ? "#f85149" : "#8b949e"
            text: view.error || (view.category === "__recent" && view.shown.length === 0 ? "还没有游玩记录，从分类里选一个游戏开始" : "")
        }

        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 8
            GridView {
                WheelScroll { }
                id: grid
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                readonly property int columns: Math.max(3, Math.round(width / 170))
                cellWidth: Math.floor(width / columns)
                cellHeight: cellWidth * 0.62 + 40
                model: view.shown
                ScrollBar.vertical: ScrollBar {}
                delegate: Item {
                    id: cell
                    required property var modelData
                    width: grid.cellWidth
                    height: grid.cellHeight
                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: 4
                        radius: 6
                        color: "#161b22"
                        border.color: view.selected && view.selected.id === cell.modelData.id ? "#58a6ff" : (tap.pressed ? "#58a6ff" : "#30363d")
                        clip: true
                        Rectangle {
                            id: art
                            width: parent.width; height: parent.height - 40
                            color: view.tileColor(cell.modelData.category)
                            Label {
                                anchors.fill: parent; anchors.margins: 8
                                visible: icon.status !== Image.Ready || icon.implicitWidth <= 1
                                text: view.displayName(cell.modelData)
                                wrapMode: Text.Wrap; elide: Text.ElideRight
                                horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter
                                color: "#e6edf3"; font.pixelSize: 15; font.bold: true
                            }
                            Image {
                                id: icon
                                anchors.fill: parent
                                fillMode: Image.PreserveAspectFit
                                asynchronous: true
                                sourceSize.width: width
                                // 封面：图片文件 / Steam 封面缓存 / exe 内嵌图标（服务端缓存在 games.db）；没有时显示名字卡片。
                                source: backendApi.apiUrl("/api/games/art?library_id=" + encodeURIComponent(cell.modelData.library_id) + "&id=" + encodeURIComponent(cell.modelData.id))
                            }
                        }
                        Rectangle {
                            anchors.left: parent.left; anchors.top: parent.top; anchors.margins: 4
                            visible: badge.text.length > 0
                            width: badge.implicitWidth + 10; height: badge.implicitHeight + 2; radius: 3
                            color: "#b3000000"
                            Label { id: badge; anchors.centerIn: parent; text: view.systemOf(cell.modelData); color: "white"; font.pixelSize: 11 }
                        }
                        Label {
                            anchors.right: parent.right; anchors.top: parent.top; anchors.margins: 4
                            visible: !!cell.modelData.favorite
                            text: "♥"; color: "#f778ba"; font.pixelSize: 16
                        }
                        Column {
                            anchors.top: art.bottom; anchors.left: parent.left; anchors.right: parent.right; anchors.margins: 5
                            Label { width: parent.width; text: view.displayName(cell.modelData); elide: Text.ElideRight; color: "#c9d1d9"; font.pixelSize: 12 }
                            Label { width: parent.width; text: view.kindLabel(cell.modelData) + " · " + view.playTime(cell.modelData.play_time_sec); elide: Text.ElideRight; color: "#8b949e"; font.pixelSize: 11 }
                        }
                        TapHandler { id: tap; onTapped: view.selected = cell.modelData; onDoubleTapped: if (!view.active && cell.modelData.kind !== "sc2") view.launch(cell.modelData) }
                    }
                }
            }

            // 星际争霸 2：对战面板
            Loader {
                Layout.preferredWidth: Math.round(view.width * 0.6)
                Layout.fillHeight: true
                active: !!(view.selected && view.selected.kind === "sc2")
                visible: active
                sourceComponent: Component { SC2Panel { request: view.request; game: view.selected; onReplaysRequested: view.replaysRequested(); onFavoriteToggled: view.toggleFavorite(view.selected) } }
            }
            // 气球塔防 6：Mod 控制面板
            Loader {
                Layout.preferredWidth: Math.min(400, Math.round(view.width * 0.42))
                Layout.fillHeight: true
                active: !!(view.selected && view.selected.kind === "btd6")
                visible: active
                sourceComponent: Component {
                    BTD6Panel {
                        request: view.request
                        game: view.selected
                        busy: view.busy
                        active: view.active
                        displayTitle: view.selected ? view.displayName(view.selected) : ""
                        playTimeText: view.selected ? view.playTime(view.selected.play_time_sec) : ""
                        onFavoriteToggled: view.toggleFavorite(view.selected)
                        onLaunchRequested: view.launch(view.selected)
                        onStopRequested: view.stop()
                    }
                }
            }
            // 详情
            Rectangle {
                Layout.preferredWidth: 280
                Layout.fillHeight: true
                visible: !!view.selected && view.selected.kind !== "sc2" && view.selected.kind !== "btd6"
                radius: 6
                color: "#161b22"; border.color: "#30363d"
                ColumnLayout {
                    anchors.fill: parent; anchors.margins: 12
                    spacing: 8
                    Label { Layout.fillWidth: true; wrapMode: Text.Wrap; color: "#e6edf3"; font.pixelSize: 17; font.bold: true; text: view.selected ? view.displayName(view.selected) : "" }
                    Label { color: "#8b949e"; text: view.selected ? view.kindLabel(view.selected) : "" }
                    Label { color: "#c9d1d9"; text: view.selected ? "游玩时长：" + view.playTime(view.selected.play_time_sec) : "" }
                    Label { color: "#c9d1d9"; visible: !!(view.selected && view.selected.last_played_at); text: view.selected && view.selected.last_played_at ? "上次游玩：" + new Date(view.selected.last_played_at).toLocaleString(Qt.locale(), "yyyy-MM-dd hh:mm") : "" }
                    // 硬件画像：游戏在独立 scope 里实测（内存、磁盘取历次最高）
                    Label {
                        Layout.fillWidth: true; wrapMode: Text.Wrap; color: "#c9d1d9"
                        readonly property var p: view.selected ? view.selected.profile : null
                        visible: !!p
                        text: !p ? "" : "内存峰值：" + view.megabytes(p.peak_mem_mb) + (p.last_peak_mem_mb !== p.peak_mem_mb ? "（上次 " + view.megabytes(p.last_peak_mem_mb) + "）" : "")
                              + "\n磁盘峰值：" + p.peak_io_mbps.toFixed(0) + " MB/s"
                              + (p.avg_cpu_pct > 0 ? "\n平均 CPU：" + (p.avg_cpu_pct / 100).toFixed(1) + " 核" : "")
                    }
                    Label { Layout.fillWidth: true; wrapMode: Text.WrapAnywhere; color: "#6e7681"; font.pixelSize: 11; text: view.selected ? view.selected.folder : "" }
                    Chip {
                        text: view.selected && view.selected.favorite ? "♥ 已收藏" : "♡ 收藏"
                        selected: !!(view.selected && view.selected.favorite)
                        onClicked: view.toggleFavorite(view.selected)
                    }
                    Item { Layout.fillHeight: true }
                    PrimaryButton {
                        Layout.fillWidth: true
                        text: view.busy ? "启动中…" : (view.active ? "已有游戏在运行" : "开始游戏")
                        enabled: !view.busy && !view.active
                        onClicked: view.launch(view.selected)
                    }
                    Label { Layout.fillWidth: true; wrapMode: Text.Wrap; color: "#8b949e"; font.pixelSize: 11; text: "游戏在独立进程组中运行，内存不计入 omniHub。" }
                }
            }
        }
    }
}
