// cmux-sidebar-tips: draws the sidebar's tooltips.
//
// cmux gives a custom sidebar no tooltips, and nothing a sidebar draws can leave it. So
// sidebar.js puts a tip's text in the hovered row, unseen, behind an invisible mark (`Tip`).
// When the pointer rests over the sidebar, this reads that text through Accessibility and
// shows it in a window of its own, in the material and font of macOS's own tooltips.
//
// It asks cmux only once per rest of the pointer, plus once per `watch` while a tip is up.
// It reads nothing but elements of cmux's sidebar and keeps nothing. Needs the Accessibility
// permission. `--check` says whether it has it.

import AppKit
import ApplicationServices

let mark: Character = "\u{2063}"        // TIP_MARK in sidebar.js
let bundleID = "com.cmuxterm.app"
let rest = 0.7                          // seconds the pointer rests before a tip
let restAfterTip = 0.15                 // the same just after another tip, going from row to row
let watch = 0.15                        // how often a shown tip checks that its row is still hovered
let longest = 10.0                      // a tip goes away by itself

// MARK: - Finding the tip

final class Sidebar {
    let app: AXUIElement
    private var list: AXUIElement?      // the sidebar's scroll area

    init(pid: pid_t) {
        app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.5)
    }

    static func value(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    static func children(_ e: AXUIElement) -> [AXUIElement] { value(e, kAXChildrenAttribute) as? [AXUIElement] ?? [] }

    /// Role, frame and value in one question.
    static func look(_ e: AXUIElement) -> (role: String, frame: CGRect, text: String?)? {
        var r: CFArray?
        let names = [kAXRoleAttribute, kAXPositionAttribute, kAXSizeAttribute, kAXValueAttribute] as CFArray
        guard AXUIElementCopyMultipleAttributeValues(e, names, [], &r) == .success, let a = r as? [AnyObject], a.count == 4,
              CFGetTypeID(a[1]) == AXValueGetTypeID(), CFGetTypeID(a[2]) == AXValueGetTypeID() else { return nil }
        var p = CGPoint.zero, s = CGSize.zero
        AXValueGetValue(a[1] as! AXValue, .cgPoint, &p)
        AXValueGetValue(a[2] as! AXValue, .cgSize, &s)
        return (a[0] as? String ?? "", CGRect(origin: p, size: s), a[3] as? String)
    }

    /// The sidebar under the point: the scroll area at the window's left edge.
    private func area(at point: CGPoint) -> AXUIElement? {
        if let l = list, let now = Self.look(l) { return now.frame.contains(point) ? l : nil }
        list = nil
        guard let w = Self.value(app, kAXFocusedWindowAttribute) ?? Self.value(app, kAXMainWindowAttribute) else { return nil }
        let window = w as! AXUIElement
        guard let edge = Self.look(window)?.frame.minX else { return nil }
        var level = [window]
        for _ in 0..<4 {
            var next: [AXUIElement] = []
            for c in level.flatMap(Self.children) {
                guard let l = Self.look(c) else { continue }
                if l.role == kAXScrollAreaRole, abs(l.frame.minX - edge) < 5 {
                    list = c
                    return l.frame.contains(point) ? c : nil
                }
                if l.role == kAXGroupRole { next.append(c) }
            }
            level = next
        }
        return nil
    }

    /// The hovered row's tip. Only a hovered row has one in the tree, so of several (a row
    /// fading out as the next lights up) the nearest is the pointer's. In cmux's own window a
    /// tip's frame can be null (at infinity, no size). Such a tip counts as the pointer's: its
    /// place in the list says nothing, since Accessibility sorts the list by position.
    func tip(at point: CGPoint) -> (element: AXUIElement, text: String)? {
        guard let area = area(at: point) else { return nil }
        var best: (element: AXUIElement, text: String, far: CGFloat)?
        for c in Self.children(area) {
            guard let l = Self.look(c), let t = l.text, t.first == mark, t.count > 1 else { continue }
            let far = l.frame.isNull ? 0 : abs(l.frame.midY - point.y)
            if far < 80, far < best?.far ?? .infinity { best = (c, String(t.dropFirst()), far) }
        }
        return best.map { ($0.element, $0.text) }
    }

    static func still(_ e: AXUIElement, says text: String) -> Bool { (value(e, kAXValueAttribute) as? String)?.dropFirst() == text[...] }
}

// MARK: - The window

final class TipWindow {
    let panel = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
    private let label = NSTextField(wrappingLabelWithString: "")
    private let inset = NSSize(width: 7, height: 4)

    init() {
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.helpWindow)))   // where macOS puts its own
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient, .ignoresCycle]
        let back = NSVisualEffectView()
        back.material = .toolTip
        back.blendingMode = .behindWindow
        back.state = .active
        back.wantsLayer = true
        back.layer?.cornerRadius = 6
        back.layer?.cornerCurve = .continuous
        back.layer?.masksToBounds = true
        label.font = .toolTipsFont(ofSize: 0)
        label.textColor = .labelColor
        label.isSelectable = false
        back.addSubview(label)
        panel.contentView = back
    }

    /// Below and right of the pointer, like macOS's, and moved to stay on its screen.
    func show(_ text: String, at mouse: NSPoint) {
        label.stringValue = text
        let size = label.cell!.cellSize(forBounds: NSRect(x: 0, y: 0, width: 300, height: 1000))
        label.frame = NSRect(x: inset.width, y: inset.height, width: ceil(size.width), height: ceil(size.height))
        var f = NSRect(x: mouse.x + 6, y: mouse.y - 18 - size.height - inset.height * 2,
                       width: ceil(size.width) + inset.width * 2, height: ceil(size.height) + inset.height * 2)
        if let s = (NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main)?.visibleFrame {
            f.origin.x = max(s.minX + 2, min(f.minX, s.maxX - f.width - 2))
            if f.minY < s.minY + 2 { f.origin.y = mouse.y + 8 }
        }
        panel.setFrame(f, display: true)
        panel.alphaValue = 1
        panel.orderFrontRegardless()
    }

    func hide() { panel.orderOut(nil) }
}

// MARK: - Watching the pointer

final class Tips {
    private let window = TipWindow()
    private var sidebar: (pid: pid_t, tree: Sidebar)?
    private var resting: Timer?
    private var shown: (element: AXUIElement, text: String, since: Date, keys: UInt32)?
    private var watching: Timer?
    private var hiddenAt = Date.distantPast
    private var keys: UInt32 { CGEventSource.counterForEventType(.combinedSessionState, eventType: .keyDown) }

    func start() {
        NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved]) { [weak self] _ in self?.moved() }
        NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown, .scrollWheel, .leftMouseDragged]) { [weak self] _ in
            self?.resting?.invalidate()
            self?.hide()
            self?.hiddenAt = .distantPast
        }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] _ in
            self?.resting?.invalidate()
            self?.hide()
        }
    }

    private var cmux: NSRunningApplication? {
        let front = NSWorkspace.shared.frontmostApplication
        return front?.bundleIdentifier == bundleID ? front : nil
    }

    private func moved() {
        guard shown == nil else { return }  // `check` ends it when its row does
        resting?.invalidate()
        let wait = Date().timeIntervalSince(hiddenAt) < 0.5 ? restAfterTip : rest
        resting = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { [weak self] _ in self?.rested() }
    }

    private func rested() {
        guard let app = cmux else { return }
        if sidebar?.pid != app.processIdentifier { sidebar = (app.processIdentifier, Sidebar(pid: app.processIdentifier)) }
        let mouse = NSEvent.mouseLocation   // from the bottom left; Accessibility counts from the top left
        let top = NSScreen.screens.first?.frame.height ?? 0
        guard let tip = sidebar?.tree.tip(at: CGPoint(x: mouse.x, y: top - mouse.y)) else { return }
        shown = (tip.element, tip.text, Date(), keys)
        window.show(tip.text, at: mouse)
        watching = Timer.scheduledTimer(withTimeInterval: watch, repeats: true) { [weak self] _ in self?.check() }
    }

    private func check() {
        guard let s = shown else { return }
        if cmux == nil || keys != s.keys || Date().timeIntervalSince(s.since) > longest || !Sidebar.still(s.element, says: s.text) { hide() }
    }

    private func hide() {
        guard shown != nil else { return }
        watching?.invalidate()
        shown = nil
        hiddenAt = Date()
        window.hide()
    }
}

// MARK: - Main

if CommandLine.arguments.contains("--check") {
    print(AXIsProcessTrusted() ? "allowed" : "not allowed")
    exit(AXIsProcessTrusted() ? 0 : 1)
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)     // no Dock icon, no menu bar, never in front
let tips = Tips()
// macOS shows its permission dialog once; the answer is then looked up until it is yes.
if AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary) {
    tips.start()
} else {
    Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { t in
        if AXIsProcessTrusted() { t.invalidate(); tips.start() }
    }
}
app.run()
