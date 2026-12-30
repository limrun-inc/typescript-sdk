/// Content shown in a menu, alert or dialog, where buttons draw as that container's rows.
@MainActor final class MenuScope {
    enum K { case menu, alert, dialog, swipe }
    let k: K
    let close: () -> Void
    init(_ k: K, _ c: @escaping () -> Void) {
        self.k = k
        close = c
    }
}

struct MenuRow<L: View>: View {
    let scope: MenuScope, role: ButtonRole?, action: () -> Void, label: L
    var check = false
    var body: some View {
        let go = {
            scope.close()
            action()
        }
        switch scope.k {
        case .menu:
            Tappable(go) {
                HStack(spacing: 0) {
                    Image(systemName: "checkmark").font(.system(size: 14, weight: .semibold)).frame(width: 22).opacity(
                        check ? 1 : 0)
                    label.labelStyle(MenuLabelStyle()).font(.body).foregroundStyle(
                        role == .destructive ? Color.red : .primary)
                    Spacer(minLength: 0)
                }.padding(.horizontal, 14).frame(height: 44)
            }
        case .alert, .dialog:
            Built { c in
                c.build(
                    Tappable(go) {
                        label.font(.system(size: 17, weight: .medium)).foregroundStyle(
                            role == .destructive ? Color.red : c.env.f.tint ?? .primary
                        ).frame(maxWidth: .infinity).frame(height: 48).background(Color.fill, in: Capsule())
                    })
            }
        case .swipe:
            Built { c in
                c.build(
                    Tappable(go) {
                        label.labelStyle(.iconOnly).font(.system(size: 13, weight: .medium)).foregroundStyle(.white)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                            .background(role == .destructive ? Color.red : c.env.f.tint ?? .gray, in: Capsule())
                    })
            }
        }
    }
}

struct MenuLabelStyle: LabelStyle {
    func makeBody(configuration c: Configuration) -> some View {
        HStack(spacing: 12) {
            c.icon.frame(width: 22)
            c.title
        }
    }
}
