public struct SymbolRenderingMode: Hashable, Sendable {
    let n: Int
    public static let monochrome = Self(n: 0), hierarchical = Self(n: 1), multicolor = Self(n: 2), palette = Self(n: 3)
}

public struct SymbolVariants: Hashable, Sendable {
    let s: [String]
    public static let none = Self(s: []), fill = Self(s: ["fill"]), circle = Self(s: ["circle"]),
        square = Self(s: ["square"]), rectangle = Self(s: ["rectangle"]), slash = Self(s: ["slash"])
    public var fill: Self { Self(s: s + ["fill"]) }
    public var circle: Self { Self(s: s + ["circle"]) }
    public var slash: Self { Self(s: s + ["slash"]) }
}

/// Where a symbol goes in a layout.
struct SymbolPlace {
    /// The room it takes.
    let size: CGSize
    /// How far the bottom of that room is below the baseline of a text beside it.
    let drop: CGFloat
    /// The part of the room that is drawn on.
    let ink: CGRect
}

/// Stand-ins for SF Symbols, which Apple licenses only for its own platforms. They take the room that the real ones take
/// on iOS: see Specs/Images/Symbols.md.
struct Symbol {
    private(set) var drawing: SymbolDrawing
    /// All of it for a font size of 1.
    private var size = CGSize.zero, rise: CGFloat = 0, ink = CGRect.zero

    init(_ name: String, _ box: CGRect) { drawing = SymbolDrawing(name: name, box: box) }

    /// - Parameters:
    ///   - points: The font size of the text beside it.
    ///   - scale: The image scale, which leaves the middle of the symbol at the same height.
    func place(_ points: CGFloat, scale: CGFloat = 1) -> SymbolPlace {
        let k = points * scale
        func onPixels(_ x: CGFloat) -> CGFloat { (x * k * 3).rounded() / 3 }
        let room = CGSize(width: onPixels(size.width), height: onPixels(size.height))
        return SymbolPlace(
            size: room, drop: room.height / 2 - rise * points,
            ink: CGRect(x: ink.minX * k, y: ink.minY * k, width: ink.width * k, height: ink.height * k))
    }
    /// The largest place for the drawing in `ink` that does not stretch it.
    func drawn(in ink: CGRect) -> CGRect {
        let box = drawing.box
        let k = min(ink.width / box.width, ink.height / box.height)
        return CGRect(
            x: ink.midX - box.width * k / 2, y: ink.midY - box.height * k / 2, width: box.width * k,
            height: box.height * k)
    }
    /// The same place after `ink` has been stretched.
    func drawn(in ink: CGRect, stretchedTo frame: CGRect) -> CGRect {
        let (r, across, down) = (drawn(in: ink), frame.width / ink.width, frame.height / ink.height)
        return CGRect(
            x: frame.minX + (r.minX - ink.minX) * across, y: frame.minY + (r.minY - ink.minY) * down,
            width: r.width * across, height: r.height * down)
    }
    /// The same symbol with lines as heavy as those of a font. They grow to both sides, and the room grows with them.
    private func weighted(_ weight: Int) -> Symbol {
        let shares: [Int: CGFloat] = [
            100: -0.06, 200: -0.045, 300: -0.02, 500: 0.015, 600: 0.03, 700: 0.045, 800: 0.07, 900: 0.09,
        ]
        guard let more = shares[weight] else { return self }
        let thickening = more * min(drawing.box.width / ink.width, drawing.box.height / ink.height)
        let growth = 1 + CGFloat(weight - 400) / 100 * (weight > 400 ? 0.018 : 0.0125)
        var new = self
        new.drawing.thickening = thickening
        new.drawing.box = drawing.box.insetBy(dx: -thickening / 2, dy: -thickening / 2)
        new.size = CGSize(width: size.width * growth, height: size.height * growth)
        new.ink = ink.insetBy(dx: -more / 2, dy: -more / 2).offsetBy(
            dx: (new.size.width - size.width) / 2, dy: (new.size.height - size.height) / 2)
        return new
    }
    /// The same symbol with the sizes that iOS gives to the one with this name.
    private func measured(_ name: String) -> Symbol? {
        guard let line = Host.ask("symbolSize", name) else { return nil }
        // Pixels at a size of 17 with three to a point, then hundredths of the size.
        let n = line.split(separator: " ").dropFirst().compactMap { Double($0) }.map { CGFloat($0) }
        guard n.count == 7 else { return nil }
        var new = self
        new.size = CGSize(width: n[0] / 51, height: n[1] / 51)
        new.rise = new.size.height / 2 - n[2] / 51
        new.ink = CGRect(
            x: n[3] / 100, y: n[4] / 100, width: new.size.width - (n[3] + n[5]) / 100,
            height: new.size.height - (n[4] + n[6]) / 100)
        return new
    }
    /// As large as the drawing, in the middle of the height of capital letters, for names that were not measured.
    private var unmeasured: Symbol {
        let k: CGFloat = 1.36 / 56
        let box = drawing.box
        var new = self
        new.size = CGSize(width: box.width * k, height: box.height * k)
        new.rise = 0.3525
        new.ink = CGRect(origin: .zero, size: new.size)
        return new
    }
    nonisolated(unsafe) static var cache: [String: Symbol] = [:]
    nonisolated(unsafe) static let table: [String: Symbol] = {
        var t: [String: Symbol] = [:]
        for l in (Host.ask("symbols") ?? "").split(separator: "\n") {
            let p = l.split(separator: " ")
            if p.count == 5 {
                let n = p.dropFirst().map { CGFloat(Double($0)!) }
                t[String(p[0])] = Symbol(String(p[0]), CGRect(x: n[0], y: n[1], width: n[2], height: n[3]))
            }
        }
        return t
    }()
    static func find(_ name: String, _ e: EnvironmentValues, weight: Int = 400) -> Symbol {
        regular(name, e).weighted(weight)
    }
    private static func regular(_ name: String, _ e: EnvironmentValues) -> Symbol {
        var n = name
        for v in e.f.symbolVariant.s where !n.contains("." + v) { n += "." + v }
        if let s = cache[n] { return s }
        let drawing =
            lookup(n) ?? lookup(name)
            ?? {
                Host.warn("SF Symbol \"\(name)\" has no stand-in yet; showing a placeholder")
                return Symbol("app", CGRect(x: 8, y: 8, width: 40, height: 40))
            }()
        let s = drawing.measured(n) ?? drawing.measured(name) ?? drawing.unmeasured
        cache[n] = s
        return s
    }
    private static func lookup(_ n: String) -> Symbol? {
        if let a = alias[n], let s = table[a] { return s }
        var p = n.split(separator: ".").map(String.init)
        if let s = table[p.joined(separator: "_")] { return s }
        // Drop decorations one at a time until something close exists.
        let fill = p.contains("fill")
        let bare = p.filter { $0 != "fill" }.joined(separator: ".")
        if fill {
            if let a = alias[bare + ".fill"] ?? alias[bare], let s = table[a + "_fill"] ?? table[a] { return s }
        } else if let a = alias[bare], let s = table[a] {
            return s
        }
        while p.count > 1 {
            p.removeLast()
            let b = p.filter { $0 != "fill" }.joined(separator: "_")
            if let s = (fill ? table[b + "_fill"] : nil) ?? table[b]
                ?? alias[p.joined(separator: ".")].flatMap({ table[$0] })
            {
                return s
            }
        }
        return nil
    }
    static let alias: [String: String] = [
        "magnifyingglass": "search", "snowflake": "snow", "gearshape": "gear_alt", "gearshape.fill": "gear_alt_fill",
        "gearshape.2": "gear_alt", "gearshape.2.fill": "gear_alt_fill", "gear": "gear",
        "line.3.horizontal": "line_horizontal_3", "line.3.horizontal.decrease": "line_horizontal_3_decrease",
        "line.3.horizontal.decrease.circle": "line_horizontal_3_decrease_circle",
        "line.3.horizontal.decrease.circle.fill": "line_horizontal_3_decrease_circle_fill",
        "square.and.arrow.up": "square_arrow_up", "square.and.arrow.up.fill": "square_arrow_up_fill",
        "square.and.arrow.down": "square_arrow_down", "square.and.arrow.down.fill": "square_arrow_down_fill",
        "square.and.pencil": "square_pencil",
        "ellipsis.message": "ellipses_bubble", "message": "bubble_left", "message.fill": "bubble_left_fill",
        "bubble": "bubble_left", "bubble.fill": "bubble_left_fill", "text.bubble": "text_bubble", "car": "car_fill",
        "mappin.and.ellipse": "location_solid", "mappin": "placemark", "mappin.circle.fill": "placemark_fill",
        "mappin.circle": "placemark", "clock.arrow.circlepath": "arrow_counterclockwise_circle",
        "clock.fill": "clock_fill",
        "arrow.triangle.2.circlepath": "arrow_2_circlepath", "arrow.right.square": "arrow_right_square",
        "rectangle.portrait.and.arrow.right": "square_arrow_right",
        "rectangle.portrait.and.arrow.forward": "square_arrow_right",
        "chart.line.uptrend.xyaxis": "graph_square", "chart.xyaxis.line": "graph_square",
        "chart.bar.xaxis": "chart_bar", "checklist": "checkmark_square", "list.clipboard": "doc_on_clipboard",
        "list.clipboard.fill": "doc_on_clipboard_fill", "takeoutbag.and.cup.and.straw": "bag",
        "fork.knife": "circle_grid_hex", "cup.and.saucer.fill": "drop_fill", "cup.and.saucer": "drop",
        "figure.walk": "person", "figure.run": "person_fill", "dumbbell": "bolt_horizontal",
        "dumbbell.fill": "bolt_horizontal_fill", "leaf": "tree", "leaf.fill": "tree", "book.closed": "book",
        "book.closed.fill": "book_fill", "books.vertical": "book", "books.vertical.fill": "book_fill",
        "iphone": "device_phone_portrait", "ipad": "device_tablet_portrait", "laptopcomputer": "device_laptop",
        "macbook": "device_laptop", "xmark.bin": "bin_xmark", "slider.horizontal.3": "slider_horizontal_3",
        "sun.max": "sun_max", "sun.max.fill": "sun_max_fill",
        "dollarsign.circle": "money_dollar_circle", "dollarsign.circle.fill": "money_dollar_circle_fill",
        "dollarsign": "money_dollar", "eurosign": "money_euro", "banknote": "money_dollar",
        "banknote.fill": "money_dollar", "creditcard.fill": "creditcard_fill",
        "bubble.left.and.bubble.right": "bubble_left_bubble_right",
        "bubble.left.and.bubble.right.fill": "bubble_left_bubble_right_fill",
        "photo.on.rectangle": "photo_on_rectangle", "photo.stack": "photo_on_rectangle",
        "hand.thumbsup": "hand_thumbsup", "building.columns": "building_columns",
        "checkmark.square": "checkmark_square", "trash": "trash", "bell.badge": "bell", "bell.badge.fill": "bell_fill",
        "envelope.badge": "envelope_badge", "globe.americas.fill": "globe", "globe.europe.africa.fill": "globe",
        "network": "globe", "target": "scope", "medal": "rosette", "medal.fill": "rosette", "trophy": "rosette",
        "trophy.fill": "rosette",
        "key": "lock_shield", "key.fill": "lock_shield_fill", "pawprint": "paw", "pawprint.fill": "paw_solid",
        "pin": "pin", "pin.fill": "pin_fill", "play.rectangle.fill": "play_rectangle_fill",
        "arrow.up.arrow.down": "arrow_up_arrow_down", "arrow.uturn.backward": "arrow_uturn_left",
        "arrow.uturn.forward": "arrow_uturn_right",
        "chevron.backward": "chevron_left", "chevron.forward": "chevron_right", "arrow.backward": "arrow_left",
        "arrow.forward": "arrow_right", "text.alignleft": "text_alignleft", "calendar.badge.clock": "calendar",
        "person.crop.circle.badge.plus": "person_crop_circle_badge_plus",
        "brain": "lightbulb", "brain.head.profile": "lightbulb", "wand.and.stars": "wand_stars",
        "apple.logo": "logo_apple", "bed.double.fill": "bed_double_fill", "airplane.departure": "airplane",
        "beach.umbrella": "umbrella", "wineglass": "drop", "humidity": "drop", "cloud.sun.fill": "cloud_sun_fill",
        "shippingbox": "cube_box", "shippingbox.fill": "cube_box_fill",
        "circle.dotted": "circle", "circle.inset.filled": "smallcircle_fill_circle",
        "record.circle": "smallcircle_fill_circle", "largecircle.fill.circle": "largecircle_fill_circle",
        "app.badge": "app_badge", "square.fill": "square_fill", "xmark.app": "xmark_square", "document": "doc",
        "document.fill": "doc_fill", "folder.badge.plus": "folder_badge_plus",
        "exclamationmark.triangle.fill": "exclamationmark_triangle_fill",
    ]
}
