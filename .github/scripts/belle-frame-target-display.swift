// CI desktop provisioning only. The native browser retains every capture/fit gate.
import AppKit
import CoreGraphics
import Foundation

struct DisplayFailure: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

func modeReceipt(_ mode: CGDisplayMode?) -> [String: Any] {
    guard let mode else { return ["available": false] }
    let refresh: Any = mode.refreshRate.isFinite ? mode.refreshRate as Any : NSNull()
    return ["available": true, "id": mode.ioDisplayModeID,
            "width": mode.width, "height": mode.height,
            "pixelWidth": mode.pixelWidth, "pixelHeight": mode.pixelHeight,
            "oneToOneBacking": mode.width == mode.pixelWidth && mode.height == mode.pixelHeight,
            "refreshRate": refresh,
            "ioFlags": mode.ioFlags, "desktopUsable": mode.isUsableForDesktopGUI()]
}

func rectangle(_ rect: CGRect) -> [String: Double] {
    ["x": Double(rect.origin.x), "y": Double(rect.origin.y),
     "width": Double(rect.width), "height": Double(rect.height)]
}

@MainActor
func observeDisplay(_ display: CGDirectDisplayID) -> (mode: CGDisplayMode?, bounds: CGRect, screenFrame: CGRect?, receipt: [String: Any]) {
    let mode = CGDisplayCopyDisplayMode(display), bounds = CGDisplayBounds(display)
    // Reacquire by display ID; NSScreen.main can refer to a different focused screen.
    let screen = NSScreen.screens.first {
        ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == display
    }
    var appKit: [String: Any] = ["available": screen != nil]
    if let screen {
        appKit["frame"] = rectangle(screen.frame)
        appKit["visibleFrame"] = rectangle(screen.visibleFrame)
        appKit["backingScaleFactor"] = Double(screen.backingScaleFactor)
    }
    return (mode, bounds, screen?.frame,
            ["mode": modeReceipt(mode), "quartzBounds": rectangle(bounds), "appKit": appKit])
}

func save(_ report: [String: Any], to url: URL) throws {
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    let data = try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys])
    try data.write(to: url, options: .atomic)
}

// Script entry runs synchronously on the main thread; make AppKit isolation explicit.
MainActor.assumeIsolated {
    guard CommandLine.arguments.count == 2 else {
        fputs("Usage: swift belle-frame-target-display.swift REPORT.json\n", stderr)
        exit(64)
    }
    let reportURL = URL(fileURLWithPath: CommandLine.arguments[1])
    let environment = ProcessInfo.processInfo.environment
    let minimumWidth = 1600, minimumHeight = 1200
    var report: [String: Any] = [
        "version": 1, "status": "starting", "phase": "enumerate",
        "device": environment["FRAME_TARGET_DEVICE"] ?? "unknown",
        "workflowSha": environment["GITHUB_SHA"] ?? "unavailable",
        "runnerArchitecture": environment["RUNNER_ARCH"] ?? "unavailable",
        "operatingSystem": ProcessInfo.processInfo.operatingSystemVersionString,
        "configurationScope": "login-session", "minimumLogicalSize": ["width": minimumWidth, "height": minimumHeight],
        "selectionPolicy": "Advertised desktop-usable modes; prefer 1x backing, then smallest adequate logical area, then closest known refresh rate.",
        "coordinateSystems": ["quartzBounds": "global display points; upper-left main-display origin",
                              "appKit": "global screen points; lower-left origin; visibleFrame excludes menu bar and Dock"],
        "availableModes": [], "configurationResults": [], "readbacks": []
    ]

    do {
        try save(report, to: reportURL)
        _ = NSApplication.shared.setActivationPolicy(.prohibited)
        let display = CGMainDisplayID()
        report["displayID"] = display
        guard display != kCGNullDirectDisplay, CGDisplayIsActive(display) != 0 else {
            throw DisplayFailure(message: "No active main display is available")
        }
        let before = observeDisplay(display)
        report["before"] = before.receipt
        let options = [kCGDisplayShowDuplicateLowResolutionModes as String: true] as CFDictionary
        guard let modes = CGDisplayCopyAllDisplayModes(display, options) as? [CGDisplayMode] else {
            throw DisplayFailure(message: "CoreGraphics did not return advertised display modes")
        }
        report["availableModes"] = modes.map { modeReceipt($0) }
        try save(report, to: reportURL)
        let currentRefresh = before.mode?.refreshRate ?? 0
        let adequate = modes.filter { $0.isUsableForDesktopGUI() && $0.width >= minimumWidth && $0.height >= minimumHeight }
        let ranked = adequate.sorted { a, b in
            let oneA = a.width == a.pixelWidth && a.height == a.pixelHeight
            let oneB = b.width == b.pixelWidth && b.height == b.pixelHeight
            if oneA != oneB { return oneA }
            if a.width * a.height != b.width * b.height { return a.width * a.height < b.width * b.height }
            let knownRefresh = currentRefresh.isFinite && currentRefresh > 0
            let deltaA = knownRefresh && a.refreshRate.isFinite && a.refreshRate > 0 ? abs(a.refreshRate - currentRefresh) : Double.infinity
            let deltaB = knownRefresh && b.refreshRate.isFinite && b.refreshRate > 0 ? abs(b.refreshRate - currentRefresh) : Double.infinity
            if deltaA != deltaB { return deltaA < deltaB }
            return a.ioDisplayModeID < b.ioDisplayModeID
        }
        guard let selected = ranked.first else {
            throw DisplayFailure(message: "No advertised desktop-usable mode provides at least \(minimumWidth)x\(minimumHeight) logical points")
        }
        report["selected"] = modeReceipt(selected)
        report["phase"] = "configure"
        try save(report, to: reportURL)

        var configuration: CGDisplayConfigRef?
        var results: [[String: Any]] = []
        let begin = CGBeginDisplayConfiguration(&configuration)
        results.append(["operation": "begin", "code": begin.rawValue])
        report["configurationResults"] = results
        guard begin == .success, let configuration else {
            throw DisplayFailure(message: "CGBeginDisplayConfiguration failed: " + String(begin.rawValue))
        }
        var consumed = false
        do {
            defer {
                if !consumed {
                    let cancel = CGCancelDisplayConfiguration(configuration)
                    results.append(["operation": "cancel", "code": cancel.rawValue])
                    report["configurationResults"] = results
                }
            }
            try save(report, to: reportURL)
            let configure = CGConfigureDisplayWithDisplayMode(configuration, display, selected, nil)
            results.append(["operation": "configure-mode", "code": configure.rawValue])
            report["configurationResults"] = results
            guard configure == .success else {
                throw DisplayFailure(message: "CGConfigureDisplayWithDisplayMode failed: " + String(configure.rawValue))
            }
            try save(report, to: reportURL)
            // Complete invalidates the transaction even on failure. Never cancel/reuse it afterwards.
            // forSession survives this helper's exit without changing permanent user preferences.
            let complete = CGCompleteDisplayConfiguration(configuration, .forSession)
            consumed = true
            results.append(["operation": "complete-for-session", "code": complete.rawValue])
            report["configurationResults"] = results
            guard complete == .success else {
                throw DisplayFailure(message: "CGCompleteDisplayConfiguration failed: " + String(complete.rawValue))
            }
        }
        report["phase"] = "readback"
        try save(report, to: reportURL)
        let deadline = ProcessInfo.processInfo.systemUptime + 10
        var readbacks: [[String: Any]] = [], stable = 0
        repeat {
            // Let AppKit consume screen-change notifications; never reuse a cached NSScreen.
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.2))
            let actual = observeDisplay(display)
            readbacks.append(actual.receipt)
            report["readbacks"] = readbacks
            report["after"] = actual.receipt
            let current = actual.mode
            let modeMatches = current?.ioDisplayModeID == selected.ioDisplayModeID &&
                current?.width == selected.width && current?.height == selected.height &&
                current?.pixelWidth == selected.pixelWidth && current?.pixelHeight == selected.pixelHeight
            let logicalSizeMatches = actual.bounds.width >= CGFloat(minimumWidth) && actual.bounds.height >= CGFloat(minimumHeight)
            let appKitMatches = actual.screenFrame?.width == actual.bounds.width && actual.screenFrame?.height == actual.bounds.height
            stable = modeMatches && logicalSizeMatches && appKitMatches ? stable + 1 : 0
            if stable >= 2 { break }
        } while ProcessInfo.processInfo.systemUptime < deadline
        guard stable >= 2 else {
            throw DisplayFailure(message: "Selected display mode and logical desktop did not settle within 10 seconds")
        }
        report["status"] = "ready"
        report["phase"] = "complete"
        report["note"] = "Actual work area is recorded; the unchanged native browser validates viewport plus its measured chrome insets."
        try save(report, to: reportURL)
        print("Frame-target display ready; receipt: " + reportURL.path)
    } catch {
        report["status"] = "failed"
        report["failure"] = error.localizedDescription
        do { try save(report, to: reportURL) }
        catch { fputs("Could not save display failure receipt: " + error.localizedDescription + "\n", stderr) }
        fputs("Frame-target display provisioning failed: " + String(describing: report["failure"] ?? error.localizedDescription) + "\n", stderr)
        exit(1)
    }
}
