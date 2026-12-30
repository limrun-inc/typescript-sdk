/// The field of a search controller. It shows in the bar of a navigation controller, not as a view of its own yet.
@MainActor @preconcurrency open class UISearchBar: UIView {
    public enum Style: Int, Sendable { case `default`, prominent, minimal }
    open weak var delegate: (any UISearchBarDelegate)?
    open var text: String? { didSet { if text != oldValue { SwiftUI._viewChanged() } } }
    open var placeholder: String? { didSet { SwiftUI._viewChanged() } }
    open var prompt: String?, barTintColor: UIColor?, backgroundImage: UIImage?
    open var searchBarStyle = Style.default, showsCancelButton = false, isTranslucent = true
    open var scopeButtonTitles: [String]? { didSet { SwiftUI._viewChanged() } }
    open var selectedScopeButtonIndex = 0 { didSet { SwiftUI._viewChanged() } }
    open var showsScopeBar = false
    open var autocapitalizationType = UITextAutocapitalizationType.sentences,
        autocorrectionType = UITextAutocorrectionType.default, keyboardType = UIKeyboardType.default,
        returnKeyType = UIReturnKeyType.search
    open func setShowsCancelButton(_ shows: Bool, animated: Bool) { showsCancelButton = shows }
}
@MainActor @preconcurrency public protocol UISearchBarDelegate: NSObjectProtocol {
    func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String)
    func searchBar(_ searchBar: UISearchBar, selectedScopeButtonIndexDidChange selectedScope: Int)
    func searchBarSearchButtonClicked(_ searchBar: UISearchBar)
    func searchBarCancelButtonClicked(_ searchBar: UISearchBar)
    func searchBarShouldBeginEditing(_ searchBar: UISearchBar) -> Bool
    func searchBarTextDidBeginEditing(_ searchBar: UISearchBar)
    func searchBarShouldEndEditing(_ searchBar: UISearchBar) -> Bool
    func searchBarTextDidEndEditing(_ searchBar: UISearchBar)
}
extension UISearchBarDelegate {
    public func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) {}
    public func searchBar(_ searchBar: UISearchBar, selectedScopeButtonIndexDidChange selectedScope: Int) {}
    public func searchBarSearchButtonClicked(_ searchBar: UISearchBar) {}
    public func searchBarCancelButtonClicked(_ searchBar: UISearchBar) {}
    public func searchBarShouldBeginEditing(_ searchBar: UISearchBar) -> Bool { true }
    public func searchBarTextDidBeginEditing(_ searchBar: UISearchBar) {}
    public func searchBarShouldEndEditing(_ searchBar: UISearchBar) -> Bool { true }
    public func searchBarTextDidEndEditing(_ searchBar: UISearchBar) {}
}

@MainActor @preconcurrency public protocol UISearchResultsUpdating: NSObjectProtocol {
    func updateSearchResults(for searchController: UISearchController)
}
@MainActor @preconcurrency public protocol UISearchControllerDelegate: NSObjectProtocol {
    func willPresentSearchController(_ searchController: UISearchController)
    func didPresentSearchController(_ searchController: UISearchController)
    func willDismissSearchController(_ searchController: UISearchController)
    func didDismissSearchController(_ searchController: UISearchController)
}
extension UISearchControllerDelegate {
    public func willPresentSearchController(_ searchController: UISearchController) {}
    public func didPresentSearchController(_ searchController: UISearchController) {}
    public func willDismissSearchController(_ searchController: UISearchController) {}
    public func didDismissSearchController(_ searchController: UISearchController) {}
}

/// Searches the view controller whose navigation item it is given to. Specified in Specs/Platform/UIKitNavigation.md.
@MainActor @preconcurrency open class UISearchController: UIViewController {
    public let searchResultsController: UIViewController?
    public let searchBar = UISearchBar(frame: .zero)
    open weak var searchResultsUpdater: (any UISearchResultsUpdating)?
    open weak var delegate: (any UISearchControllerDelegate)?
    open var obscuresBackgroundDuringPresentation = true, hidesNavigationBarDuringPresentation = true,
        automaticallyShowsCancelButton = true, automaticallyShowsSearchResultsController = true,
        showsSearchResultsController = false
    open var isActive = false {
        didSet {
            guard isActive != oldValue else { return }
            if isActive {
                delegate?.willPresentSearchController(self)
                searchBar.delegate?.searchBarTextDidBeginEditing(searchBar)
                delegate?.didPresentSearchController(self)
            } else {
                delegate?.willDismissSearchController(self)
                searchBar.text = ""
                searchBar.delegate?.searchBarTextDidEndEditing(searchBar)
                delegate?.didDismissSearchController(self)
            }
            searchResultsUpdater?.updateSearchResults(for: self)
            SwiftUI._viewChanged()
        }
    }
    public init(searchResultsController: UIViewController?) {
        self.searchResultsController = searchResultsController
        super.init(nibName: nil, bundle: nil)
    }
    public required init?(coder: NSCoder) { nil }

    /// Someone closed the search.
    func cancel() {
        searchBar.delegate?.searchBarCancelButtonClicked(searchBar)
        isActive = false
    }
    /// Someone typed.
    func type(_ text: String) {
        guard text != searchBar.text ?? "" else { return }
        searchBar.text = text
        searchBar.delegate?.searchBar(searchBar, textDidChange: text)
        searchResultsUpdater?.updateSearchResults(for: self)
    }
}
