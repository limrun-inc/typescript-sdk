import XCTest

/// Plays scenarios on the simulator and writes what iOS shows. Scripts/record-ios.sh prepares the apps and the plan.
///
/// Each line of the plan holds a bundle identifier, a scenario file and the folder for its recordings.
@MainActor final class RecorderTests: XCTestCase {
    override func setUp() { continueAfterFailure = true }

    /// Turns the device the way `SIDE` says. Scripts/record-devices.sh uses it, because simctl cannot.
    func testTurn() throws {
        let isLandscape = ProcessInfo.processInfo.environment["SIDE"] == "landscape"
        XCUIDevice.shared.orientation = isLandscape ? .landscapeLeft : .portrait
    }

    func testRecord() throws {
        let environment = ProcessInfo.processInfo.environment
        let plan = try String(contentsOfFile: XCTUnwrap(environment["PLAN"]), encoding: .utf8)
        for line in plan.split(separator: "\n") {
            let parts = line.split(separator: "\t").map(String.init)
            let player = Player(app: XCUIApplication(bundleIdentifier: parts[0]), output: URL(fileURLWithPath: parts[2]))
            do {
                try player.play(Scenario(file: URL(fileURLWithPath: parts[1])))
                print("RECORDED \(parts[2])")
            } catch {
                print("FAILED \(parts[1]): \(error)")
                XCTFail("\(parts[1]): \(error)")
            }
        }
    }
}

@MainActor private struct Player {
    struct Problem: Error, CustomStringConvertible { let description: String }

    let app: XCUIApplication
    let output: URL

    func play(_ scenario: Scenario) throws {
        XCUIDevice.shared.appearance = .light
        app.launchArguments = ["-AppleLanguages", "(en-US)", "-AppleLocale", "en_US"]
        app.launch()
        for line in scenario.lines {
            let start = Date()
            do {
                try perform(line.step)
                print(String(format: "STEP %@:%d %.1f s", scenario.name, line.number, Date().timeIntervalSince(start)))
            } catch {
                let screen = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).png")
                print(app.debugDescription)
                try? XCUIScreen.main.screenshot().pngRepresentation.write(to: screen)
                app.terminate()
                throw Problem(description: "line \(line.number): \(error). Screen: \(screen.path)")
            }
        }
        app.terminate()
    }

    private func perform(_ step: Scenario.Step) throws {
        switch step {
        case .tap(let name): center(try find(name)).tap()
        case .type(let text, let field):
            center(try find(field)).tap()
            app.typeText(text)
        case .submit: app.typeText("\n")
        case .drag(let name, let x, let y):
            let start = center(try find(name))
            // iOS starts a drag after about 10 pt, which the app still sees as part of it.
            start.press(
                forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: x, dy: y)), withVelocity: .slow,
                thenHoldForDuration: 0.3)
        case .swipe(let name, let direction):
            let offsets: [Scenario.Direction: CGVector] = [
                .left: CGVector(dx: -160, dy: 0), .right: CGVector(dx: 160, dy: 0),
                .up: CGVector(dx: 0, dy: -160), .down: CGVector(dx: 0, dy: 160),
            ]
            let start = center(try find(name))
            start.press(
                forDuration: 0.02, thenDragTo: start.withOffset(offsets[direction]!), withVelocity: .fast,
                thenHoldForDuration: 0)
        case .slide(let name, let share):
            let named = app.sliders[name]
            (named.exists ? named : app.sliders.firstMatch).adjust(toNormalizedSliderPosition: share)
        case .scroll(let distance):
            let start = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .withOffset(CGVector(dx: 0, dy: distance / 2))
            let extra = distance > 0 ? 10.0 : -10
            start.press(
                forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -distance - extra)),
                withVelocity: .slow, thenHoldForDuration: 0.3)
        case .see(let name): _ = try find(name)
        case .notSee(let name):
            let end = Date().addingTimeInterval(5)
            while !matches(name).isEmpty {
                if Date() > end { throw Problem(description: "still sees “\(name)”") }
            }
        case .wait(let seconds): Thread.sleep(forTimeInterval: seconds)
        case .appearance(let dark):
            XCUIDevice.shared.appearance = dark ? .dark : .light
            Thread.sleep(forTimeInterval: 1.5)
        case .relaunch:
            // The app saves its settings a moment after they change.
            Thread.sleep(forTimeInterval: 1)
            app.terminate()
            app.launch()
        case .film(let name, let action): try film(name, action)
        case .snapshot(let name): try record(name)
        }
    }

    /// Asks Scripts/record-ios.sh to record the screen in slow motion while something happens.
    private func film(_ name: String, _ action: Scenario.Step) throws {
        guard action.isSlowedOnIOS, let folder = ProcessInfo.processInfo.environment["FILMS"] else {
            return try perform(action)
        }
        // What to press is found first, since looking is slow and would be on the video.
        var act = { try perform(action) }
        if case .tap(let target) = action {
            let place = center(try find(target))
            act = { place.tap() }
        }
        let files = URL(fileURLWithPath: folder)
        let (request, ready, done) = (
            files.appendingPathComponent("request"), files.appendingPathComponent("ready"),
            files.appendingPathComponent("done")
        )
        try output.appendingPathComponent(name + ".ios.mp4").path.write(to: request, atomically: true, encoding: .utf8)
        try wait(for: ready, toExist: true)
        try act()
        // Slow motion makes half a second of animation take five.
        var last = Data()
        var still = 0
        for _ in 0..<60 where still < 3 {
            Thread.sleep(forTimeInterval: 0.4)
            let now = XCUIScreen.main.screenshot().pngRepresentation
            still = now == last ? still + 1 : 0
            last = now
        }
        try Data().write(to: done)
        try wait(for: ready, toExist: false)
    }

    private func wait(for file: URL, toExist: Bool) throws {
        let end = Date().addingTimeInterval(20)
        while FileManager.default.fileExists(atPath: file.path) != toExist {
            if Date() > end { throw Problem(description: "The screen was not recorded") }
            Thread.sleep(forTimeInterval: 0.02)
        }
    }

    /// Something on the screen, as assistive technology sees it.
    private struct Thing {
        let kind: XCUIElement.ElementType
        let frame: CGRect
    }

    private func press(_ point: CGPoint) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: point.x, dy: point.y))
    }

    private func center(_ thing: Thing) -> XCUICoordinate { press(CGPoint(x: thing.frame.midX, y: thing.frame.midY)) }

    /// A toggle is a switch around its label that holds the actual switch, which has no name.
    private static func innerSwitch(_ element: any XCUIElementSnapshot) -> (any XCUIElementSnapshot)? {
        guard element.elementType == .switch else { return nil }
        func first(_ element: any XCUIElementSnapshot) -> (any XCUIElementSnapshot)? {
            for child in element.children {
                if child.elementType == .switch { return child }
                if let found = first(child) { return found }
            }
            return nil
        }
        return first(element)
    }

    /// What people would call by a name, the frontmost first, from a single look at the screen.
    private func matches(_ name: String) -> [Thing] {
        guard let snapshot = try? app.snapshot() else { return [] }
        let screen = snapshot.frame
        var exact: [Thing] = []
        var part: [Thing] = []
        func visit(_ element: any XCUIElementSnapshot) {
            if element.elementType == .keyboard { return }
            let inner = Self.innerSwitch(element)
            let thing = Thing(kind: element.elementType, frame: (inner ?? element).frame)
            if thing.frame.width > 0, thing.frame.intersects(screen) {
                // The back button has the title of the screen before as its label.
                let back = element.identifier == "BackButton" ? "Back" : ""
                let names = [back, element.label, element.placeholderValue ?? "", element.value as? String ?? ""]
                if names.contains(name) {
                    exact.append(thing)
                } else if element.label.components(separatedBy: ", ").contains(name) {
                    // Rows and buttons join the texts inside them into one label.
                    part.append(thing)
                }
            }
            for child in element.children { visit(child) }
        }
        visit(snapshot)
        // A control and the text inside it can have the same name, and the text alone may not react.
        let controls: Set<XCUIElement.ElementType> = [.button, .switch, .slider, .textField, .secureTextField]
        let isControl = { (thing: Thing) in controls.contains(thing.kind) }
        return exact.filter(isControl).reversed() + exact.filter { !isControl($0) }.reversed() + part.reversed()
    }

    /// Waits until something has appeared and stands still.
    private func find(_ name: String) throws -> Thing {
        let end = Date().addingTimeInterval(5)
        var last: CGRect?
        var looks = 0
        // Looking can take seconds on a busy machine, so time alone does not end this.
        while Date() < end || looks < 5 {
            let found = matches(name).first
            if let found, let last, abs(found.frame.midX - last.midX) + abs(found.frame.midY - last.midY) < 0.5 {
                return found
            }
            last = found?.frame
            looks += 1
        }
        throw Problem(description: "cannot find “\(name)”")
    }

    private func record(_ name: String) throws {
        // Some changes, such as the one to dark, start late. So the screen has to stand still for a while.
        var last = Data()
        var still = 0
        for _ in 0..<20 where still < 2 {
            Thread.sleep(forTimeInterval: 0.4)
            let now = XCUIScreen.main.screenshot().pngRepresentation
            still = now == last ? still + 1 : 0
            last = now
        }
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        let image = XCUIScreen.main.screenshot().image
        // Two pixels per point, like the web recordings.
        let format = UIGraphicsImageRendererFormat()
        format.scale = 2
        format.opaque = true
        format.preferredRange = .standard
        let size = CGSize(width: image.size.width, height: image.size.height)
        let png = UIGraphicsImageRenderer(size: size, format: format).pngData { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        try png.write(to: output.appendingPathComponent(name + ".ios.png"))

        let screen = CGRect(origin: .zero, size: size)
        var items: [ScreenLayout.Item] = []
        func visit(_ element: any XCUIElementSnapshot) {
            let kinds: [XCUIElement.ElementType: String] = [.staticText: "text", .button: "button", .switch: "button"]
            let inner = Self.innerSwitch(element)
            let f = (inner ?? element).frame
            if let kind = kinds[element.elementType], !element.label.isEmpty, !f.isEmpty, f.intersects(screen) {
                items.append(.init(kind: kind, name: element.label, frame: [f.minX, f.minY, f.width, f.height]))
            }
            for child in element.children { visit(child) }
        }
        visit(try app.snapshot())
        try ScreenLayout(items).text.write(
            to: output.appendingPathComponent(name + ".ios.layout"), atomically: true, encoding: .utf8)
    }
}
