import Testing

/// The frames are those of UIKit for the same views, printed by a Mac Catalyst app.
@Suite struct StackViewTests {
    @Test func stackViewsPlaceTheirViewsAsUIKitDoes() async throws {
        try await withApp("Tests/Apps/Stacks.swift") { page in
            try await page.waitFor("hug: 0,0,110,30 | 0,0,40,30 50,0,60,30")
            #expect(
                try await page.texts() == [
                    "hug: 0,0,110,30 | 0,0,40,30 50,0,60,30",
                    "column: 0,0,60,60 | 10,0,40,20 0,30,60,30",
                    "fill: 0,0,300,100 | 0,0,40,100 50,0,250,100",
                    "squeeze: 0,0,80,50 | 0,0,10,20 20,0,60,30",
                    "equally: 0,0,300,100 | 0,80,90,20 105,70,90,30 210,90,90,10",
                    "proportionally: 0,0,300,100 | 0,0,120,100 120,0,180,100",
                    "spacing: 0,0,300,100 | 0,40,40,20 130,35,60,30 280,35,20,30",
                    "centering: 0,0,300,100 | 0,40,40,20 125,35,60,30 280,35,20,30",
                    "fixed: 0,0,85,60 | 0,10,50,40 55,0,30,60",
                    "margins: 0,0,106,34 | 2,1,40,30 42,1,60,30",
                    "custom: 0,0,130,99 | 0,0,40,99 70,0,60,99",
                    "nested: 0,0,48,44 | 0,0,30,44 38,17,10,10",
                ])
        }
    }
}
