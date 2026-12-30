extension View {
    /// Marks a modifier that is accepted but not implemented yet.
    ///
    /// The compiler reads these files to warn about every use, and `Scripts/support-table.sh` lists them in
    /// `Docs/Support.md`. To implement one, move it to the folder of its feature and replace this call.
    func ignored() -> Self { self }
}
