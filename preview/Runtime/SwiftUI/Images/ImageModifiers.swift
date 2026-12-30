extension View {
    public func imageScale(_ s: Image.Scale) -> some View { env { $0.f.imageScale = s } }

    public func symbolRenderingMode(_ m: SymbolRenderingMode?) -> some View { env { $0.f.symbolMode = m } }

    public func symbolVariant(_ v: SymbolVariants) -> some View { env { $0.f.symbolVariant = v } }
}
