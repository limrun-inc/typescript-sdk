import Foundation
import Testing

/// The same apps say the same on iOS 27.2: see Specs/Platform/UIKitTables.md.
@Suite struct TableTests {
    @Test func cellsHaveThePlacesOfIOS() async throws {
        try await withApp("Tests/Apps/Tables.swift") { page in
            func report(_ start: String) async throws -> String {
                for _ in 0..<100 {
                    if let text = try await page.texts().first(where: { $0.hasPrefix(start) }) { return text }
                    try await page.advance(milliseconds: 50)
                }
                Issue.record("No report starts with “\(start)”: \(try await page.texts())")
                return ""
            }
            let plain = try await report("section 0: 0 0 402 296, header 0 22 402 28, footer 0 268 402 28")
            for line in [
                "section 1: 0 296 402 156, header 0 296 402 0, footer 0 452 402 0",
                "row 0 0: 0 50 402 52, content 0 0 402 52, 20 0 366 52",
                "row 0 1: 0 102 402 52, content 0 0 402 52, 20 16 33 20, 342 16 44 20",
                "row 0 3: 0 206 402 62, content 0 0 402 62, 20 9 33 20, 20 32 39 18",
                "row 1 0: 0 296 402 52, content 0 0 372 52, 20 0 344 52",
                "row 1 1: 0 348 402 52, content 0 0 358 52, 20 0 330 52",
                "row 2 0: 0 502 402 53, content 0 0 402 53", "row 2 1: 0 555 402 53, content 0 0 402 53",

                // 73.3, which the cell itself rounds to the pixels of the screen.
                "row 2 2: 0 608 402 73, content 0 0 402", "row 2 3: 0 681 402 72, content 0 0 402 72",
                "offset -62",
            ] { #expect(plain.contains(line), "\(line)") }
            try await page.tap("Next")
            let grouped = try await report("section 0: 0 0 402 303, header 0 0 402 55, footer 0 273 402 30")
            #expect(grouped.contains("section 1: 0 303 402 191, header 0 303 402 18, footer 0 477 402 17"))
            #expect(grouped.contains("row 2 0: 0 532 402 53"))
            try await page.tap("Next")
            for _ in 0..<20 where try await page.texts().contains(grouped) {
                try await page.advance(milliseconds: 50)
            }
            let inset = try await report("section 0: 0 0 402 303")
            #expect(inset.contains("row 1 1: 16 373 370 52, content 0 0 326 52, 20 0 298 52"))
        }
    }

    @Test func rowsAreSelectedSwipedAndEdited() async throws {
        try await withApp("Tests/Apps/TableChanges.swift") { page in
            try await page.waitFor("Bob")
            for name in ["Bob", "Cid", "Ada"] { try await page.tap(name) }
            try await page.waitFor(
                "may 1, lit, unlit, will 1, selected, did 1, may 2, may 0, will 0, unselected, not 1, did 0")

            // A new row above pushes the others down, and they keep their cells.
            let before = try await page.place(of: "Bob")
            try await page.tap("Clear")
            try await page.tap("Add")
            try await page.waitForNo("Name 1")
            try await page.advance(milliseconds: 1000)
            #expect(abs(try await page.place(of: "Bob").y - before.y - 52) < 1)

            let cid = try await page.place(of: "Cid")
            try await page.drag(from: CGPoint(x: cid.x + 120, y: cid.y), by: CGSize(width: -120, height: 0))
            try await page.advance(milliseconds: 1000)
            #expect(abs(try await page.place(of: "Cid").x - cid.x + 83) < 1)
            try await page.tap(label: "Delete")
            try await page.waitForNo("Cid")
            #expect(try await page.texts().contains { $0.hasSuffix("deleted 3") })

            let ada = try await page.place(of: "Ada")
            try await page.drag(from: ada, by: CGSize(width: 100, height: 0))
            try await page.advance(milliseconds: 1000)
            try await page.tap(label: "Pin")
            try await page.advance(milliseconds: 1000)
            #expect(try await page.texts().contains { $0.hasSuffix("pinned 1") })
            try await page.tap("Edit")
            try await page.advance(milliseconds: 1000)
            // The label is as wide as the row, so its middle moves by half.
            #expect(abs(try await page.place(of: "Ada").x - ada.x - 20) < 1)
        }
    }

    @Test func snapshotsMoveRows() async throws {
        try await withApp("Tests/Apps/TableChanges.swift") { page in
            try await page.tap("Snapshots")
            try await page.waitFor("Number 2")
            let first = try await page.place(of: "Number 1")
            try await page.tap("Mix")
            try await page.waitForNo("Number 2")
            try await page.waitFor("Number 5")
            try await page.advance(milliseconds: 1000)
            #expect(abs(try await page.place(of: "Number 4").y - first.y) < 1)
            #expect(abs(try await page.place(of: "Number 1").y - first.y - 106) < 1)
        }
    }

    @Test func headersOfPlainTablesStay() async throws {
        try await withApp("Tests/Apps/TableChanges.swift") { page in
            let second = try await page.place(of: "Second")
            let place = try await page.place(of: "Name 5")
            try await page.drag(from: place, by: CGSize(width: 0, height: -400))
            try await page.advance(milliseconds: 3000)
            // Rows that left the screen have no cells, and the header stands below the status bar.
            #expect(try await page.texts().contains("Ada") == false)
            let first = try await page.corner().y + 62
            #expect(abs(try await page.place(of: "Second").y - first - 14.2) < 1.5, "\(second)")
        }
    }
}
