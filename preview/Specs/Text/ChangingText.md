# Text that changes

What a text looks like on its way to other words, within an animation.

## Behaviour

`contentTransition(.identity)` shows the new text at once. `.interpolate`, which is also what a text does by itself, fades from the old letters to the new ones in the time of the animation. Letters that stay do not fade.

**`.numericText`** rolls letters:

- Letters that both texts begin with and end with stay, and move to their new place with the animation of the app. All others change, even one that is the same in the middle: from 121 to 323, the 2 rolls as well.
- Old letters go up by 0.43 of the font size, and new ones come from as far below. With `countsDown` it is the other way round. With `value`, it depends on whether the value went down.
- They move with a spring of 0.42 s and a bounce of 0.44, whatever the animation of the app is.
- Meanwhile they fade, shrink to 0.37 of their size and blur, by 0.088 of the font size, with a spring of about 0.355 s that does not bounce.
- They begin from left to right. An old letter and the new one at its place begin together. The last begins about a sixth of a second after the first, no matter how many there are.

## Evidence

Films of digits at 40, 60 and 80 points in the slow motion of the simulator, on iOS 27.2. The springs were fitted to the middle of a digit in each frame, within 0.2 pt.

## Open questions

- Text on several lines, and languages that are written from right to left.
- What a change in the middle of another one looks like.
