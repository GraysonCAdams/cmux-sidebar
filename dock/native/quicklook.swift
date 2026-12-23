// quicklook: opens macOS Quick Look on one file, in front of every other window.
//
// `qlmanage -p` started by the viewer (a background Node process) opens no
// visible panel, so the viewer runs this instead. It becomes a menu-bar-less
// accessory app, activates itself and shows the shared QLPreviewPanel; it
// exits when the panel closes (Space, Escape or the close button).
//
// The viewer compiles it to <state dir>/bin/quicklook on first use, and again
// whenever this file is newer (see quickLook() in src/server.ts).

import AppKit
import Quartz

final class Preview: NSObject, NSApplicationDelegate, QLPreviewPanelDataSource, QLPreviewPanelDelegate {
  let url: URL
  init(url: URL) { self.url = url }

  func applicationDidFinishLaunching(_ note: Notification) {
    NSApp.activate(ignoringOtherApps: true)
    guard let panel = QLPreviewPanel.shared() else { exit(1) }
    panel.dataSource = self
    panel.delegate = self
    panel.makeKeyAndOrderFront(nil)
    NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: panel, queue: .main) { _ in
      NSApp.terminate(nil)
    }
  }

  func numberOfPreviewItems(in panel: QLPreviewPanel!) -> Int { 1 }
  func previewPanel(_ panel: QLPreviewPanel!, previewItemAt index: Int) -> QLPreviewItem! { url as NSURL }
}

let args = CommandLine.arguments
guard args.count == 2, FileManager.default.fileExists(atPath: args[1]) else {
  FileHandle.standardError.write("usage: quicklook <file>\n".data(using: .utf8)!)
  exit(2)
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = Preview(url: URL(fileURLWithPath: args[1]))
app.delegate = delegate
app.run()
