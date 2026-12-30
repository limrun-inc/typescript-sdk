# Rounded corners

Measured on iOS 26.4.

## Behaviour

Rounded rectangles and capsules start to bend earlier than a circle would, so that the straight side flows into the corner.

- If there is room, the bend of a corner with radius r reaches 1.53 r along both sides. Its middle is where the middle of a circular corner is.
- A side too short for that gets the room it has.
- The ends of a capsule bend like a circle across, but along the long side the bend starts at 1.15 r.
- A square with corners of half its size is a circle.

A curve that fits is |x/a|ⁿ + |y/b|ᵐ = 1, where a and b are the reaches. For the ends of a capsule n is 2.8 along the long side and m is 1.8 across it. For other corners both are the same, and follow from the middle.

## Evidence

- Corners: the photo in `Examples/Gallery/Recordings/trips/detail.ios.png` and the products in `Examples/Shop/Recordings/buy/catalog.ios.png`.
- Capsules: the button in `Examples/Shop/Recordings/buy/product.ios.png`.

## Open questions

- `RoundedCornerStyle.circular` against `.continuous`.
- Rectangles that are only a little longer than a capsule's ends.
