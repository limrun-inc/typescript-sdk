# `Color.gradient`

Measured on iOS 26.4 in light mode.

## Behaviour

The gradient runs from top to bottom and one end is the color itself. The other end has nearly the same hue but a different lightness in the OKLab color space:

- A bright color starts as itself and ends about 0.058 darker.
- Any other color starts about 0.09 lighter and ends as itself.

The change is slow near the bright color's own end and faster after it. Halfway down, about 30% of a bright color's change is done, and about 70% of a darker color's.

## Evidence

`Examples/Shop/Recordings/buy/catalog.ios.png`. Colors with lightness 0.83 to 0.86 (lamp, book, umbrella) got darker. Colors with 0.70 (headphones, camera, gift card) got lighter.

## Open questions

- Where between 0.70 and 0.83 the rule changes. We use 0.77.
- Dark mode, and very dark or gray colors.
