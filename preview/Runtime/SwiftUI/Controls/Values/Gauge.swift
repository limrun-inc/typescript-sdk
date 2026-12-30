public struct GaugeStyleKind: Sendable {
    let n: Int
    public static let automatic = Self(n: 0), linearCapacity = Self(n: 0), accessoryLinearCapacity = Self(n: 0),
        accessoryLinear = Self(n: 0), accessoryCircular = Self(n: 1), accessoryCircularCapacity = Self(n: 1)
}

public struct Gauge<Label: View, CurrentValueLabel: View>: View {
    let f: Double, l: Label, c: CurrentValueLabel
    public init<N: BinaryFloatingPoint>(
        value: N, in r: ClosedRange<N> = 0...1, @ViewBuilder label: () -> Label,
        @ViewBuilder currentValueLabel: () -> CurrentValueLabel
    ) {
        f = Double((value - r.lowerBound) / (r.upperBound - r.lowerBound))
        l = label()
        c = currentValueLabel()
    }
    public var body: some View {
        Built { x in
            x.env.f.gaugeStyle == 1
                ? x.build(
                    ZStack {
                        Circle().stroke(Color.fill, lineWidth: 6)
                        Circle().trim(from: 0, to: f).stroke(
                            Color.accentColor, style: StrokeStyle(lineWidth: 6, lineCap: .round)
                        ).rotationEffect(.degrees(-90))
                        c.font(.system(size: 16, weight: .medium))
                    }.frame(width: 52, height: 52).padding(3))
                : x.build(
                    VStack(spacing: 10) {
                        l
                        GeometryReader { space in
                            Color.fill
                            Capsule().fill(Color.accentColor).frame(width: space.size.width * min(1, max(0, f)))
                        }.frame(height: 16).clipShape(Capsule())
                        c.font(.caption).foregroundStyle(.secondary)
                    }, 1)
        }
    }
}

extension Gauge where CurrentValueLabel == EmptyView {
    public init<N: BinaryFloatingPoint>(value: N, in r: ClosedRange<N> = 0...1, @ViewBuilder label: () -> Label) {
        self.init(value: value, in: r, label: label) { EmptyView() }
    }
}

extension View {
    public func gaugeStyle(_ s: GaugeStyleKind) -> some View { env { $0.f.gaugeStyle = s.n } }
}
