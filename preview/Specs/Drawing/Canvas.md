# Canvas and TimelineView

Measured on iOS 26.4, and everything from "Text, images and symbols" on 27.2.

## Behaviour

- A canvas takes the size it is offered. The size its closure gets is in points, from the top left corner.
- Later shapes cover earlier ones. What reaches past the canvas is cut off.
- A context is a value: turning, moving or fading a copy does not change the original, and both draw into the same picture.
- The points of gradients are places in the canvas, not shares of the shape.
- `TimelineView(.animation(paused:))` gives a new date for every frame. While paused, the date stands still and nothing is drawn.
- A button without a background, such as one with the plain style, only reacts where something is drawn. The gap in the middle of a pause symbol does not react without `contentShape`.

## Text, images and symbols

- Text at a point never wraps. Text in a rectangle wraps and ends in an ellipsis like a `Text` of that size, from the
  rectangle's top left corner.
- An image's size leaves out the room that a layout counts around symbols: `star.fill` at the body size is 18.7 × 18
  points here and 22 × 20.7 in a stack. Its baseline is 86 % down a circle.
- A symbol (a view from `symbols:`) drawn in a rectangle is stretched to fill it.
- The opacity of a context applies to each part of a symbol, so what is under its text shows through the text.
  `drawLayer` fades as a whole.
- The blend mode of a symbol, as in `.blendMode(.plusLighter)`, mixes it with what is on the canvas, also through filters.

## Layers, clips and filters

- `drawLayer` starts with the transform of its context and without its opacity, blend mode, clips and filters. Those
  apply to the finished layer.
- Blend modes mix with what is on the canvas, never with what lies behind it.
- A second clip leaves what both cover. `.inverse` leaves the rest.
- Filters apply to one drawing at a time. The one that was added last comes first, and clips take their turn with them:
  a clip added after a filter cuts before the filter changes anything.
- `projectionTransform` moves points in the coordinates of the moment it is added.
- The radius of a blur and the offset of a shadow grow with the transform.
- `alphaThreshold` paints everything in its range with one color, with smooth edges.
- `conicGradient` starts at its angle, clockwise from the right.

## Evidence

- `Tests/Apps/Painting.swift` on iOS 27.2. `Tests/BrowserTests/PaintingTests.swift` has the colors it showed.

- `Examples/Stopwatch/Recordings/run/`: fills, both gradients, lines with round ends, turned copies and opacity.
- The last rule: tapping the middle of Pause in `Examples/Canyon` did nothing on iOS until the button got a `contentShape`.
- Dates and values: Apple's documentation of `Canvas`, `GraphicsContext` and `TimelineView`.

## Open questions

- A canvas may shadow a little darker than ours close to an edge: 50 instead of 59 of 255 at a deviation of 3 points.
- Blend modes that clear what the shape does not cover, such as `sourceIn`, and `tiledImage`.
- `minimumInterval`, and how dates continue after a pause.
