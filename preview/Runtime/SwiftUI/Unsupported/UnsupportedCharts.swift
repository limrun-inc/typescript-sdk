extension View {
    public func chartScrollableAxes(_ axes: Axis.Set) -> some View { ignored() }
    public func chartXVisibleDomain<P: Plottable & Numeric>(length: P) -> some View { ignored() }
    public func chartYVisibleDomain<P: Plottable & Numeric>(length: P) -> some View { ignored() }
    public func chartScrollPosition<P: Plottable>(x: Binding<P>) -> some View { ignored() }
    public func chartScrollPosition<P: Plottable>(y: Binding<P>) -> some View { ignored() }
    public func chartScrollPosition<P: Plottable>(initialX: P) -> some View { ignored() }
    public func chartXScale<D: ScaleDomain, R>(domain: D, range: R, type: ScaleType? = nil) -> some View {
        chartXScale(domain: domain).ignored()
    }
    public func chartYScale<D: ScaleDomain, R>(domain: D, range: R, type: ScaleType? = nil) -> some View {
        chartYScale(domain: domain).ignored()
    }
    public func chartAngleSelection<P: Plottable>(value: Binding<P?>) -> some View { ignored() }
}
