# Sheets and alerts

Measured on iOS 26.4, on a screen of 402 × 874 pt. Fractions, heights, tablets and phones on their side: iOS 27.2.

## Behaviour

A sheet at the medium detent is laid out as wide as the screen and half as high, plus the bottom safe area. It is then scaled down so that 8 pt stay free at both sides and the bottom. All its corners are round, and the app shines through it. Backgrounds of lists inside it are clear and their rows are a light gray. The navigation bar in it starts 17.5 pt below its top. Its upper corners are rounder than the lower ones, which follow the screen.

A fraction is a part of the height between the safe areas, plus the bottom safe area. A height is that height plus the bottom safe area.

On a tablet a sheet is a card of 580 × 660 pt in the middle of the screen. Smaller detents keep the lower edge where it is: medium is half the card plus 39.5 pt, a fraction is that part of the card, and a height is that height. The navigation bar starts 10 pt below the top of the card. Inside the card the width class is compact. The card enters from below the screen.

On a phone on its side every sheet covers the whole screen, whatever its detents.

A sheet at the large detent reaches up to the safe area of the screen. The navigation bar in it starts 16 pt below its top. Without a navigation bar, the content of a sheet starts right at the top.

An alert is 320 pt wide and centered in the safe area. Its text has 30 pt on the sides, its buttons 16 pt. The title starts 22 pt below the top, the message about 7 pt below the title, and the buttons about 20 pt below the message. Buttons are 48 pt high with 8 pt between them. The message is in the secondary color. Buttons use the tint if the app sets one.

Alerts and sheets take the color out of the tint of what is behind them. Full screen covers do not.

An alert appears within about 0.3 s. Everything presented closes about as fast, although sheets open more slowly.

The confirmation button of a sheet's toolbar looks like any other toolbar button.

## Evidence

- Large: `Examples/Shop/Recordings/buy/cart.ios.*`, and `sheet` and `popover` in `Devices/Recordings/iPhone-portrait`.
- Tablets, phones on their side, fractions and heights: `sheet`, `medium`, `quarter` and `short` in `Devices/Recordings`.
- Sheet: `Examples/Tasks/Recordings/swipe/editing.ios.*`
- Alert: `Examples/Gallery/Recordings/alert/asking.ios.*` and `Examples/Signup/Recordings/sign-up/welcome.ios.*`
- Timing: `open.ios.mp4` and `close.ios.mp4` in `Examples/Gallery/Recordings/alert`, `Examples/Tasks/Recordings/swipe/saving.ios.mp4` and `Examples/Player/Recordings/now-playing/close.ios.mp4`.

## Open questions

- When a sheet's text field has the focus, iOS slides in the keyboard and lifts the sheet. We have no keyboard: `Examples/Gallery/Recordings/new-trip/open.ios.mp4`.
- Sheets in dark mode.
