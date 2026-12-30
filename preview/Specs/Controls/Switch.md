# Switches, sliders and segmented controls

Measured on iOS 26.4.

## Behaviour

Each has a part that a finger moves, the knob. It is a plain capsule at rest. While a finger drags it, it grows and turns into clear glass, which shows the track through it.

A **switch** takes 61 × 28 pt in the layout. Its track is 63 pt wide and starts at the left edge. The knob is 37 pt wide, 2 pt from the track's edges. Off, the track is #C5C5C7, in dark mode #5A5A5E. On, it is green, or the tint if there is one.

A **slider** has a track 6 pt high. The knob is 37 × 24 pt and stays within the track, so its middle is 18.5 pt from the end at the lowest and highest value.

A **segmented control** is 32 pt high but takes only 31 pt of the layout, with segments of equal width and labels of 13 pt. The knob covers the selected segment, 2 pt from its edges.

The knobs of a switch and a segmented control always slide, even if the app changes the value without an animation. Whatever else depends on the value then changes at once.

## Evidence

- Switches: `Examples/Gallery/Recordings/settings/*.ios.png` and `Examples/Signup/Recordings/sign-up/agree.ios.mp4`.
- Sliders: `Examples/Signup/Recordings/plan/team.ios.png` and `Examples/Player/Recordings/now-playing/open.ios.png`.
- Segmented controls: `Examples/Tasks/Recordings/finish/start.ios.png`. Its knob moves while the list changes at once in `Examples/Tasks/Recordings/empty/filter.ios.mp4`.

## Open questions

- How much the knobs grow, and how strongly they bend the track. Our videos of iOS do not show drags, so we chose by eye.
- On iOS the knob of a segmented control also turns to glass for a moment during a tap.
