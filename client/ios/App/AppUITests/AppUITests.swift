import XCTest

/// Plays the real app on an iPhone simulator, by touch, as a player would (docs/IOS.md).
/// The workflow "iPhone test build" runs it, with the game server running on the same Mac.
final class AppUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = false
        app.launch()
    }

    /// A game with a bot: it needs no server, and it is still there after going back, after the home screen, and after the app was closed.
    func testGameOnOneScreen() {
        openGameOnOneScreen()
        find("+ Add bot").tap()
        picture("1 setup")
        find("Start game").tap()

        let dice = app.webViews.buttons["Roll the dice"]
        XCTAssertTrue(dice.waitForExistence(timeout: 60), "The game didn't start")
        picture("2 the game starts")

        var rolls = 0
        let end = Date().addingTimeInterval(150)
        while rolls < 4 && Date() < end {
            if dice.exists && dice.isHittable {
                dice.tap()
                rolls += 1
            } else {
                press(["Buy", "End turn", "Pay"])
            }
            sleep(1)
        }
        XCTAssertGreaterThanOrEqual(rolls, 4, "The game stopped moving")
        picture("3 the game after four rolls")

        XCUIDevice.shared.press(.home)
        sleep(2)
        app.activate()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 10))
        XCTAssertFalse(find("Start game", wait: 3, required: false).exists, "The game was gone after the home screen")

        app.terminate()
        app.launch()
        openGameOnOneScreen()
        XCTAssertFalse(find("Start game", wait: 5, required: false).exists, "The game wasn't saved")
        picture("4 the saved game, after the app was closed")
    }

    /// An iPhone has no Back button: a swipe from the left edge goes back, and a short one doesn't.
    /// Its name puts it first (they run by name): with a saved game from another test there is no "Start game".
    func testBackSwipe() {
        openGameOnOneScreen()
        _ = find("Start game")
        swipeFromLeftEdge(to: 0.12)
        XCTAssertTrue(find("Start game").exists, "A short swipe went back")
        swipeFromLeftEdge(to: 0.8)
        XCTAssertTrue(find("Quick Play").exists, "The swipe didn't go back to the home page")

        // A part of the home page closes like a window.
        find("How to play").tap()
        find("Got it")
        swipeFromLeftEdge(to: 0.8)
        XCTAssertTrue(find("Quick Play").exists, "The swipe didn't close a part of the home page")
    }

    /// Online: a room on the server, the invite link, the seat after the app was closed, and a voice message.
    func testOnlineRoom() {
        createRoom(firstTime: true)
        find("Waiting for 2 players")
        picture("7 the waiting room")
        find("Invite").tap()
        // The iPhone's own share sheet, with the link in it.
        let sheet = app.otherElements["ActivityListView"]
        let copy = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Copy")).firstMatch
        let shared = waitUntil(20) { sheet.exists || copy.exists }
        picture("8 sharing the invite link")
        XCTAssertTrue(shared, "The share sheet didn't open")
        let close = app.buttons["Close"].firstMatch
        close.exists ? close.tap() : app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        XCTAssertTrue(waitUntil(10) { !sheet.exists && !copy.exists }, "The share sheet stayed open")

        swipeFromLeftEdge(to: 0.8)
        XCTAssertTrue(find("Waiting for 2 players").exists, "A swipe left the room")

        let closed = Date() // before closing it: the server counts from the moment the connection drops
        app.terminate()
        app.launch()
        XCTAssertTrue(waitUntil(60) { self.shows("Waiting for 2 players") || self.shows("out of the room") }, "The app didn't come back")
        if shows("out of the room") {
            // The server keeps a seat in the waiting room for 30 s, and GitHub's Macs can take longer to open the app.
            XCTAssertGreaterThan(Date().timeIntervalSince(closed), 30, "The seat was gone too soon after the app was closed")
            picture("9 the seat was gone after 30 seconds")
            find("Go to the home page").tap()
            createRoom(firstTime: false)
            find("Waiting for 2 players")
        }

        let chat = find("Room chat")
        for _ in 0..<3 where !chat.isHittable { app.webViews.firstMatch.swipeUp() } // below the other rows: the page scrolls
        chat.tap()
        let record = app.webViews.buttons["Record a voice message"]
        XCTAssertTrue(record.waitForExistence(timeout: 10), "The app can't record")
        record.tap()
        // A real iPhone asks first; GitHub's simulator gives the microphone without a question.
        let question = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        if question.waitForExistence(timeout: 5) {
            picture("10 the microphone's question")
            question.buttons.element(boundBy: question.buttons.count - 1).tap()
        }
        XCTAssertTrue(find("Recording").exists, "The app doesn't record")
        sleep(2)
        picture("11 recording a voice message")
        find("Send").tap()
        XCTAssertTrue(record.waitForExistence(timeout: 10), "The recording didn't stop")
        find("Voice message (") // it went to the server and came back
        XCTAssertEqual(app.state, .runningForeground, "The app closed when it used the microphone")
        picture("12 the voice message")
    }

    // MARK: - Helpers

    private func openGameOnOneScreen() {
        find("Play on one screen", wait: 60).tap() // the first page: GitHub's Macs are slow to draw it
    }

    /// From the home page to a room of our own. The terms are asked the first time only.
    private func createRoom(firstTime: Bool) {
        let quickPlay = find("Quick Play", wait: 60)
        XCTAssertTrue(waitUntil(60) { quickPlay.isEnabled }, "The app didn't connect to the server")
        sleep(2) // the page fades in
        if firstTime { picture("5 the home page") }
        let name = app.webViews.textFields["Your name"]
        XCTAssertTrue(name.waitForExistence(timeout: 10), "The home page doesn't ask for a name")
        if ["", "Your name"].contains(name.value as? String ?? "") { // an empty box may say its hint
            name.tap()
            name.typeText("Tester")
            // On the picture above the box: the keyboard goes away, which covers the buttons.
            name.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: -60)).tap()
            XCTAssertTrue(waitUntil(10) { !self.app.keyboards.firstMatch.exists }, "The keyboard stayed open")
        }
        find("Create Room").tap() // opens the choices for the room, whose own button says the same
        XCTAssertTrue(app.webViews.buttons["Back"].waitForExistence(timeout: 10), "The choices for a new room didn't open")
        if firstTime { picture("5b a new room") }
        find("Create Room").tap()
        guard firstTime else { return }
        find("Agree and play")
        picture("6 the terms")
        find("Agree and play").tap()
    }

    /// The first button, link or text on the page whose words start with (or contain) `words`.
    @discardableResult
    private func find(_ words: String, wait: TimeInterval = 20, required: Bool = true) -> XCUIElement {
        let match = NSPredicate(format: "label CONTAINS %@", words)
        let page = app.webViews
        let end = Date().addingTimeInterval(wait)
        repeat {
            for kind in [page.buttons, page.links, page.staticTexts] {
                let found = kind.matching(match).firstMatch
                if found.exists { return found }
            }
            usleep(300_000)
        } while Date() < end
        if required {
            picture("missing: \(words)")
            XCTFail("Not on the page: \(words)\n\(app.debugDescription)")
        }
        return page.buttons.matching(match).firstMatch
    }

    private func shows(_ words: String) -> Bool { find(words, wait: 0, required: false).exists }

    private func press(_ starts: [String]) {
        for start in starts {
            let button = app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND enabled == true", start)).firstMatch
            if button.exists && button.isHittable { return button.tap() }
        }
    }

    private func swipeFromLeftEdge(to across: CGFloat) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: across, dy: 0.5)))
        sleep(1)
    }

    private func waitUntil(_ seconds: TimeInterval, _ done: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if done() { return true }
            usleep(300_000)
        }
        return done()
    }

    private func picture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
