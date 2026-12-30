import Foundation
import Testing

/// What view controllers hear is what iOS 27.2 told the same app: see Specs/Platform/UIKitNavigation.md.
@Suite struct NavigatingTests {
    @Test func navigationControllersShowAndTellTheirControllers() async throws {
        try await withApp("Tests/Apps/Navigating.swift") { page in
            try await page.waitFor("A>nav Aload A+new will(Page A) did(Page A) A++ 116 A>>nav")
            func press(_ name: String, _ heard: String) async throws {
                try await page.tap(name)
                try await page.waitFor(heard)
            }
            let first = try await page.place(of: "Page A")
            try await press("Push", "B>nav Bload A-~ B+~new will(Page B) A--~ B++~ 116 B>>nav did(Page B)")
            #expect(try await abs(page.place(of: "Page B").x - first.x) < 1)
            // The button is disabled.
            try await page.tap("Save")
            try await page.tap("Pop")
            try await page.waitFor("B>nil popped B B-~gone A+~ will(Page A) B--~ B>>nil A++~ 116 did(Page A)")

            try await press("Two", "C>nav D>nav Dload A- D+new will(Page D) A-- D++ 116 D>>nav did(Page D)")
            #expect(try await !page.texts().contains("Menu"))
            try await press(
                "Root", "C>nil C>>nil D>nil 2 popped D-~gone A+~ will(Page A) D--~ D>>nil A++~ 116 did(Page A)")
            var heard = "E>nav Eload A- E+new will(Page E) A-- E++ 116 E>>nav did(Page E)"
            try await press("Set", heard)
            try await page.waitFor("Own title")
            // The button in the bar goes back like the method.
            try await page.tap(page.place(named: "Back"))
            heard += " E>nil E-~gone A+~ will(Page A) E--~ E>>nil A++~ 116 did(Page A)"
            try await page.waitFor(heard)
            for (name, said) in [("Menu", "menu"), ("Save", "save Save"), ("Add", "add")] {
                try await page.tap(page.place(named: name))
                heard += " " + said
                try await page.waitFor(heard)
            }

            // A change waits until the last movement is over.
            try await press(
                "Push and pop",
                "H>nav Hload A-~ H+~new will(Page H) A--~ H++~ 116 H>>nav did(Page H) "
                    + "H>nil H-~gone A+~ will(Page A) H--~ H>>nil A++~ 116 did(Page A)")
            try await press(
                "Push twice",
                "F>nav Fload A-~ F+~new will(Page F) A--~ F++~ 116 F>>nav did(Page F) "
                    + "G>nav Gload F-~ G+~new will(Page G) F--~ G++~ 116 G>>nav did(Page G)")
            try await page.tap("Root")
            try await page.waitFor("Inside A")

            // Also one that a controller asks for while it hears of the last.
            try await press(
                "Push I",
                "I>nav Iload A-~ I+~new will(Page I) A--~ I++~ 116 I>>nav did(Page I) "
                    + "J>nav Jload I-~ J+~new will(Page J) I--~ J++~ 116 J>>nav did(Page J)")
            try await page.tap("Root")
            try await page.waitFor("Inside A")
            // And one after the navigation left the screen in the middle of a movement.
            try await page.tap("Hide")
            try await page.advance(milliseconds: 1000)
            try await page.tap("Show")
            try await page.waitFor("Inside L")
            try await press("Inside", "Page A, Page L")
            try await page.tap("Root")
            try await page.waitFor("Inside A")
            // Or came back before that movement would have ended: the controller that is there hears nothing of it.
            try await page.tap("Blink")
            try await page.advance(milliseconds: 1500)
            try await page.waitFor("Inside A")
            let blink = try await page.texts().first { $0.hasPrefix("M>nav") } ?? ""
            #expect(blink.hasSuffix("A++ 116") && blink.contains("M>>nil"), "\(blink)")
            try await press("Inside", "Page A")

            let inside = try await page.place(of: "Inside A")
            try await page.tap("Bar")
            try await page.waitForNo("Page A")
            #expect(try await inside.y - page.place(of: "Inside A").y == 54)
            try await press("Pop", "popped none")
        }
    }

    @Test func barsOfTablesAndOfHostedViewsWork() async throws {
        try await withApp("Tests/Apps/FruitTable.swift") { page in
            try await page.waitFor("Fruit 1")
            let search = try await page.place(named: "Find fruits")
            // The large title and the search go with the content.
            try await page.drag(from: page.place(of: "Fruit 8"), by: CGSize(width: 0, height: -30))
            #expect(try await page.place(named: "Find fruits").y < search.y - 20)
            try await page.drag(from: page.place(of: "Fruit 4"), by: CGSize(width: 0, height: 300))

            try await page.tap(page.place(named: "More"))
            try await page.tap("First")
            try await page.waitFor("Chosen")
            // A button with an action and a menu keeps the menu for a finger that stays.
            try await page.drag(from: page.place(named: "Add"), by: .zero, after: 600)
            try await page.tap("Basket")
            try await page.waitFor("Held")
            try await page.tap(page.place(named: "Add"))
            try await page.waitFor("New fruit")
            try await page.tap(page.place(named: "Done"))
            try await page.waitForNo("New fruit")

            try await page.type("12", into: "Find fruits")
            try await page.waitForNo("Fruit 1")
            try await page.tap("Fruit 12")
            try await page.waitFor("About Fruit 12")
            try await page.waitForNo("Hosted")
            try await page.tap(page.place(named: "Back"))

            try await page.waitFor("Hosted")
            try await page.tap("Hosted")
            try await page.waitFor("SwiftUI title")
            try await page.tap(page.place(named: "Plus"))
            try await page.waitFor("Count 1")
            try await page.tap("Deeper")
            try await page.waitFor("Far down")
            try await page.tap(page.place(named: "Back"))
            try await page.waitFor("Count 1")
        }
    }
}
