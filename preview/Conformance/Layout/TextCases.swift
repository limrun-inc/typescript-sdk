import SwiftUI

/// How text measures, wraps and is cut.
struct TextCases: View {

    var body: some View {
        ScrollView {
            VStack {
                Text("Padded").padding().mark("pad.out").layoutCase("pad")
                Text("Frame").frame(maxWidth: .infinity, alignment: .leading).mark("fr.a").layoutCase("fr")
                Text("Line limit of one that is cut").lineLimit(1).mark("ll.a").layoutCase("ll", 120)
                Text("This paragraph wraps over several lines because the frame is narrow.").mark("para.a").layoutCase(
                    "para", 160)
                Text("Fixed size never wraps at all here").fixedSize().mark("fixed.a").layoutCase("fixed", 120)
                Text("System 17 font wraps over lines").font(.system(size: 17)).mark("sys.a").layoutCase("sys", 140)
                Text("Spaced lines wrap over the lines").lineSpacing(6).mark("lsp.a").layoutCase("lsp", 140)
            }
        }
    }
}
