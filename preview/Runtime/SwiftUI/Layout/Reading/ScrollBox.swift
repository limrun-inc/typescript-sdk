/// Where a scroll view is, for what is inside it.
final class ScrollBox {
    var offset: CGFloat = 0, across: CGFloat = 0, size = CGSize.zero, id = 0, tracked = false, over = false
    var axis = Axis.vertical
}
