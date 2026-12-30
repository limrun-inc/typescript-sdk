# Examples and scenarios

Each folder in `Examples/` is one app with everything that tests it. Tests find the files by looking, so adding an example touches no shared file.

| Path | What it is |
| --- | --- |
| `Examples/Shop/Shop/` | The app. Its folder and the example share a name. It may hold an Xcode project, as Phrasebook does, to have packages and translations |
| `Examples/Shop/Scenarios/*.scenario` | What a person does and sees |
| `Examples/Shop/Recordings/<scenario>/` | What iOS and the web showed |

The same scenario runs in Chrome, through `Tests/BrowserTests`, and on an iOS simulator, through `Recorder/`.

## Steps

```
# Comments start with a hash.
tap "Add"
type "Oslo" into "City"
submit
drag "Row" by -110 0
swipe "Page" left
slide "Nights" to 1
scroll 300
see "5 trips"
not see "New Trip"
wait 2s
appearance dark
relaunch
snapshot saved
film open: tap "Add"
```

- Names are what people see: a text, an accessibility label or a field's placeholder. A row's label can be any one of its texts.
- `drag` comes to rest before it lets go. `swipe` flicks.
- Slide to 0 or 1. iOS cannot place a slider exactly between them.
- `film` takes a tap, submit, drag, swipe, slide or appearance.

An app must do the same every time: no current date, random numbers or network. Do not take a snapshot while a keyboard shows or something moves by itself.

## What is compared

| Recording | Made by | A test fails when |
| --- | --- | --- |
| `.web.png`, `.web.layout` | `snapshot`, in Chrome | an 8 pt square changes color, or something moves by more than 0.5 pt |
| `.web.mp4`, `.web.film` | `film`, in Chrome | anything moves, fades or changes color differently, or a square of a frame changes clearly |
| `.ios.png`, `.ios.layout`, `.ios.mp4` | `Scripts/record-ios.sh` | the app or scenario changed since: `ios-source.txt` |
| `.score`, `.motion` | `Scripts/accept.sh` | the web gets further from iOS |

Videos have 120 frames per second. In Chrome the tests control the clock, so every frame falls at an exact time. iOS simulators draw 60 frames per second, so there we record in the simulator's slow motion, ten times slower, and speed the video up. Only taps and submits are filmed on iOS, because slow motion does not slow down a finger. `.film` lists the position, size, opacity and color of everything that moves in every frame.

`.motion` compares when things change, not how they look: how much of the change is still to come in each frame.

## Look at a failure

`.build/scenarios/<example>/<scenario>/` has what the last run saw. `.changed.png` marks what changed, `.changed-frame.png` does it for the first changed frame of a video, and `.misplaced.txt` lists what is not where iOS has it.

`Scripts/parity.py` writes `.build/parity.html`, which shows iOS and the web side by side, the worst first.

## Commands

Run some examples only:

```bash
EXAMPLES="Shop Tasks/add" Scripts/test.sh ScenarioTests
```

Start a new example:

```bash
Scripts/new-example.sh Recipes
```

Record on iOS what changed. It needs Xcode with the iOS 26.4 simulator:

```bash
Scripts/record-ios.sh
```

Accept what the web shows now:

```bash
Scripts/accept.sh Shop
```
