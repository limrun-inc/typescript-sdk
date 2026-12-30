/// Makes the cells that an app registered. UIKit calls an initializer on any class of cells. In Swift, only one that is
/// `required` may be called like that, which those of apps are not. But a class finds its methods at fixed places, so one
/// that differs only in saying `required` finds the same initializer there. Tests/Apps/Tables.swift would stop if a
/// compiler ever changed that.
@MainActor enum CellMaker {
    static func row(_ type: UITableViewCell.Type, _ id: String) -> UITableViewCell {
        let made = unsafeBitCast(type, to: _RequiredStyledView.Type.self).init(style: .default, reuseIdentifier: id)
        return unsafeDowncast(made as AnyObject, to: UITableViewCell.self)
    }
    static func edge(_ type: UITableViewHeaderFooterView.Type, _ id: String) -> UITableViewHeaderFooterView {
        let made = unsafeBitCast(type, to: _RequiredReusableView.Type.self).init(reuseIdentifier: id)
        return unsafeDowncast(made as AnyObject, to: UITableViewHeaderFooterView.self)
    }
    /// For classes that are made with a frame.
    static func plain<T: UIView>(_ type: T.Type) -> T {
        let made = unsafeBitCast(type, to: _RequiredView.Type.self).init(frame: .zero)
        return unsafeDowncast(made as AnyObject, to: T.self)
    }
}

// Pairs of classes that differ only in `required`. Stored properties would move the initializers to other places. All
// are open, as the compiler calls the initializers of classes that nobody can subclass without looking for them.

/// What cells of tables are.
open class _StyledView: UIView {
    public init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) { super.init(frame: .zero) }
    public required init?(coder: NSCoder) { nil }
}
open class _RequiredStyledView: UIView {
    public required init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) { super.init(frame: .zero) }
    public required init?(coder: NSCoder) { nil }
}
/// What headers and footers of tables are.
open class _ReusableView: UIView {
    public init(reuseIdentifier: String?) { super.init(frame: .zero) }
    public required init?(coder: NSCoder) { nil }
}
open class _RequiredReusableView: UIView {
    public required init(reuseIdentifier: String?) { super.init(frame: .zero) }
    public required init?(coder: NSCoder) { nil }
}
open class _RequiredView: UIView {
    public required override init(frame: CGRect) { super.init(frame: frame) }
    public required init?(coder: NSCoder) { nil }
}
