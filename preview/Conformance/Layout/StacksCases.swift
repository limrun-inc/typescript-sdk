import SwiftUI

/// How stacks share space, place spacers and align.
struct StacksCases: View {

    var body: some View {
        ScrollView {
            VStack {
                VStack {
                    Text("One").mark("vtext.a")
                    Text("Two").mark("vtext.b")
                }.layoutCase("vtext")
                VStack {
                    Text("One").font(.title).mark("vtitle.a")
                    Text("Two").font(.caption).mark("vtitle.b")
                }.layoutCase("vtitle")
                VStack {
                    Image(systemName: "globe").imageScale(.large).mark("hello.img")
                    Text("Hello, world!").mark("hello.t")
                }.padding().layoutCase("hello")
                VStack {
                    Color.red.frame(height: 10).mark("vbox.a")
                    Color.red.frame(height: 10).mark("vbox.b")
                    Text("T").mark("vbox.c")
                }.layoutCase("vbox")
                HStack {
                    Text("Leading").mark("spacer.a")
                    Spacer()
                    Text("End").mark("spacer.b")
                }.layoutCase("spacer")
                HStack {
                    VStack(alignment: .leading) {
                        Text("A longer line of text here").mark("wrap.a")
                        Text("short").mark("wrap.b")
                    }
                    Spacer()
                    Text("End").mark("wrap.c")
                }.layoutCase("wrap", 230)
                HStack {
                    Text("Two flexible texts share").mark("share.a")
                    Text("the width they are given").mark("share.b")
                }.layoutCase("share", 220)
                HStack {
                    Color.red.mark("mix.a")
                    Text("Mid").mark("mix.b")
                    Color.blue.mark("mix.c")
                }.frame(height: 30).layoutCase("mix")
                HStack {
                    Color.red.mark("sp3.a")
                    Spacer()
                    Text("Mid").mark("sp3.b")
                }.frame(height: 30).layoutCase("sp3")
                HStack(alignment: .firstTextBaseline) {
                    Text("Big").font(.largeTitle).mark("base.a")
                    Text("small").font(.footnote).mark("base.b")
                }.layoutCase("base")
                HStack(alignment: .lastTextBaseline, spacing: 4) {
                    Text("Two\nlines").mark("lbase.a")
                    Text("x").font(.title2).mark("lbase.b")
                }.layoutCase("lbase")
                ZStack(alignment: .bottomTrailing) {
                    Color.red.frame(width: 80, height: 50).mark("z.a")
                    Text("Badge").font(.caption2).mark("z.b")
                }.layoutCase("z")
                LazyVStack {
                    Text("T")
                    Text("T").mark("lz.b")
                }.layoutCase("lz")
                HStack {
                    Text("Fill").frame(maxWidth: .infinity).mark("fs.a")
                    Spacer()
                    Text("T")
                }.layoutCase("fs")
            }
        }
    }
}
