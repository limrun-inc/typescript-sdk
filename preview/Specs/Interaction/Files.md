# Opening and saving files

## Behaviour

- **`fileImporter`** and `UIDocumentPickerViewController(forOpeningContentTypes:)` open the browser's file picker. It offers files of the allowed types and the types below them: `.plainText` includes Markdown and source code. The app gets copies in its temporary folder, each in a folder of its own, so two files may share a name.
- Closing the picker calls `onCancellation` or `documentPickerWasCancelled`, and `onCompletion` is not called.
- **`fileExporter`**, `fileMover` and `UIDocumentPickerViewController(forExporting:)` save the file with the browser's other downloads, without asking where. The name is `defaultFilename`, then the wrapper's own, then "Untitled", and gets the ending of its type if it has none of that type. A slash or a line break in it becomes a dash.
- `isPresented` is false again before the app hears what happened, so it can present once more from there.

## Evidence

Apple's documentation of these functions. The browser's picker and downloads stand in for the Files app, so nothing about looks was measured. `OpeningTests` opens and saves files.

## Open questions

- Documents that are folders cannot be saved.
- `DocumentGroup`.
