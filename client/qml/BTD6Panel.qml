import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

// 气球塔防 6 专属控制面板：集成本体启动、Mod 开关/倍率、猴钞与局内指令联动。
// 配置直接读写游戏目录下的 UserData/OmniBTD6/，启动前与运行中均可实时生效。
Rectangle {
    id: panel
    required property var request
    required property var game
    required property bool busy
    required property var active
    required property string displayTitle
    required property string playTimeText
    signal favoriteToggled()
    signal launchRequested()
    signal stopRequested()

    property var stateData: ({})
    property var cfg: ({
        speed_multiplier: 3,
        speed_override_always: true,
        auto_collect_pickups: true,
        auto_collect_banks: false,
        infinite_lives: false,
        ignore_placement_overlap: false,
        place_anywhere: false,
        auto_activate_abilities: false,
        tower_xp_multiplier: 5,
        monkey_money_multiplier: 3,
        starting_bonus_cash: 100000,
        show_in_game_overlay: true,
        overlay_expanded: false,
        overlay_x: 14,
        overlay_y: 104
    })
    property string notice: ""
    property string error: ""
    property bool loading: false

    radius: 6
    color: "#161b22"
    border.color: "#30363d"

    readonly property bool gameRunning: !!(panel.stateData.game_running || (panel.active && panel.game && panel.active.key === panel.game.library_id + ":" + panel.game.id))
    readonly property bool modLive: !!panel.stateData.mod_live
    readonly property var st: panel.stateData.status || ({})

    function refreshState() {
        if (!panel.game) return
        var url = "/api/btd6/state?library_id=" + encodeURIComponent(panel.game.library_id) + "&id=" + encodeURIComponent(panel.game.id)
        request("GET", url, null, function (res) {
            panel.error = ""
            panel.stateData = res || ({})
            if (res && res.config) panel.cfg = res.config
        }, function (msg) {
            panel.error = msg
        })
    }

    function updateConfig(patch) {
        if (!panel.game) return
        var next = Object.assign({}, panel.cfg, patch)
        panel.cfg = next
        request("POST", "/api/btd6/config", {
            library_id: panel.game.library_id,
            id: panel.game.id,
            config: next
        }, function (res) {
            panel.error = ""
            if (res && res.config) panel.cfg = res.config
            panel.notice = panel.modLive ? "已同步到运行中的游戏" : "已保存，启动游戏后自动生效"
        }, function (msg) {
            panel.error = msg
        })
    }

    function sendAction(op, amount, label) {
        if (!panel.game) return
        request("POST", "/api/btd6/action", {
            library_id: panel.game.library_id,
            id: panel.game.id,
            op: op,
            amount: amount || 0
        }, function (res) {
            panel.error = ""
            panel.notice = (res && res.game_running)
                ? ("已发送「" + label + "」，游戏内约 0.3 秒生效")
                : ("已加入待执行队列「" + label + "」，进入游戏主界面后自动生效")
            refreshState()
        }, function (msg) {
            panel.error = msg
        })
    }

    onGameChanged: refreshState()
    Component.onCompleted: refreshState()

    Timer {
        interval: 1500
        repeat: true
        running: panel.visible && (panel.gameRunning || !!panel.active)
        onTriggered: panel.refreshState()
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 12
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Label {
                Layout.fillWidth: true
                text: panel.displayTitle
                color: "#e6edf3"
                font.pixelSize: 17
                font.bold: true
                elide: Text.ElideRight
            }
            Chip {
                text: panel.game && panel.game.favorite ? "♥ 已收藏" : "♡ 收藏"
                selected: !!(panel.game && panel.game.favorite)
                onClicked: panel.favoriteToggled()
            }
        }

        Label {
            Layout.fillWidth: true
            color: "#8b949e"
            font.pixelSize: 12
            text: "Steam · " + panel.playTimeText + (panel.stateData.mod_installed ? " · OmniBTD6 已就绪" : " · 未检测到 OmniBTD6.dll")
        }

        // 实时状态卡片
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: statusCol.implicitHeight + 14
            radius: 6
            color: "#0d1117"
            border.color: panel.modLive ? "#238636" : "#30363d"
            ColumnLayout {
                id: statusCol
                anchors.fill: parent
                anchors.margins: 8
                spacing: 3
                Label {
                    Layout.fillWidth: true
                    font.pixelSize: 12
                    font.bold: true
                    color: panel.modLive ? "#3fb950" : (panel.gameRunning ? "#d29922" : "#8b949e")
                    text: panel.modLive
                        ? (panel.st.in_game ? "● 游戏运行中（已在关卡内，支持实时热改）" : "● 游戏运行中（主界面，支持实时热改）")
                        : (panel.gameRunning ? "● 游戏启动中，等待 Mod 上线…" : "○ 未启动（可预先配置或排队指令，启动即生效）")
                }
                Label {
                    Layout.fillWidth: true
                    font.pixelSize: 12
                    color: "#c9d1d9"
                    visible: panel.modLive && !!panel.st.player_ready
                    text: "猴钞: " + Number(panel.st.monkey_money || 0).toLocaleString() + "   |   知识点: " + (panel.st.knowledge_points || 0)
                }
                Label {
                    Layout.fillWidth: true
                    font.pixelSize: 12
                    color: "#58a6ff"
                    visible: panel.modLive && !!panel.st.in_game
                    text: "局内 · 第 " + (panel.st.round || 0) + " 回合   |   金币: " + Math.round(panel.st.cash || 0).toLocaleString() + "   |   生命: " + Math.round(panel.st.health || 0)
                }
                Label {
                    Layout.fillWidth: true
                    font.pixelSize: 11
                    color: "#8b949e"
                    wrapMode: Text.Wrap
                    visible: !!(panel.st.last_action_message)
                    text: "最近执行: " + (panel.st.last_action_message || "")
                }
            }
        }

        ScrollView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

            ColumnLayout {
                width: parent.width - 12
                spacing: 8

                Label { text: "猴钞与成长（写入本地存档）"; color: "#8b949e"; font.pixelSize: 12; font.bold: true }
                Flow {
                    Layout.fillWidth: true
                    spacing: 6
                    Chip { text: "+10,000 猴钞"; selected: true; onClicked: panel.sendAction("add_monkey_money", 10000, "+10,000 猴钞") }
                    Chip { text: "+100,000 猴钞"; selected: true; onClicked: panel.sendAction("add_monkey_money", 100000, "+100,000 猴钞") }
                    Chip { text: "+10 知识点"; onClicked: panel.sendAction("add_knowledge_points", 10, "+10 知识点") }
                    Chip { text: "解锁全塔&英雄"; onClicked: panel.sendAction("unlock_all", 0, "解锁全塔与英雄") }
                }

                Label { text: "局内快捷指令"; color: "#8b949e"; font.pixelSize: 12; font.bold: true }
                Flow {
                    Layout.fillWidth: true
                    spacing: 6
                    Chip { text: "+5,000 金币"; enabled: panel.modLive && !!panel.st.in_game; onClicked: panel.sendAction("add_cash", 5000, "局内 +5,000 金币") }
                    Chip { text: "+50,000 金币"; enabled: panel.modLive && !!panel.st.in_game; onClicked: panel.sendAction("add_cash", 50000, "局内 +50,000 金币") }
                    Chip { text: "刷新技能CD"; enabled: panel.modLive && !!panel.st.in_game; onClicked: panel.sendAction("reset_abilities", 0, "刷新技能冷却") }
                }

                Label { text: "战斗加速倍率"; color: "#8b949e"; font.pixelSize: 12; font.bold: true }
                RowLayout {
                    spacing: 5
                    Repeater {
                        model: [1, 3, 5, 8, 10]
                        delegate: Chip {
                            required property var modelData
                            text: modelData + "x"
                            selected: Math.abs((panel.cfg.speed_multiplier || 1) - modelData) < 0.05
                            onClicked: panel.updateConfig({speed_multiplier: modelData})
                        }
                    }
                }
                Toggle {
                    text: "强制常驻倍速（无需点游戏右上角加速）"
                    checked: !!panel.cfg.speed_override_always
                    onToggled: panel.updateConfig({speed_override_always: checked})
                }

                Label { text: "便利性与局内开关"; color: "#8b949e"; font.pixelSize: 12; font.bold: true }
                Toggle {
                    text: "自动拾取香蕉 / 空投箱 / 生命"
                    checked: !!panel.cfg.auto_collect_pickups
                    onToggled: panel.updateConfig({auto_collect_pickups: checked})
                }
                Toggle {
                    text: "银行满额自动收集"
                    checked: !!panel.cfg.auto_collect_banks
                    onToggled: panel.updateConfig({auto_collect_banks: checked})
                }
                Toggle {
                    text: "无限生命（锁血不漏死）"
                    checked: !!panel.cfg.infinite_lives
                    onToggled: panel.updateConfig({infinite_lives: checked})
                }
                Toggle {
                    text: "自动施放冷却完毕的技能"
                    checked: !!panel.cfg.auto_activate_abilities
                    onToggled: panel.updateConfig({auto_activate_abilities: checked})
                }
                Toggle {
                    text: "放宽放塔重叠碰撞"
                    checked: !!panel.cfg.ignore_placement_overlap
                    onToggled: panel.updateConfig({ignore_placement_overlap: checked})
                }
                Toggle {
                    text: "无视水陆地形限制"
                    checked: !!panel.cfg.place_anywhere
                    onToggled: panel.updateConfig({place_anywhere: checked})
                }
                Toggle {
                    text: "在游戏画面内显示触屏悬浮胶囊"
                    checked: !!panel.cfg.show_in_game_overlay
                    onToggled: panel.updateConfig({show_in_game_overlay: checked})
                }

                Label { text: "新开局默认追加金币"; color: "#8b949e"; font.pixelSize: 12; font.bold: true }
                RowLayout {
                    spacing: 5
                    Repeater {
                        model: [[0, "关闭"], [50000, "5万"], [100000, "10万"], [500000, "50万"]]
                        delegate: Chip {
                            required property var modelData
                            text: modelData[1]
                            selected: Math.abs((panel.cfg.starting_bonus_cash || 0) - modelData[0]) < 1
                            onClicked: panel.updateConfig({starting_bonus_cash: modelData[0]})
                        }
                    }
                }

                Label { text: "过关猴钞倍率"; color: "#8b949e"; font.pixelSize: 12; font.bold: true }
                RowLayout {
                    spacing: 5
                    Repeater {
                        model: [1, 3, 5, 10]
                        delegate: Chip {
                            required property var modelData
                            text: modelData + "x"
                            selected: Math.abs((panel.cfg.monkey_money_multiplier || 1) - modelData) < 0.05
                            onClicked: panel.updateConfig({monkey_money_multiplier: modelData})
                        }
                    }
                }

                Label { text: "防御塔经验倍率"; color: "#8b949e"; font.pixelSize: 12; font.bold: true }
                RowLayout {
                    spacing: 5
                    Repeater {
                        model: [1, 3, 5, 10]
                        delegate: Chip {
                            required property var modelData
                            text: modelData + "x"
                            selected: Math.abs((panel.cfg.tower_xp_multiplier || 1) - modelData) < 0.05
                            onClicked: panel.updateConfig({tower_xp_multiplier: modelData})
                        }
                    }
                }
            }
        }

        Label {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            font.pixelSize: 11
            visible: !!(panel.error || panel.notice)
            color: panel.error ? "#f85149" : "#3fb950"
            text: panel.error || panel.notice
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            PrimaryButton {
                Layout.fillWidth: true
                text: panel.busy ? "启动中…" : (panel.gameRunning ? "游戏运行中" : (panel.active ? "已有其他游戏在运行" : "开始游戏"))
                enabled: !panel.busy && !panel.active && !panel.gameRunning
                onClicked: panel.launchRequested()
            }
            Chip {
                text: "停止"
                visible: panel.gameRunning
                onClicked: panel.stopRequested()
            }
        }
    }
}
