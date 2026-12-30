extension View {
    /// Runs something that the browser shows, each time that `isPresented` turns true. What it returns tells the app, which
    /// may then present again.
    private func browser(
        _ isPresented: Binding<Bool>, _ work: @escaping @MainActor () async -> () -> Void
    ) -> some View {
        onChange(of: isPresented.wrappedValue, initial: true) { _, isOn in
            guard isOn else { return }
            Task { @MainActor in
                let tell = await work()
                isPresented.wrappedValue = false
                tell()
            }
        }
    }

    public func fileImporter(
        isPresented: Binding<Bool>, allowedContentTypes: [UTType], allowsMultipleSelection: Bool,
        onCompletion: @escaping (Result<[URL], any Error>) -> Void, onCancellation: @escaping () -> Void
    ) -> some View {
        browser(isPresented) {
            do {
                let files = try await PickedFile.copies(
                    of: allowedContentTypes, limit: allowsMultipleSelection ? 0 : 1)
                return files.isEmpty ? onCancellation : { onCompletion(.success(files)) }
            } catch { return { onCompletion(.failure(error)) } }
        }
    }
    public func fileImporter(
        isPresented: Binding<Bool>, allowedContentTypes: [UTType], allowsMultipleSelection: Bool,
        onCompletion: @escaping (Result<[URL], any Error>) -> Void
    ) -> some View {
        fileImporter(
            isPresented: isPresented, allowedContentTypes: allowedContentTypes,
            allowsMultipleSelection: allowsMultipleSelection, onCompletion: onCompletion, onCancellation: {})
    }
    public func fileImporter(
        isPresented: Binding<Bool>, allowedContentTypes: [UTType],
        onCompletion: @escaping (Result<URL, any Error>) -> Void
    ) -> some View {
        fileImporter(
            isPresented: isPresented, allowedContentTypes: allowedContentTypes, allowsMultipleSelection: false
        ) { onCompletion($0.map { $0[0] }) }
    }

    private func export(
        _ isPresented: Binding<Bool>, _ files: @escaping @MainActor () async throws -> [URL],
        _ done: @escaping (Result<[URL], any Error>) -> Void
    ) -> some View {
        browser(isPresented) {
            do {
                let files = try await files()
                for file in files { try await PickedFile.save(file) }
                return { if !files.isEmpty { done(.success(files)) } }
            } catch { return { done(.failure(error)) } }
        }
    }
    public func fileExporter<D: FileDocument>(
        isPresented: Binding<Bool>, document: D?, contentType: UTType, defaultFilename: String? = nil,
        onCompletion: @escaping (Result<URL, any Error>) -> Void
    ) -> some View {
        export(isPresented) {
            try document.map { [try file(of: $0, contentType, defaultFilename)] } ?? []
        } _: {
            onCompletion($0.map { $0[0] })
        }
    }
    public func fileExporter<C: Collection>(
        isPresented: Binding<Bool>, documents: C, contentType: UTType,
        onCompletion: @escaping (Result<[URL], any Error>) -> Void
    ) -> some View where C.Element: FileDocument {
        export(isPresented, { try documents.map { try file(of: $0, contentType, nil) } }, onCompletion)
    }
    public func fileExporter<D: ReferenceFileDocument>(
        isPresented: Binding<Bool>, document: D?, contentType: UTType, defaultFilename: String? = nil,
        onCompletion: @escaping (Result<URL, any Error>) -> Void
    ) -> some View {
        export(isPresented) {
            guard let document else { return [] }
            let made = try document.fileWrapper(
                snapshot: try document.snapshot(contentType: contentType),
                configuration: .init(contentType: contentType, existingFile: nil))
            return [try write(made, contentType, defaultFilename)]
        } _: {
            onCompletion($0.map { $0[0] })
        }
    }
    public func fileMover(
        isPresented: Binding<Bool>, file: URL?, onCompletion: @escaping (Result<URL, any Error>) -> Void
    ) -> some View {
        export(isPresented, { file.map { [$0] } ?? [] }, { onCompletion($0.map { $0[0] }) })
    }
    public func fileMover<C: Collection>(
        isPresented: Binding<Bool>, files: C, onCompletion: @escaping (Result<[URL], any Error>) -> Void
    ) -> some View where C.Element == URL { export(isPresented, { Array(files) }, onCompletion) }
}

@MainActor private func file(of document: some FileDocument, _ type: UTType, _ name: String?) throws -> URL {
    try write(document.fileWrapper(configuration: .init(contentType: type, existingFile: nil)), type, name)
}
@MainActor private func write(_ made: FileWrapper, _ type: UTType, _ name: String?) throws -> URL {
    // A download is one file, so a document that is a folder cannot be one.
    guard let data = made.regularFileContents else { throw CocoaError(.fileWriteUnknown) }
    var name = name ?? made.preferredFilename ?? "Untitled"
    // Titles make names, and may have what a name cannot.
    name = name.split { $0 == "/" || $0.isNewline }.joined(separator: "-")
    let endings = type.tags[.filenameExtension] ?? []
    if let ending = endings.first, !endings.contains((name as NSString).pathExtension.lowercased()) {
        name += "." + ending
    }
    return try PickedFile.newFile(name, data)
}
