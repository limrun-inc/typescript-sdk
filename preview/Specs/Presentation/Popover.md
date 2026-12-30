# Popovers and confirmation dialogs

Measured on iOS 27.2.

## Behaviour

On a tablet, a popover is a bubble with an arrow of 13 pt that touches the view it belongs to. It stands above that view, or below where there is no room. It is as wide as its content and at least 68 pt high. Nothing behind it gets darker. On a phone, a popover is a sheet.

On a tablet and on a phone on its side, a confirmation dialog is the same kind of bubble. It has no button to cancel, because a tap outside does that. On a tablet it is 288 pt wide with its buttons below each other. On a phone two buttons stand next to each other.

## Evidence

`Devices/Recordings`: `popover` and `dialog`.

## Open questions

- Sources near an edge, arrows on the sides, and dialogs with a title or a message.
