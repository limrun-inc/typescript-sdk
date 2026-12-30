/// What the size of the screen says about the device. Specs/Layout/Devices.md has the measurements.
struct DeviceShape {
    let screen: CGSize
    var isPad: Bool { min(screen.width, screen.height) > 600 }
    var isUpright: Bool { screen.height > screen.width }
    /// A phone on its side, which is too low for large titles and half open sheets.
    var isLow: Bool { !isPad && screen.width > screen.height }
    var across: UserInterfaceSizeClass { isPad || screen.width > 900 ? .regular : .compact }
    var down: UserInterfaceSizeClass { isLow ? .compact : .regular }
    /// The space beside titles and grouped lists, and around what is in a row of such a list.
    var margin: CGFloat { isPad || isLow ? 20 : 16 }
    var rowInset: CGFloat { isPad ? 20 : 16 }
    /// The space above a navigation bar where there is no status bar.
    var barTop: CGFloat { isLow ? 24 : 0 }
}

extension Session { var device: DeviceShape { DeviceShape(screen: screen) } }
