# Navigation controllers and their bars

## Behaviour

- **`UINavigationController`** shows its view controllers as the screens of a `NavigationStack`, with the same bars and the same movement.
- **What everybody hears.** A push calls `willMove(toParent:)` at once. In the next moment the new view loads, then: the old one's `viewWillDisappear`, the new one's `viewWillAppear`, the delegate's `willShow`, the movement, the old one's `viewDidDisappear`, the new one's `viewDidAppear` and `didMove(toParent:)`, and the delegate's `didShow`. Popping calls `willMove(toParent: nil)` at once and `didMove(toParent: nil)` after `viewDidDisappear`. The first controller hears `didShow` before `viewDidAppear`.
- A change during a movement waits until it is over and everybody has heard of it. So does one that a controller makes while it hears of the last. Several changes in a row are one movement. Controllers that are covered from the start do not load their view, and those that are popped without having been seen leave at once.
- The back button does what `popViewController` does. At the root, that returns nothing and changes nothing.
- **Titles** come from `navigationItem.title`, or from the hosted SwiftUI view where the item has none. They are large if `prefersLargeTitles` is on and `largeTitleDisplayMode` allows it. A large title is in front of the content of a table, a collection or another scroll view, and scrolls away with it. Pinned headers stop below what is left of the bar.
- **Bar buttons**: neighbouring icons share one piece of glass, and every text has its own. Done and prominent buttons are filled. The first item on the right is at the edge. `.done`, `.save` and others of the system have an icon or a text as in the table in `UIBarButtonItem.swift`. A tint colors the text or the icon. A button with a menu opens it on a tap, or, if it has an action too, for a finger that stays.
- **`hidesBottomBarWhenPushed`** counts at the moment of the push. A later change has no effect.
- Without a bar, content starts at the top of the safe area.
- **`UISearchController`** in a navigation item is the search field of `searchable`. The updater hears every change and the start and the end of searching, the delegates of the bar and the controller hear theirs.

## Evidence

Measured on 30 December 2026 on iOS 27.2 (iPhone 18 Pro). `Tests/Apps/Navigating.swift` writes down the same lines there as here, and `NavigatingTests` checks them. The rules for bar buttons, titles and `hidesBottomBarWhenPushed` were read from pictures of `Tests/Apps/FruitTable.swift` and of bars with every system item.

## Open questions

- iOS keeps the search field hidden until someone pulls the content down. Here it shows from the start.
- iOS puts the buttons of a toolbar beside the tab bar, not above it.
- Swiping back from the edge, `transitionCoordinator`, and movements of an app's own.
- Colors of `UINavigationBarAppearance`.
- In what order the delegates of a search hear. The questions whether editing may begin or end are not asked, and a `searchResultsController` does not show.
