import Components

/// Drawn by the same component as the dots of a `TabView`. A tap on either side goes one page that way.
@MainActor @preconcurrency open class UIPageControl: UIControl {
    private let dots = PageControl()
    open var numberOfPages = 0 { didSet { invalidateIntrinsicContentSize() } }
    open var currentPage = 0 {
        didSet {
            currentPage = min(max(0, currentPage), max(0, numberOfPages - 1))
            _viewChanged()
        }
    }
    open var hidesForSinglePage = false { didSet { _viewChanged() } }
    open var pageIndicatorTintColor: UIColor?, currentPageIndicatorTintColor: UIColor?
    public override init(frame: CGRect) {
        super.init(frame: frame)
        dots.takesTouches = true
        dots.responder.setRecognizers([
            Recognizer(
                .tap(count: 1),
                ended: { [weak self] touch in
                    guard let self else { return }
                    let before = currentPage
                    currentPage += touch.location.x < bounds.width / 2 ? -1 : 1
                    if currentPage != before { sendActions(for: .valueChanged) }
                })
        ])
    }
    public required init?(coder: NSCoder) { nil }
    open override var intrinsicContentSize: CGSize {
        dots.count = numberOfPages
        return dots.sizeThatFits(width: nil, height: nil)
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { intrinsicContentSize }
    override var component: Component? {
        dots.appearance = appearance
        dots.count = hidesForSinglePage && numberOfPages < 2 ? 0 : numberOfPages
        dots.current = currentPage
        return dots
    }
}
