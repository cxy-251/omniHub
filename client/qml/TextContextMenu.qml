import QtQuick
import QtQuick.Controls

// 为 TextArea / TextField 提供统一的暗色右键菜单（Qt Quick Basic 样式默认没有自带右键菜单）。
// 仅拦截右键点击，不影响左键光标定位、拖选文字和滚轮滚动。
Item {
    id: root
    required property var target
    property bool readOnly: !!(target && target.readOnly)
    signal emptyClipboard()

    anchors.fill: parent

    Component.onCompleted: {
        if (root.target && "persistentSelection" in root.target) {
            root.target.persistentSelection = true
        }
    }

    property bool hasSelection: false
    property bool hasText: false

    function syncMenuState() {
        if (!root.target) return
        root.hasSelection = String(root.target.selectedText || "").length > 0
        root.hasText = String(root.target.text || "").length > 0
    }

    TapHandler {
        acceptedButtons: Qt.RightButton
        onTapped: function (eventPoint) {
            if (!root.target) return
            root.syncMenuState()
            menu.popup(root, eventPoint.position.x, eventPoint.position.y)
        }
    }

    component DarkMenuItem: MenuItem {
        id: item
        height: visible ? 30 : 0
        leftPadding: 12
        rightPadding: 12
        topPadding: 0
        bottomPadding: 0
        contentItem: Label {
            text: item.text
            font.pixelSize: 12
            verticalAlignment: Text.AlignVCenter
            color: !item.enabled ? "#6e7681" : (item.highlighted ? "#e6edf3" : "#c9d1d9")
        }
        background: Rectangle {
            color: item.highlighted && item.enabled ? "#1f2a3a" : "transparent"
            radius: 4
        }
    }

    Menu {
        id: menu
        padding: 4
        background: Rectangle {
            implicitWidth: 136
            color: "#161b22"
            border.color: "#30363d"
            radius: 6
        }

        DarkMenuItem {
            text: "粘贴"
            visible: !root.readOnly
            onTriggered: {
                if (!root.target) return
                var clip = backendApi.clipboardText()
                if (clip === "") {
                    root.emptyClipboard()
                    return
                }
                root.target.forceActiveFocus()
                root.target.paste()
            }
        }
        DarkMenuItem {
            text: "剪切"
            visible: !root.readOnly
            enabled: root.hasSelection
            onTriggered: {
                if (!root.target) return
                root.target.forceActiveFocus()
                root.target.cut()
            }
        }
        DarkMenuItem {
            text: "复制"
            enabled: root.hasSelection
            onTriggered: {
                if (!root.target) return
                root.target.forceActiveFocus()
                root.target.copy()
            }
        }
        DarkMenuItem {
            text: "全选"
            enabled: root.hasText
            onTriggered: {
                if (!root.target) return
                root.target.forceActiveFocus()
                root.target.selectAll()
            }
        }
        DarkMenuItem {
            text: "清空"
            visible: !root.readOnly
            enabled: root.hasText
            onTriggered: {
                if (!root.target) return
                root.target.forceActiveFocus()
                root.target.clear()
            }
        }
    }
}
