# Pages in web views

- `(pointer: coarse)` and `(hover: none)` hold, `(pointer: fine)`, `(hover: hover)` and `(hover)` do not, in style sheets and in `matchMedia`.
- Scroll bars take no room.

The browser around the preview may have a mouse and wide scroll bars, so the loader rewrites these conditions in the page's own style sheets, also in ones that scripts add later as `<style>`.

## Evidence

iOS 27.2: `Tests/Apps/Branding` has a page that reports all of these.

## Open questions

- Style sheets from other sites and pages opened by address keep the browser's answers: the loader cannot read them.
- iOS shows a thin bar while a page scrolls. Here there is none.
