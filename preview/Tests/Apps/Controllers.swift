import AuthenticationServices
import LinkPresentation
import SwiftUI
import UIKit

/// UIKit's tabs and segments, the sign-in button and a link.
@main struct ControllersApp: App {
    var body: some Scene { WindowGroup { Tabs().ignoresSafeArea().accentColor(.accentColor) } }
}

struct Tabs: UIViewControllerRepresentable {
    func makeCoordinator() -> Judge { Judge() }
    func makeUIViewController(context: Context) -> UITabBarController {
        let tabs = UITabBarController()
        let controllers = [
            UIHostingController(rootView: AnyView(First())), UIHostingController(rootView: AnyView(Second())),
            UIHostingController(rootView: AnyView(Text("Never shown"))),
        ]
        for (controller, name) in zip(controllers, ["First", "Second", "Closed"]) {
            controller.tabBarItem = UITabBarItem(title: name, image: UIImage(systemName: "star"), tag: 0)
        }
        tabs.viewControllers = controllers
        tabs.delegate = context.coordinator
        return tabs
    }
    func updateUIViewController(_ tabs: UITabBarController, context: Context) {}

    final class Judge: NSObject, UITabBarControllerDelegate {
        func tabBarController(_ controller: UITabBarController, shouldSelect other: UIViewController) -> Bool {
            other.tabBarItem.title != "Closed"
        }
    }
}

struct First: View {
    @State private var segment = 1
    @State private var answer = "nothing"
    var body: some View {
        VStack(spacing: 12) {
            Text("Segment \(segment)")
            Segments(selection: $segment)
            Text("Sign in: \(answer)")
            SignInWithAppleButton(.signUp) {
                $0.requestedScopes = [.email]
            } onCompletion: {
                if case .failure(let error as ASAuthorizationError) = $0, error.code == .canceled {
                    answer = "canceled"
                }
            }
            .frame(height: 50)
            Link()
        }
        .padding()
    }
}

struct Segments: UIViewRepresentable {
    @Binding var selection: Int
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> UISegmentedControl {
        let control = UISegmentedControl(items: ["One", "Two", "Three long"])
        control.addTarget(context.coordinator, action: #selector(Coordinator.changed(_:)), for: .valueChanged)
        return control
    }
    func updateUIView(_ control: UISegmentedControl, context: Context) { control.selectedSegmentIndex = selection }
    final class Coordinator: NSObject {
        let owner: Segments
        init(_ owner: Segments) { self.owner = owner }
        @objc func changed(_ sender: UISegmentedControl) { owner.selection = sender.selectedSegmentIndex }
    }
}

struct Link: UIViewRepresentable {
    func makeUIView(context: Context) -> LPLinkView {
        let metadata = LPLinkMetadata()
        metadata.title = "A title of the page"
        metadata.url = URL(string: "https://www.example.org/some/page")
        return LPLinkView(metadata: metadata)
    }
    func updateUIView(_ view: LPLinkView, context: Context) {}
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: LPLinkView, context: Context) -> CGSize? {
        uiView.sizeThatFits(CGSize(width: proposal.width ?? 300, height: 1000))
    }
}

/// Pages of UIKit with its dots, both told and telling which page shows.
struct Second: View {
    @State private var page = 0
    var body: some View {
        VStack {
            Pages(controllers: ["A", "B", "C"].map { UIHostingController(rootView: Text("Page \($0)")) }, page: $page)
            Dots(page: $page).frame(height: 40)
            Text("Shows \(page)")
        }
    }
}

struct Pages: UIViewControllerRepresentable {
    let controllers: [UIViewController]
    @Binding var page: Int
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIViewController(context: Context) -> UIPageViewController {
        let pages = UIPageViewController(transitionStyle: .scroll, navigationOrientation: .horizontal)
        pages.dataSource = context.coordinator
        pages.delegate = context.coordinator
        return pages
    }
    func updateUIViewController(_ pages: UIPageViewController, context: Context) {
        pages.setViewControllers([context.coordinator.owner.controllers[page]], direction: .forward, animated: true)
    }
    final class Coordinator: NSObject, UIPageViewControllerDataSource, UIPageViewControllerDelegate {
        let owner: Pages
        init(_ owner: Pages) { self.owner = owner }
        private func neighbor(_ controller: UIViewController, _ step: Int) -> UIViewController? {
            let index = owner.controllers.firstIndex(of: controller)! + step
            return owner.controllers.indices.contains(index) ? owner.controllers[index] : nil
        }
        func pageViewController(
            _ pages: UIPageViewController, viewControllerBefore controller: UIViewController
        ) -> UIViewController? { neighbor(controller, -1) }
        func pageViewController(
            _ pages: UIPageViewController, viewControllerAfter controller: UIViewController
        ) -> UIViewController? { neighbor(controller, 1) }
        func pageViewController(
            _ pages: UIPageViewController, didFinishAnimating finished: Bool,
            previousViewControllers: [UIViewController], transitionCompleted completed: Bool
        ) { owner.page = owner.controllers.firstIndex(of: pages.viewControllers!.first!)! }
    }
}

struct Dots: UIViewRepresentable {
    @Binding var page: Int
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> UIPageControl {
        let dots = UIPageControl()
        dots.numberOfPages = 3
        dots.backgroundColor = .darkGray
        dots.addTarget(context.coordinator, action: #selector(Coordinator.changed(_:)), for: .valueChanged)
        return dots
    }
    func updateUIView(_ dots: UIPageControl, context: Context) { dots.currentPage = page }
    final class Coordinator: NSObject {
        let owner: Dots
        init(_ owner: Dots) { self.owner = owner }
        @objc func changed(_ sender: UIPageControl) { owner.page = sender.currentPage }
    }
}
