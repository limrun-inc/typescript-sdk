# Maps

Measured on iOS 27.2 with `Tests/Apps/Maps.swift`, on a map of 400 by 400 points unless it says otherwise.

## What a map shows

- A region is fitted into the view: all of it shows, and the longer side of the view shows more. The projection is Mercator's.
- 0.02° by 0.02° at latitude 37.3348 becomes 0.02° by 0.0253° in 402 by 400 points, and 0.02° by 0.0337° in 402 by 300.
- `Map(coordinateRegion:)` writes the fitted region back to the app. `Map(position:)` does not.
- An initial position counts once. When the app changes the value later, nothing moves.
- 402 by 400 points that show 0.02° of latitude are seen from 4142 m. The runtime takes the camera to see 30° of its height, which gives 4151 m.

## Moving it

- A drag moves the map without its first 10 points: 50.7 points moved it by 40.7.
- Afterwards the position is `positionedByUser`, and `onMapCameraChange` has told the app once, at the end. A position that the app sets is not.

## Markers

- The tip of the balloon is at the place. The balloon is 31⅓ points wide and 34.9 high with its tip, around a disc of 26.8. `Map` and `MKMapView` draw the same one. Its title is centered 11 points below the place, semibold and 11 points large.
- A marker is red unless it has a `tint`.
- The middle of an annotation is at the place, with the title 11 points below its lower edge. With `anchor: .bottom` its lower edge is at the place.
- A tap on a marker with a tag chooses it. The balloon grows to 68 points and moves up by 7, and a dot stays at the place. A tap on the ground chooses nothing.
- Either tap also reaches an `onTapGesture` of the map.

## Routes and shapes on `MKMapView`

Measured on iOS 26.4, except the map points.

- The world is a square of 2^28 map points. The numbers of `Tests/Apps/Routes.swift` are those of macOS 27.2: points, the rectangle around a line and the middle of it, which is the middle of the rectangle.
- A circle takes the earth as flatter at its poles: 1 km at latitude 41 is 8896.9 map points.
- Line widths are points of the screen at every zoom. A renderer has round ends, and a width of 0 until an app sets one.
- A width of 0 draws a road. In a map 300 points wide it had these widths, by the degrees of longitude it showed:

  | Degrees | 0.002 | 0.01 | 0.03 | 0.1 | 0.3 | 1 | 3 | 10 | 40 | 100 |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | Points | 15.7 | 11.3 | 8.3 | 6 | 5 | 3.7 | 3 | 2.5 | 2 | 2 |

- The delegate is asked for the renderer when an overlay is added.
- Selecting an annotation first deselects the one before. The delegate hears of the view, then of the annotation.
- `setVisibleMapRect` shows all of the rectangle and keeps `edgePadding` free around it.
- An annotation without a view of the app gets the balloon. The middle of any other view is at the place.

## What the preview does not have

Streets, names and pictures of the ground come from Apple's service, so the preview draws a grid. Turning and tilting are not built. No one shares a location: `CLLocationManager` asks and is denied.

## Open questions

- How `.automatic` chooses what to show. The runtime leaves 20 % of room on every side.
- How the map goes on moving after a quick drag. In the runtime it stops at once.
- Callouts, clusters and dragging of annotation views.
- How taps and drags share a map with buttons in annotations.
