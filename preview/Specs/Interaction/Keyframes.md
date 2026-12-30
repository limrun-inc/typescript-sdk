# Keyframes and phases

How values move in `KeyframeAnimator`, `KeyframeTimeline` and `PhaseAnimator`.

## Behaviour

**Tracks** are independent. A timeline lasts as long as its longest track, and a shorter track stays at its last value. At the very moment where two keyframes meet, the value is that of the earlier one.

**Linear** keyframes go straight to their value, at the pace of their curve. `easeIn`, `easeOut` and `easeInOut` are the usual Bézier curves with 0.42 and 0.58. The circular curves are parts of a circle: `1 − √(1 − t²)` for `circularEaseIn`.

**Move** keyframes jump and take no time. What is next to them starts and ends at rest.

**Cubic** keyframes are Hermite curves between two values with a speed at each end:

- At the start and the end of a track, the speed is 0.
- Between two cubic keyframes, it is the way from the value before the first to the value after the second, divided by the time of both.
- Next to a linear keyframe, it is the speed of the linear one. Next to `easeIn` and `easeOut` it was 0.
- Before a spring, it is the way from the value before the cubic keyframe to the target of the spring, divided by twice the time of the cubic one. The spring's own numbers do not matter.
- Speeds that the app gives are per second and win.

**Spring** keyframes begin with the speed that is there. When their time is over they are left where they are, not put on their value, and the next keyframe goes on from there. Without a duration, a spring takes as long as it needs to come to rest, which is longer the longer the way is.

**`keyframeAnimator`** without a trigger repeats from the initial value. With one, it rests at the initial value until the trigger changes, and afterwards at the last. A new run starts from the initial value, or from the value on screen if the last run has not ended.

**`phaseAnimator`** shows the first phase and goes on to the second at once. Each next phase begins when the animation before counts as done: after the duration of a spring, not when it is at rest, and after the delay and duration of a curve. A phase without an animation takes no time. With a trigger, it rests at the first phase; a change takes it through all phases and back to the first. A change while it runs starts again at the second phase.

## Evidence

Values of `KeyframeTimeline` every eighth of a second, on macOS 27.2, and the times and values that views were built with on iOS 27.2. `Tests/BrowserTests/AnimatorTests.swift` holds some of the numbers.

## Open questions

- The speed next to a linear keyframe whose curve is neither linear nor an ease.
- What less motion in the settings changes.
