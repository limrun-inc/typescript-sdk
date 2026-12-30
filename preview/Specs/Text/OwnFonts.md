# Fonts of the app

Measured on iOS 27.2.

## Behaviour

- A font is found by its PostScript name, its full name or the name of its family. Small and capital letters are the same. The name of the file finds nothing.
- Without a weight, the font that was named shows. The name of a family gives its regular font, or the closest to it.
- With a weight, the closest font of the same family shows, whichever of them was named: `Geist-Medium` with `regular` is `Geist-Regular`. How close they are is counted on the scale of `kCTFontWeightTrait`, where 100 to 900 are -0.8, -0.6, -0.4, 0, 0.23, 0.3, 0.4, 0.56 and 0.62. Of two that are as close, the heavier one shows.
- `bold()` asks for 700. So does `withSymbolicTraits(.traitBold)`, and without traits a light font stays as it is.
- Nothing is made up: without a heavier or slanted font in the family, `bold()` and `italic()` change nothing.
- Lines are as high as the ascent and descent of the font.

## Evidence

- Nine weights, `bold()` and `italic()` of Geist (regular, medium, semibold), Geist Mono (regular, semibold), Besley (extra bold), and the weights of Avenir Next, Avenir, Helvetica Neue, Georgia and Kohinoor Devanagari, each compared pixel by pixel with every font of the family. The program and the fonts are not in this repository.
- `Tests/Apps/Branding` has three fonts made for it, whose letters differ only in width, and gives the same widths on iOS.

## Open questions

- Fonts of iOS that an app names still get their weight from the browser.
- Variable fonts were not measured. The preview uses their named instances like fonts of their own, but only their weight: widths, slants and optical sizes look alike.
- `Font.custom` with a name that no font has gives Helvetica on iOS, and the system's font in the preview.
