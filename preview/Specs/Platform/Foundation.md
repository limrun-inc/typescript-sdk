# Foundation

## UserDefaults

- Every number is an `NSNumber`, so a stored `Int` reads as a `Double` too, and `true` as 1.
- `integer` of a text needs a whole number. `double` reads as far as the text is a number.
- `bool` of a text is true for `1`, `yes` and `true`, in any case, and for nothing else.
- `string` of a number is the number written out. `true` gives `1`.
- Values given to `register` are seen in every suite. A removed value gives the registered one again.
- `didChangeNotification` is posted for every `set`, also of the same value.
- What is not a property list stops the app.
- A view with `@AppStorage` follows what is written with `UserDefaults`.
- The page keeps the values in its `localStorage`, under `app:` and the name. A suite puts its name and `/` before.

## XMLParser

- Text in CDATA goes to `foundCharacters`, unless the delegate has `foundCDATA`.
- The first mistake is told, and nothing after it. `parse()` then gives `false`.

## ISO8601DateFormatter

- Times are rounded to thousandths first. Without `withFractionalSeconds` the rest is cut off.
- A day alone counts in the year with three digits, and with a week from Monday, 1.
- Reading takes numbers with fewer digits, spaces before and any text after. It wants every separator of the options, and a fraction exactly when they have one. Digits after the third do not count.
- The zone can be `Z`, `+03`, `+0300` or `+03:00`. February 30 is March 2 in most years. Hour 25 and second 60 give nil.
- Without a date the day is 2000-01-01.

## Requests

- What `URLError` says is what iOS says, such as "Could not connect to the server." and "cancelled". A page hears no reason for a failed request, so it is always the first of these unless the app canceled.
- `URLSessionWebSocketTask` is the page's web socket. The page keeps what arrives until the app asks for it. It has no pings, so `sendPing` succeeds while the socket is open.
- `HTTPCookieStorage` keeps what the app puts in. The browser keeps the cookies of servers to itself.

## Evidence

- `Tests/Apps/Foundations.swift` printed the lines of `Tests/BrowserTests/FoundationTests.swift` with Apple's Foundation on macOS 27.2.

- `SocketTests` runs the socket, the cookies and one failure.

## Open questions

- `UserDefaults` with key-value observing.
- External entities.
