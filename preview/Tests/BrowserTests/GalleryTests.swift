import Foundation
import Testing

/// Uses the example app the way a person would.
@Suite struct GalleryTests {
    let app = "Examples/Gallery/Gallery"

    @Test func changesInADetailScreenSurviveGoingBack() async throws {
        try await withApp(app) { page in
            try await page.tap("Kyoto")
            try await page.waitFor("Nights: 7")
            try await page.tap(label: "Increment")
            try await page.waitFor("Nights: 8")
            try await page.tap(label: "Back")
            try await page.waitFor("8 nights in Japan")
        }
    }

    @Test func searchFiltersRows() async throws {
        try await withApp(app) { page in
            try await page.type("kyo", into: "City")
            try await page.waitForNo("Lisbon")
            #expect(try await page.texts().contains("Kyoto"))
        }
    }

    @Test func savingASheetAddsARow() async throws {
        try await withApp(app) { page in
            try await page.tap(label: "Add")
            try await page.waitFor("New Trip")
            try await page.type("Oslo", into: "City")
            try await page.tap("Save")
            try await page.waitFor("Oslo")
            try await page.waitFor("5 trips")
            try await page.waitForNo("New Trip")
        }
    }

    @Test func swipingARowRevealsDelete() async throws {
        try await withApp(app) { page in
            let row = try await page.place(of: "Lisbon")
            try await page.drag(from: CGPoint(x: row.x + 100, y: row.y), by: CGSize(width: -110, height: 0))
            try await page.tap(label: "Delete")
            try await page.waitForNo("Lisbon")
            try await page.waitFor("3 trips")
        }
    }

    @Test func alertsOpenAndClose() async throws {
        try await withApp(app) { page in
            try await page.tap("Istanbul")
            try await page.tap("Book for $820.00")
            try await page.waitFor("Book this trip?")
            try await page.tap("Cancel")
            try await page.waitForNo("Book this trip?")
        }
    }

    @Test func settingsSurviveAReload() async throws {
        let served = try await ServedApp(app)
        let page = try await Browser(url: served.url)
        try await page.tap("Settings")
        try await page.type("Ada", into: "Name")
        try await page.waitFor("Hello, Ada!")
        try await page.open(served.url)
        try await page.tap("Settings")
        try await page.waitFor("Hello, Ada!")
        try await page.tap("Reset everything")
        try await page.waitFor("Reset?")
        try await page.tap("Reset")
        try await page.waitForNo("Hello, Ada!")
        #expect(try await page.error() == "")
        await page.close()
    }

    @Test func menusChangeTheTheme() async throws {
        try await withApp(app) { page in
            try await page.tap("Settings")
            for (from, to) in [("System", "Dark"), ("Dark", "Light")] {
                try await page.tap(from)
                try await page.tap(to)
                try await page.waitUntil("the app turns \(to)") {
                    try await page.isTrue(
                        "document.getElementById('screen').hasAttribute('data-dark') === \(to == "Dark")")
                }
            }
        }
    }

    @Test func timersAndTasksRun() async throws {
        try await withApp(app) { page in
            try await page.tap("Motion")
            try await page.waitFor("Loaded after one second")
            try await page.advance(milliseconds: 1500)
            try await page.waitFor("Ticks: 2")
        }
    }

    @Test func aDraggedViewFollowsAndSpringsBack() async throws {
        try await withApp(app) { page in
            try await page.tap("Motion")
            let start = try await page.place(ofLabel: "Ball")
            try await page.drag(from: start, by: CGSize(width: 60, height: 0)) {
                let held = try await page.place(ofLabel: "Ball")
                #expect(abs(held.x - start.x - 60) < 4)
            }
            try await page.waitUntil("the ball is back") { try await abs(page.place(ofLabel: "Ball").x - start.x) < 1 }
        }
    }

    @Test func previewsKeepTheirOwnState() async throws {
        try await withApp(app) { page in
            try await page.choosePreview("Detail")
            try await page.waitFor("Nights: 2")
            try await page.tap(label: "Increment")
            try await page.waitFor("Nights: 3")
        }
    }
}
