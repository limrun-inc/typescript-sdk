# Working here unattended

This project grows case by case. Each session adds or improves something without breaking what works.

Read [Docs/CleanRoom.md](Docs/CleanRoom.md) before you write code. It decides what you may look at. [Docs/Architecture.md](Docs/Architecture.md) explains the code and [Docs/Scenarios.md](Docs/Scenarios.md) the tests.

## The loop

1. **Pick one thing.** Take a bad score from [Docs/Parity.md](Docs/Parity.md), a modifier in `Runtime/SwiftUI/Unsupported/`, or an app feature that no example uses.
2. **Show it.** Add it to an example, or make one with `Scripts/new-example.sh`. Write a scenario that uses it, with a snapshot and, if anything moves, a film.
3. **Record iOS** with `Scripts/record-ios.sh <example>`. Look at the pictures: a wrong recording teaches the wrong thing.
4. **Write down the rule** in `Specs/`, with the recordings as evidence and what you did not measure as open questions.
5. **Implement it** in `Runtime/SwiftUI/`, or in `Runtime/Components/` if it is a native control or surface: see [Docs/Components.md](Docs/Components.md).
6. **Run every test** with `Scripts/test.sh`. Look at each failure outside your own example before you decide it is wanted.
7. **Accept** with `Scripts/accept.sh`, then run `Scripts/parity.py` and `Scripts/check.sh`. Commit the recordings with the code.

## Rules

- Never make a test pass by removing a scenario or step, raising a tolerance, or adding to a list of known differences. `Scripts/check-recordings.py` finds the first and last.
- `Scripts/accept.sh --worse` is for a person to agree to. If you believe it is needed, say why in the pull request.
- Results do not vary between runs. If one does, the test has a bug: fix that first.
- One thing per pull request. Two agents can work at once as long as they change different examples.
