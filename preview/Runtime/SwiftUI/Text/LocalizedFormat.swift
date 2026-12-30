extension FormatStyle {
    /// The style with the formats of the person's region. Foundation on WebAssembly would use fixed ones.
    var localized: Self { locale(.current) }
}
