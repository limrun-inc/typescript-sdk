# Between the app and the page

The app is WebAssembly and cannot touch the page. `Web/loader` does that for it. The loader is the same for every app and knows nothing about SwiftUI.

Changing anything here means changing both sides in one pull request.

## The app calls the page

Declared in `Runtime/CHost/chost.h`, in the import module `host`.

| Function | Purpose |
| --- | --- |
| `draw(steps, length)` | Carry out drawing steps: see below |
| `text_width(face, text)` | How wide a piece of text is |
| `describe(changes, length)` | Change the invisible page: see below |
| `frame(ends)` | Call `ui_frame` before the next frame is drawn. `ends` is 0 if all that moves will move forever |
| `now()` | Milliseconds since the page opened |
| `wake(ms)` | Call `ui_tick` after a delay |
| `slept()` | Whether Swift's executor tried to sleep since the last call. A page cannot block, so sleeping schedules a wake-up |
| `call(name, argument)` | A service with no answer: `warn`, `open`, `save`, `share`, `copy`, `previews`, `appearance`, `statusBar`, `focus`, `blur`, `pick`, `inspected`, `keep` |
| `ask(name, argument)`, `take(out)` | A service with an answer: `load`, `languages`, `region`, `plural`, `assets`, `symbols`, `symbolSize`, `reduceMotion`, `pixels` of a picture, `systemFonts`, `ownFont`, `inkBox`, `kept`, and `symbol`, where a C variable is in memory |
| `fetch(id, request, body)` | What takes time: a network request, the size of an image (`IMAGE`), the photo picker (`PHOTOS`), a picked photo or file (`PHOTO`), saving a file (`SAVE`) and web sockets (`SOCKET`, `SOCKET-SEND`, `SOCKET-RECEIVE`, `SOCKET-CLOSE`). The answer arrives through `ui_fetched` |

It also uses WASI functions for output, clocks, random numbers and the time zone, in `Web/loader/wasi.js`, and for files, in `files.js`: see [Packages.md](Packages.md).

## The page calls the app

| Function | Purpose |
| --- | --- |
| `ui_config` | Screen size, safe areas at the top, the bottom and both sides, appearance, the chosen preview and the text size |
| `ui_pointer` | A finger or the mouse: 0 down, 1 moved, 2 up, 3 cancelled, 4 the second button, 5 gone from the screen |
| `ui_pinch` | Two fingers: 0 down, 1 moved, 2 up, 3 cancelled |
| `ui_wheel` | The scroll wheel |
| `ui_event` | Something happened to an element of the invisible page |
| `ui_web` | Something that the page in a web view said, see `webviews.js` |
| `ui_page_at` | Whether the page in a web view is the frontmost thing at a point, so that the browser gives it the mouse |
| `ui_frame`, `ui_tick` | Render if needed, and run waiting tasks |
| `ui_redraw` | Draw again, because an image arrived |
| `ui_restart` | The browser lost the graphics device and the page has a new one. The app sends everything again |
| `ui_inspect` | Tells what moves, what a finger would reach and which views an element comes from. `call("inspected")` has the answer |
| `ui_keep` | The page is about to load another build. `call("keep")` has what the app wants to find again through `ask("kept")` |
| `ui_open` | Someone opens the app with a link. Says whether a view on the screen has `onOpenURL` |
| `ui_fetched` | The answer to `fetch` |
| `ui_alloc`, `ui_free` | Memory for passing text and data in |

## Drawing steps

A sequence of steps. Each is one byte and then its arguments. Numbers are 32 bits, little-endian. Text and data are a length in bytes and then the bytes. `CommandList.Step` and `steps` in `gpu.js` hold the same numbers. The page does not know what it draws: shaders, textures and data all come from the app.

| | Step | Arguments |
| --- | --- | --- |
| 1 | texture | id, width, height |
| 2 | dropTexture | id |
| 3 | pipeline | id, whether it replaces what is there instead of covering it, shader code |
| 4 | data | what the shaders of this frame read |
| 5 | beginPass | texture to draw into, whether to clear it, width, height |
| 6 | draw | pipeline, first and second texture, first rectangle, number of rectangles |
| 7 | endPass | none |
| 8 | copy | from texture, to texture, width, height |
| 9 | text | x, y, width, height in the atlas; scale, left, top; font, text |
| 10 | symbol | x, y, width, height in the atlas; scale across and down, left, top, how much thicker the lines are in units of the symbol; name |
| 11 | image | texture, width, height, address. It arrives later, and the page then calls `ui_redraw` |
| 12 | present | texture to show on the screen |
| 13 | target | texture that is only drawn to: id, width, height, samples, whether it is for depth |
| 14 | shaders | id, code |
| 15 | meshPipeline | id, shaders, primitive, samples, whether there is a depth texture, comparison, whether it writes depth, culling, winding, index format for strips, whether it blends, 4 blend factors; for the vertex and then the fragment shader: name, number of buffers, their slots |
| 16 | buffer | id, size |
| 17 | write | buffer, offset, data |
| 18 | dropBuffer | id |
| 19 | beginScene | color, resolved and depth texture, 0 for none; whether to clear the color, 4 color parts; whether to clear the depth, depth. Ends with endPass |
| 20 | drawMesh | pipeline, first vertex, vertices, instances; index buffer, format, offset; number of buffers, and for each: 0 vertex or 1 fragment, slot, buffer, offset |

| 21 | file | id, data of an image file |
| 22 | address | id, address of an image |
| 23 | frame | id, file, which picture of it |
| 24 | pixels | id, width, height, data |
| 25 | sketch | id, width, height, whether it is drawn again for other sizes; width and height in its own units; number of pictures in it and their ids; its steps |
| 26 | dropPicture | id |

Steps 21 to 26 are in `pictures.js`. They tell about pictures that the app read or drew itself, and step 11 shows them by the address `picture:<id>`. The browser decodes files in its own time. Until then the app gets no pixels of a file, and a warning says so. Files that arrive through `fetch` are decoded before the app gets them.

Texture 2 is the atlas. Steps 13 to 20 draw what the app draws itself with Metal: see [Metal.md](Metal.md). They are in `meshes.js`, which also has the lists that their numbers point into.

## The invisible page

Text, with records separated by U+001E and their fields by U+001F. The first field says what to do:

| | Meaning | Other fields |
| --- | --- | --- |
| `-` | remove an element | id |
| `+` | add or change one | id, then the fields in `names` in `elements.js`, in that order |
| `=` | the order of all elements | their ids |

`flags` is a set of letters: `s` selected, `d` disabled, `h` a heading, `i` part of another element, `m` more than one line, `p` password, `c` starts with capitals, `k` corrects spelling.

The page sends back `activate`, `input`, `focus`, `blur` and `enter` through `ui_event`.
