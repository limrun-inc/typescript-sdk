import Scenarios
import Testing

@Suite struct ScenarioTests {
    @Test func readsSteps() throws {
        let text = """
            # Adding
            tap "Add"
            type "Oslo" into "City"

            film slide-in: tap "Save"
            not see "New “Trip”"
            drag "Ball" by -110 0
            snapshot saved
            """
        let scenario = try Scenario(name: "adds", text: text)
        #expect(
            scenario.lines.map(\.step) == [
                .tap("Add"), .type("Oslo", field: "City"), .film("slide-in", .tap("Save")), .notSee("New “Trip”"),
                .drag("Ball", x: -110, y: 0), .snapshot("saved"),
            ])
        #expect(scenario.lines.map(\.number) == [2, 3, 5, 6, 7, 8])
    }

    @Test(arguments: ["press \"Add\"", "film x: see \"a\"", "snapshot A b", "wait soon"])
    func refusesWhatItDoesNotUnderstand(line: String) {
        #expect(throws: Scenario.Mistake.self) { try Scenario(name: "bad", text: line) }
    }

    @Test func namesMustDiffer() {
        #expect(throws: Scenario.Mistake.self) { try Scenario(name: "bad", text: "snapshot a\nsnapshot a") }
    }
}

@Suite struct FilmTests {
    private func film(_ name: String, x: Double, frames: Int = 3) -> Film {
        var film = Film()
        for i in 0..<frames {
            film.add(
                name: name, .init(time: i * 50, frame: [x * Double(i), 0, 9, 9], opacity: 1, color: "rgb(1, 2, 3)"))
        }
        return film
    }

    @Test func survivesWriting() {
        let film = film("Ball", x: 10)
        #expect(Film(text: film.text).text == film.text)
        #expect(Film(text: film.text).differences(from: film).isEmpty)
    }

    @Test func noticesChanges() {
        let old = film("Ball", x: 10)
        #expect(film("Ball", x: 10.2).differences(from: old).isEmpty)
        #expect(film("Ball", x: 12).differences(from: old).count == 1)
        #expect(film("Ball", x: 10, frames: 5).differences(from: old) == ["“Ball” moves for 200 ms, before 100 ms"])
        #expect(Film().differences(from: old) == ["“Ball” no longer moves"])
    }
}

@Suite struct ScreenLayoutTests {
    @Test func readsWhatItWrites() {
        let layout = ScreenLayout([
            .init(kind: "text", name: "A \"b\"", frame: [1, 20.25, 3, 4]),
            .init(kind: "button", name: "Top", frame: [1, 2, 3, 4]),
        ])
        #expect(layout.items.map(\.name) == ["Top", "A \"b\""])
        #expect(ScreenLayout(text: layout.text).items == layout.items)
    }
}
