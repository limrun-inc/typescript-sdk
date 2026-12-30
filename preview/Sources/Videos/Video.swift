import AVFoundation
import CoreGraphics
import CoreVideo
import Foundation

/// Reads and writes recordings of animations. A recording has a frame for every 1/120 s, as iPhone screens do.
public enum Video {
    public static let framesPerSecond = 120

    public struct Problem: Error, CustomStringConvertible { public let description: String }

    /// Writes frames as a movie with one point per pixel.
    public static func write(_ frames: [Picture], to file: URL) async throws {
        guard let first = frames.first else { throw Problem(description: "There are no frames for \(file.path)") }
        try? FileManager.default.removeItem(at: file)
        let writer = try AVAssetWriter(outputURL: file, fileType: .mp4)
        // The encoder needs even sizes.
        let (width, height) = (first.width & ~1, first.height & ~1)
        let input = AVAssetWriterInput(
            mediaType: .video,
            outputSettings: [
                AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
                AVVideoColorPropertiesKey: [
                    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
                ],
                AVVideoCompressionPropertiesKey: [
                    AVVideoQualityKey: 0.8, AVVideoExpectedSourceFrameRateKey: framesPerSecond,
                    AVVideoMaxKeyFrameIntervalKey: framesPerSecond,
                ],
            ])
        input.expectsMediaDataInRealTime = false
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input)
        // The writer has buffers too, but frees them at any moment when the encoder fails.
        var pool: CVPixelBufferPool?
        let attributes: [CFString: Any] = [
            kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey: width, kCVPixelBufferHeightKey: height,
            kCVPixelBufferIOSurfacePropertiesKey: [CFString: Any](),
        ]
        CVPixelBufferPoolCreate(nil, nil, attributes as CFDictionary, &pool)
        guard let pool else { throw Problem(description: "There is no memory for \(file.path)") }
        writer.add(input)
        guard writer.startWriting() else { throw Problem(description: "\(writer.error as Any)") }
        writer.startSession(atSourceTime: .zero)
        for (index, frame) in frames.enumerated() {
            while !input.isReadyForMoreMediaData, writer.status == .writing {
                try await Task.sleep(for: .milliseconds(2))
            }
            var buffer: CVPixelBuffer?
            CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer)
            guard writer.status == .writing, let buffer else {
                throw Problem(
                    description: "Frame \(index) of \(file.path) was not written: \(writer.error as Any)")
            }
            try frame.draw(into: buffer)
            adaptor.append(buffer, withPresentationTime: time(index))
        }
        input.markAsFinished()
        writer.endSession(atSourceTime: time(frames.count))
        await writer.finishWriting()
        if writer.status != .completed { throw Problem(description: "\(writer.error as Any)") }
    }

    private static func time(_ index: Int) -> CMTime {
        CMTime(value: CMTimeValue(index), timescale: CMTimeScale(framesPerSecond))
    }

    /// Calls back with every frame of a movie and its time in seconds, in order.
    public static func read(_ file: URL, _ use: (Double, CVPixelBuffer) throws -> Void) async throws {
        let asset = AVURLAsset(url: file)
        guard let track = try await asset.loadTracks(withMediaType: .video).first else {
            throw Problem(description: "\(file.path) holds no video")
        }
        let reader = try AVAssetReader(asset: asset)
        let output = AVAssetReaderTrackOutput(
            track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
        reader.add(output)
        reader.startReading()
        while let sample = output.copyNextSampleBuffer() {
            guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
            try use(CMSampleBufferGetPresentationTimeStamp(sample).seconds, buffer)
        }
        if reader.status == .failed { throw Problem(description: "\(reader.error as Any)") }
    }

    public static func read(_ file: URL) async throws -> [Picture] {
        var frames: [Picture] = []
        try await read(file) { frames.append(try Picture($1)) }
        return frames
    }

    /// Turns a recording of slowed animations into one at normal speed. It starts just before anything moves.
    public static func speedUp(_ slow: URL, times factor: Double, to file: URL) async throws {
        let size = (width: 402, height: 874)
        let interval = factor / Double(framesPerSecond)
        var last: Picture?
        var start: Double?
        var end = 0.0
        var frames: [Picture] = []
        try await read(slow) { time, buffer in
            let frame = try Picture(buffer, width: size.width, height: size.height)
            defer { last = frame }
            guard let before = last else { return }
            let moves = !frame.isStill(since: before)
            if start == nil, moves {
                start = time
                frames = [before]
            }
            guard let start else { return }
            if moves { end = time }
            // A frame stays on the screen until the next one.
            while start + Double(frames.count) * interval < time { frames.append(before) }
        }
        guard let start, let last else { throw Problem(description: "Nothing moves in \(slow.path)") }
        frames.append(last)
        try await write(Array(frames.prefix(Int((end - start) / interval) + 3)), to: file)
    }
}

/// How much of an animation is still to come in each frame, from 1 to 0. This compares the timing of two
/// animations even if what moves does not look quite the same.
public struct Course: Sendable {
    public let left: [Double]

    public init(_ frames: [Picture]) {
        guard let first = frames.first, let last = frames.last else {
            left = []
            return
        }
        let whole = max(first.distance(to: last), 0.01)
        left = frames.map { min(2, $0.distance(to: last) / whole) }
    }

    /// Milliseconds until all but 2% is done.
    public var length: Int {
        let frame = left.lastIndex { $0 > 0.02 }.map { $0 + 1 } ?? 0
        return frame * 1000 / Video.framesPerSecond
    }

    /// From 0 to 100. The start of a tap differs by a few frames between machines, so the best small shift counts.
    public func likeness(to other: Course) -> Double {
        let best = (-6...6).map { shift -> Double in
            let count = max(left.count, other.left.count) + 6
            let sum = (0..<count).reduce(0) { $0 + abs(value(at: $1) - other.value(at: $1 + shift)) }
            return sum / Double(count)
        }.min()!
        return max(0, 100 * (1 - best))
    }

    private func value(at index: Int) -> Double { index < 0 ? 1 : index < left.count ? left[index] : 0 }
}
