extension View {
    public func padding(_ i: EdgeInsets) -> some View { wrap { PaddingElement($0, i, $1) } }

    public func padding(_ e: Edge.Set = .all, _ v: CGFloat? = nil) -> some View { padding(e.insets(v ?? 16)) }

    public func padding(_ v: CGFloat) -> some View { padding(.all, v) }

    public func frame(width: CGFloat? = nil, height: CGFloat? = nil, alignment: Alignment = .center) -> some View {
        wrap { FrameElement($0, width, height, alignment, $1) }
    }

    public func frame(
        minWidth: CGFloat? = nil, idealWidth: CGFloat? = nil, maxWidth: CGFloat? = nil, minHeight: CGFloat? = nil,
        idealHeight: CGFloat? = nil, maxHeight: CGFloat? = nil, alignment: Alignment = .center
    ) -> some View {
        wrap { c, e in
            let f = FlexFrameElement(c)
            f.minW = minWidth
            f.idealW = idealWidth
            f.maxW = maxWidth
            f.minH = minHeight
            f.idealH = idealHeight
            f.maxH = maxHeight
            f.a = alignment
            f.adopt(e)
            return f
        }
    }

    public func fixedSize() -> some View { fixedSize(horizontal: true, vertical: true) }

    public func fixedSize(horizontal: Bool, vertical: Bool) -> some View {
        wrap { FixedElement($0, horizontal, vertical, $1) }
    }

    public func aspectRatio(_ r: CGFloat? = nil, contentMode: ContentMode) -> some View {
        wrap { AspectElement($0, r, contentMode == .fill, $1) }
    }

    public func aspectRatio(_ s: CGSize, contentMode: ContentMode) -> some View {
        aspectRatio(s.width / s.height, contentMode: contentMode)
    }

    public func scaledToFit() -> some View { aspectRatio(contentMode: .fit) }

    public func scaledToFill() -> some View { aspectRatio(contentMode: .fill) }

    public func offset(x: CGFloat = 0, y: CGFloat = 0) -> some View { wrap { OffsetElement($0, x, y, $1) } }

    public func offset(_ s: CGSize) -> some View { offset(x: s.width, y: s.height) }

    public func position(x: CGFloat = 0, y: CGFloat = 0) -> some View { position(CGPoint(x: x, y: y)) }

    public func position(_ p: CGPoint) -> some View { wrap { PositionElement($0, p, $1) } }

    public func layoutPriority(_ v: Double) -> some View { trait { $0.priority = v } }

    public func zIndex(_ v: Double) -> some View { trait { $0.z = v } }

    public func alignmentGuide(_ g: HorizontalAlignment, computeValue f: @escaping (ViewDimensions) -> CGFloat)
        -> some View
    {
        wrap { c, e in
            let z = ZElement(c, .center, [e])
            z.traits.hGuides.append((g, f))
            return z
        }
    }

    public func alignmentGuide(_ g: VerticalAlignment, computeValue f: @escaping (ViewDimensions) -> CGFloat)
        -> some View
    {
        wrap { c, e in
            let z = ZElement(c, .center, [e])
            z.traits.vGuides.append((g, f))
            return z
        }
    }

    public func layoutValue<K: LayoutValueKey>(key: K.Type, value: K.Value) -> some View {
        trait { $0.layout[ObjectIdentifier(key)] = value }
    }

    public func gridColumnAlignment(_ a: HorizontalAlignment) -> some View { trait { $0.columnAlignment = a } }
    public func gridCellColumns(_ n: Int) -> some View { trait { $0.columns = n } }

    public func coordinateSpace(name: some Hashable) -> some View {
        let n = AnyHashable(name)
        return wrap { c, e in SpaceElement(c, n, e) }
    }

    public func coordinateSpace(_ n: NamedCoordinateSpace) -> some View { coordinateSpace(name: n.n) }
}
