public protocol EnvironmentKey {
    associatedtype Value
    static var defaultValue: Value { get }
}

public struct EnvironmentValues {
    struct Fields {
        /// Sheets use lighter dark-mode surfaces than the screen below them.
        var elevated = false
        var surface: Surface?
        var font: Font?, weight: Font.Weight?, italic = false, design: Font.Design?, width: Font.Width?
        var foreground: Paint?, tint: Color?
        var scheme = ColorScheme.light
        var lineLimit: Int?, reserveLines = false, lineSpacing: CGFloat = 0, lineHeight: AttributedString.LineHeight?,
            minRowHeight: CGFloat?, align = TextAlignment.leading,
            truncation = Text.TruncationMode.tail, minScale: CGFloat = 1,
            /// How many sheets and alerts the view is in.
            level = 0
        var tracking: CGFloat = 0, underline = false, strike = false, monoDigit = false, textCase: Text.Case?
        var imageScale = Image.Scale.medium, symbolMode: SymbolRenderingMode?, symbolVariant = SymbolVariants.none
        var symbolLook: SymbolLook?, contentTransition = ContentTransition.interpolate
        var enabled = true, axis: Axis?, control = ControlSize.regular
        var animation: Animation?
        var nav: NavInfo?, stack: NavStack?, inList = false, listStyle = ListStyleKind.insetGrouped, inRow = false,
            inForm = false, inSection = false, isTakenApart = false
        var labelsHidden = false, menu: MenuScope?, dismiss: DismissAction = .init(f: {}), toolbar = false,
            tabBarHidden = false
        var buttonStyle: any PrimitiveButtonStyle = DefaultButtonStyle(), buttonShape = ButtonBorderShape.automatic,
            toggleStyle: any ToggleStyle = SwitchToggleStyle(), pickerStyle = PickerKind.automatic
        var labelStyle: any LabelStyle = DefaultLabelStyle(), progressStyle: (any ProgressViewStyle)?,
            fieldStyle = FieldKind.automatic, gaugeStyle: Int = 0, datePickerStyle = 0
        /// What a suggestion does with its text when someone taps it.
        var completeSearch: ((String) -> Void)?
        /// Whether a tab bar is below, so that a search field goes to the top.
        var isInTab = false
        /// Of the text in an empty field.
        var promptColor: RGBA?
        var submit: [() -> Void] = [], submitLabel = SubmitLabel.return, keyboard = UIKeyboardType.default,
            autocap = true, autocorrect = true, contentType = ""
        var listRowSpacing: CGFloat = 0, listSectionSpacing = ListSectionSpacing.default
        var refresh: RefreshAction?, scrollDisabled = false, indicators = true, scrollBackgroundHidden = false,
            scrollClips = true, scrollBounces: Bool?,
            scrollContentMargins = EdgeInsets(),
            scrollAnchors = ScrollAnchors(), scrollEndsEditing = true
        var focus: (get: () -> Bool, set: (Bool) -> Void)?, geoScroll: ScrollBox?,
            row: RowScope?
        var redacted: RedactionReasons = [], editMode: Binding<EditMode>?, openURL = OpenURLAction(),
            locale = Locale.current, textSelectable = false
        var calendar = Calendar.current, timeZone = TimeZone.current, dynamicType = DynamicTypeSize.large,
            hSize: UserInterfaceSizeClass? = .compact,
            vSize: UserInterfaceSizeClass? = .regular, safeTopBar = false, scenePhase = ScenePhase.active
    }
    /// Whether nothing differs that a container would change for one of its pieces. In doubt it says no.
    func looksLike(_ other: EnvironmentValues) -> Bool {
        let (a, b) = (f, other.f)
        let isSameText =
            a.font == b.font && a.weight == b.weight && a.italic == b.italic && a.design == b.design
            && a.lineLimit == b.lineLimit && a.align == b.align && a.textCase == b.textCase && a.locale == b.locale
        let isSameControl =
            a.enabled == b.enabled && a.control == b.control && a.imageScale == b.imageScale && a.tint == b.tint
            && a.scheme == b.scheme && a.redacted == b.redacted && type(of: a.buttonStyle) == type(of: b.buttonStyle)
        let isSamePaint =
            switch (a.foreground, b.foreground) {
            case (nil, nil): true
            case (.color(let a), .color(let b)): a == b
            default: false
            }
        return isSameText && isSameControl && isSamePaint && box.user.count == other.box.user.count
            && box.objects.count == other.box.objects.count
    }
    final class Box {
        var f: Fields
        var user: [ObjectIdentifier: Any]
        var objects: [ObjectIdentifier: AnyObject]
        init(_ f: Fields, _ u: [ObjectIdentifier: Any], _ o: [ObjectIdentifier: AnyObject]) {
            self.f = f
            user = u
            objects = o
        }
    }
    private var box: Box
    nonisolated(unsafe) private static let base = Box(Fields(), [:], [:])
    public init() { box = Self.base }
    private mutating func own() { if !isKnownUniquelyReferenced(&box) { box = Box(box.f, box.user, box.objects) } }
    var f: Fields {
        get { box.f }
        _modify {
            own()
            yield &box.f
        }
    }
    var objects: [ObjectIdentifier: AnyObject] {
        get { box.objects }
        _modify {
            own()
            yield &box.objects
        }
    }
    public subscript<K: EnvironmentKey>(k: K.Type) -> K.Value {
        get { box.user[ObjectIdentifier(k)] as? K.Value ?? K.defaultValue }
        set {
            own()
            box.user[ObjectIdentifier(k)] = newValue
        }
    }

    /// The environment for content shown in its own layer: app data stays, container context goes.
    var presented: EnvironmentValues {
        var e = self
        let o = f
        e.f = Fields()
        e.f.scheme = o.scheme
        e.f.tint = o.tint
        e.f.locale = o.locale
        e.f.openURL = o.openURL
        e.f.animation = o.animation
        e.f.calendar = o.calendar
        e.f.level = o.level + 1
        e.f.scenePhase = o.scenePhase
        let device = MainActor.assumeIsolated { Session.shared.device }
        (e.f.hSize, e.f.vSize) = (device.across, device.down)
        return e
    }
    public var font: Font? {
        get { f.font }
        set { f.font = newValue }
    }
    public var colorScheme: ColorScheme {
        get { f.scheme }
        set { f.scheme = newValue }
    }
    public var colorSchemeContrast: ColorSchemeContrast { .standard }
    public var isEnabled: Bool {
        get { f.enabled }
        set { f.enabled = newValue }
    }
    public var lineLimit: Int? {
        get { f.lineLimit }
        set { f.lineLimit = newValue }
    }
    public var lineSpacing: CGFloat {
        get { f.lineSpacing }
        set { f.lineSpacing = newValue }
    }
    /// The least height of rows in lists, or that of iOS when it is nothing.
    public var defaultMinListRowHeight: CGFloat {
        get { f.minRowHeight ?? Font.TextStyle.body.size(min(dynamicTypeSize, .xxxLarge)).line + 30 }
        set { f.minRowHeight = newValue }
    }
    public var multilineTextAlignment: TextAlignment {
        get { f.align }
        set { f.align = newValue }
    }
    public var minimumScaleFactor: CGFloat {
        get { f.minScale }
        set { f.minScale = newValue }
    }
    public var imageScale: Image.Scale {
        get { f.imageScale }
        set { f.imageScale = newValue }
    }
    public var controlSize: ControlSize {
        get { f.control }
        set { f.control = newValue }
    }
    public var dismiss: DismissAction { f.dismiss }
    public var isPresented: Bool { f.dismiss.presented }
    public var presentationMode: Binding<PresentationMode> {
        let d = f.dismiss
        return Binding(get: { PresentationMode(isPresented: d.presented, d: d) }, set: { _ in })
    }
    public var openURL: OpenURLAction {
        get { f.openURL }
        set { f.openURL = newValue }
    }
    public var refresh: RefreshAction? { f.refresh }
    public var scenePhase: ScenePhase {
        get { f.scenePhase }
        set { f.scenePhase = newValue }
    }
    public var locale: Locale {
        get { f.locale }
        set { f.locale = newValue }
    }
    public var calendar: Calendar {
        get { f.calendar }
        set { f.calendar = newValue }
    }
    public var timeZone: TimeZone {
        get { f.timeZone }
        set { f.timeZone = newValue }
    }
    /// Bars stand at a side only on devices that unfold.
    public var toolbarVerticalEdge: HorizontalEdge? { nil }
    public var layoutDirection: LayoutDirection {
        get { .leftToRight }
        set {}
    }
    public var horizontalSizeClass: UserInterfaceSizeClass? {
        get { f.hSize }
        set { f.hSize = newValue }
    }
    public var verticalSizeClass: UserInterfaceSizeClass? {
        get { f.vSize }
        set { f.vSize = newValue }
    }
    public var dynamicTypeSize: DynamicTypeSize {
        get { f.dynamicType }
        set { f.dynamicType = newValue }
    }
    public var redactionReasons: RedactionReasons {
        get { f.redacted }
        set { f.redacted = newValue }
    }
    public var editMode: Binding<EditMode>? {
        get { f.editMode ?? f.nav?.editMode }
        set { f.editMode = newValue }
    }
    public var displayScale: CGFloat {
        get { 3 }
        set {}
    }
    public var pixelLength: CGFloat { 1 / 3 }
    public var accessibilityReduceMotion: Bool { Host.ask("reduceMotion") == "1" }
    public var accessibilityPlayAnimatedImages: Bool { true }
    public var accessibilityDimFlashingLights: Bool { false }
    public var accessibilityReduceTransparency: Bool { false }
    public var accessibilityDifferentiateWithoutColor: Bool { false }
    public var accessibilityVoiceOverEnabled: Bool { false }
    public var isSearching: Bool { f.nav?.st.isSearching ?? false }
    public var dismissSearch: DismissSearchAction { DismissSearchAction(nav: f.nav) }
    public var requestReview: RequestReviewAction { .init() }
    public var isLuminanceReduced: Bool {
        get { false }
        set {}
    }
}

/// What a presentation draws its content on. It is decided after the content is built, so this is a class.
final class Surface {
    /// Half open sheets float above the app and let it shine through.
    var isGlass = false
}
