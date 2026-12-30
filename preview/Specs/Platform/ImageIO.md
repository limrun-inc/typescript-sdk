# Image files

Measured on iOS 26.4.

## Behaviour

- A source counts its frames and tells its type as a uniform type identifier. For bytes that are no image the type and every image are nil, and `UIImage(data:)` fails.
- An image from a file keeps its pixels as they are stored. `UIImage(data:)` has scale 1, turns by the file's orientation and reports its size after turning.
- Asking for a frame that does not exist gives nil.
- The status of a complete source is 0. One that was fed only a part, with final set to false, has the status -1 until it is whole. Empty bytes have -4 for the source and -5 for a frame, and junk has -4 and -3.
- **Thumbnails** made with `CreateThumbnailFromImageAlways` keep the shape of the image and never get larger than it. While the longer side is at least twice the limit, the image is halved up to three times, always rounding down. It is then scaled until the longer side is the limit. Half a pixel is rounded down, and no side gets shorter than one pixel. For example 1080 × 660 with a limit of 240 gives 240 × 147.
- A thumbnail is turned by the file's orientation only with `CreateThumbnailWithTransform`.
- **GIF**: a delay below 0.02 s is reported as 0.1 s in `DelayTime`, and as it is in `UnclampedDelayTime`. A file that says how often it repeats reports one more than that number, and one that does not say reports 1.
- Files written as JPEG or PNG keep the pixels and note the orientation. Clear parts of a JPEG get white behind them.

## Evidence

- `VALUE image.*` in `Conformance/Recordings/iOS-26.4.txt`, from `Conformance/Platform/ImageFileValues.swift`.
- `Examples/Darkroom/Recordings/looks` shows a thumbnail and the details of a file.
- Status codes, sources without a repeat count and clear JPEGs were measured by a program that is not in this repository.

## Open questions

- A HEIC thumbnail without options is nil on iOS. Which types do the same is not known.
- Which metadata besides size, orientation and GIF timing survives writing.
- Writing GIF, HEIC and TIFF files.
