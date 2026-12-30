public struct DatePickerComponents: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let hourAndMinute = Self(rawValue: 1), date = Self(rawValue: 2)
}

public struct _DateStyle: Sendable {
    let n: Int
    public static let automatic = Self(n: 0), compact = Self(n: 0), graphical = Self(n: 1), wheel = Self(n: 0)
}

public struct GraphicalDatePickerStyle { public init() {} }

public struct CompactDatePickerStyle { public init() {} }

public struct DatePicker<Label: View>: View {
    let l: Label, b: Binding<Date>, c: DatePickerComponents, lo: Date?, hi: Date?
    init(_ b: Binding<Date>, _ lo: Date?, _ hi: Date?, _ c: DatePickerComponents, _ l: Label) {
        self.l = l
        self.b = b
        self.c = c
        self.lo = lo
        self.hi = hi
    }
    public init(
        selection: Binding<Date>, displayedComponents: DatePickerComponents = [.hourAndMinute, .date],
        @ViewBuilder label: () -> Label
    ) { self.init(selection, nil, nil, displayedComponents, label()) }
    public init(
        selection: Binding<Date>, in r: ClosedRange<Date>,
        displayedComponents: DatePickerComponents = [.hourAndMinute, .date], @ViewBuilder label: () -> Label
    ) { self.init(selection, r.lowerBound, r.upperBound, displayedComponents, label()) }
    public init(
        selection: Binding<Date>, in r: PartialRangeFrom<Date>,
        displayedComponents: DatePickerComponents = [.hourAndMinute, .date], @ViewBuilder label: () -> Label
    ) { self.init(selection, r.lowerBound, nil, displayedComponents, label()) }
    public init(
        selection: Binding<Date>, in r: PartialRangeThrough<Date>,
        displayedComponents: DatePickerComponents = [.hourAndMinute, .date], @ViewBuilder label: () -> Label
    ) { self.init(selection, nil, r.upperBound, displayedComponents, label()) }
    public var body: some View {
        Built { x in
            if x.env.f.datePickerStyle == 1 {
                return x.build(
                    VStack(alignment: .leading) {
                        if c.contains(.date) { MonthGrid(date: b, lo: lo, hi: hi) }
                        if c.contains(.hourAndMinute) {
                            HStack {
                                Text("Time")
                                Spacer()
                                DatePill(b: b, time: true)
                            }
                        }
                    }, 2)
            }
            let pills = HStack(spacing: 6) {
                if c.contains(.date) { DatePill(b: b, time: false) }
                if c.contains(.hourAndMinute) { DatePill(b: b, time: true) }
            }
            return x.env.f.labelsHidden
                ? x.build(pills)
                : x.build(
                    HStack {
                        l
                        Spacer(minLength: 8)
                        pills
                    }, 1)
        }
    }
}

extension DatePicker where Label == Text {
    public init(
        _ k: LocalizedStringKey, selection: Binding<Date>,
        displayedComponents: DatePickerComponents = [.hourAndMinute, .date]
    ) { self.init(selection, nil, nil, displayedComponents, Text(k)) }
    public init(
        _ k: LocalizedStringKey, selection: Binding<Date>, in r: ClosedRange<Date>,
        displayedComponents: DatePickerComponents = [.hourAndMinute, .date]
    ) { self.init(selection, r.lowerBound, r.upperBound, displayedComponents, Text(k)) }
    public init(
        _ k: LocalizedStringKey, selection: Binding<Date>, in r: PartialRangeFrom<Date>,
        displayedComponents: DatePickerComponents = [.hourAndMinute, .date]
    ) { self.init(selection, r.lowerBound, nil, displayedComponents, Text(k)) }
    public init(
        _ k: LocalizedStringKey, selection: Binding<Date>, in r: PartialRangeThrough<Date>,
        displayedComponents: DatePickerComponents = [.hourAndMinute, .date]
    ) { self.init(selection, nil, r.upperBound, displayedComponents, Text(k)) }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ s: S, selection: Binding<Date>, displayedComponents: DatePickerComponents = [.hourAndMinute, .date]
    ) { self.init(selection, nil, nil, displayedComponents, Text(s)) }
}

struct DatePill: View {
    let b: Binding<Date>, time: Bool
    var body: some View {
        Text(
            time
                ? b.wrappedValue.formatted(.dateTime.hour().minute().localized)
                : b.wrappedValue.formatted(.dateTime.day().month().year().localized)
        ).foregroundStyle(.primary).padding(.horizontal, 12).frame(height: 34).background(Color.fill3, in: Capsule())
            .overlay { Built { c in [dateArea(c, b, time)] } }
    }
}

/// The page's own date control, over the pill that shows the value.
@MainActor private func dateArea(_ c: _BuildContext, _ b: Binding<Date>, _ time: Bool) -> LayoutElement {
    ComponentElement(c) {
        PagePicker()
    } _: { picker in
        let c = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: b.wrappedValue)
        picker.kind = time ? .time : .date
        picker.value =
            time
            ? String(format: "%02d:%02d", c.hour!, c.minute!)
            : String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
        picker.changed = {
            let v = $0.split(whereSeparator: { "-:".contains($0) }).compactMap { Int($0) }
            var c = c
            if time, v.count >= 2 {
                c.hour = v[0]
                c.minute = v[1]
            } else if v.count == 3 {
                c.year = v[0]
                c.month = v[1]
                c.day = v[2]
            } else {
                return
            }
            if let x = Calendar.current.date(from: c) { b.wrappedValue = x }
        }
    }
}

struct MonthGrid: View {
    /// The month it shows first.
    let start: Date
    /// Whether the first month becomes the one of the day that was picked.
    let followsPick: Bool
    let isPicked: (Date) -> Bool, pick: (Date) -> Void, lo: Date?, hi: Date?
    @State private var shift = 0

    init(date: Binding<Date>, lo: Date?, hi: Date?) {
        let calendar = Calendar.current
        start = date.wrappedValue
        followsPick = true
        isPicked = { calendar.isDate($0, inSameDayAs: date.wrappedValue) }
        pick = {
            let time = calendar.dateComponents([.hour, .minute], from: date.wrappedValue)
            date.wrappedValue = calendar.date(bySettingHour: time.hour!, minute: time.minute!, second: 0, of: $0)!
        }
        (self.lo, self.hi) = (lo, hi)
    }

    init(days: Binding<Set<DateComponents>>, lo: Date?, hi: Date?) {
        let calendar = Calendar.current
        func same(_ day: Date) -> DateComponents? {
            days.wrappedValue.first { calendar.date(from: $0).map { calendar.isDate($0, inSameDayAs: day) } ?? false }
        }
        start = Date()
        followsPick = false
        isPicked = { same($0) != nil }
        pick = {
            if let day = same($0) {
                days.wrappedValue.remove(day)
            } else {
                days.wrappedValue.insert(calendar.dateComponents([.calendar, .era, .year, .month, .day], from: $0))
            }
        }
        (self.lo, self.hi) = (lo, hi)
    }

    var body: some View {
        let cal = Calendar.current
        let base = cal.date(
            byAdding: .month, value: shift, to: cal.dateInterval(of: .month, for: start)!.start)!
        let first = (cal.component(.weekday, from: base) - cal.firstWeekday + 7) % 7
        let days = cal.range(of: .day, in: .month, for: base)!.count
        VStack(spacing: 10) {
            HStack {
                Text(base.formatted(.dateTime.month(.wide).year())).font(.headline)
                Spacer()
                Button {
                    shift -= 1
                } label: {
                    Image(systemName: "chevron.left")
                }.padding(.trailing, 20)
                Button {
                    shift += 1
                } label: {
                    Image(systemName: "chevron.right")
                }
            }.fontWeight(.semibold)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 4) {
                ForEach(0..<7) { i in
                    Text(cal.shortWeekdaySymbols[(i + cal.firstWeekday - 1) % 7].uppercased()).font(
                        .system(size: 13, weight: .semibold)
                    ).foregroundStyle(.tertiary)
                }
                ForEach(0..<(first + days), id: \.self) { i in
                    if i < first {
                        Color.clear.frame(height: 40)
                    } else {
                        let d = cal.date(byAdding: .day, value: i - first, to: base)!
                        let on = isPicked(d)
                        let today = cal.isDateInToday(d)
                        let off = (lo.map { d < cal.startOfDay(for: $0) } ?? false) || (hi.map { d > $0 } ?? false)
                        Tappable({
                            if followsPick { shift = 0 }
                            pick(d)
                        }) {
                            Text("\(i - first + 1)").font(.system(size: 20, weight: on ? .semibold : .regular))
                                .foregroundStyle(
                                    on
                                        ? (today ? Color.white : .accentColor)
                                        : today ? .accentColor : off ? .placeholder : .primary
                                ).frame(width: 40, height: 40).background(
                                    on ? (today ? Color.accentColor : Color.accentColor.opacity(0.15)) : .clear,
                                    in: Circle())
                        }.disabled(off)
                    }
                }
            }
        }
    }
}

extension View {
    public func datePickerStyle(_ s: _DateStyle) -> some View { env { $0.f.datePickerStyle = s.n } }

    public func datePickerStyle(_ s: GraphicalDatePickerStyle) -> some View { env { $0.f.datePickerStyle = 1 } }

    public func datePickerStyle(_ s: CompactDatePickerStyle) -> some View { env { $0.f.datePickerStyle = 0 } }
}
