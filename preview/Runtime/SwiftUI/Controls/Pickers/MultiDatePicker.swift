public struct MultiDatePicker<Label: View>: View {
    let label: Label, days: Binding<Set<DateComponents>>, lo: Date?, hi: Date?

    public init(selection: Binding<Set<DateComponents>>, @ViewBuilder label: () -> Label) {
        (self.label, days, lo, hi) = (label(), selection, nil, nil)
    }
    /// The last day of the range is not part of it.
    public init(selection: Binding<Set<DateComponents>>, in range: Range<Date>, @ViewBuilder label: () -> Label) {
        (self.label, days, lo, hi) = (label(), selection, range.lowerBound, range.upperBound - 1)
    }
    public init(
        selection: Binding<Set<DateComponents>>, in range: PartialRangeFrom<Date>, @ViewBuilder label: () -> Label
    ) { (self.label, days, lo, hi) = (label(), selection, range.lowerBound, nil) }

    public var body: some View { MonthGrid(days: days, lo: lo, hi: hi) }
}
extension MultiDatePicker where Label == Text {
    public init(_ key: LocalizedStringKey, selection: Binding<Set<DateComponents>>) {
        self.init(selection: selection) { Text(key) }
    }
    public init(_ key: LocalizedStringKey, selection: Binding<Set<DateComponents>>, in range: Range<Date>) {
        self.init(selection: selection, in: range) { Text(key) }
    }
    public init(_ key: LocalizedStringKey, selection: Binding<Set<DateComponents>>, in range: PartialRangeFrom<Date>) {
        self.init(selection: selection, in: range) { Text(key) }
    }
}
