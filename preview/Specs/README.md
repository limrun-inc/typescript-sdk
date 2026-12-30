# Specs

What SwiftUI does, in our own words, with the evidence. The runtime is written from these files: see [Docs/CleanRoom.md](../Docs/CleanRoom.md).

One file covers one behaviour, in area folders like those of `Runtime/SwiftUI`. Each has:

- **Behaviour**: rules someone could implement without seeing iOS.
- **Evidence**: the cases in `Conformance/`, the recordings in `Examples/` and `Devices/` or the public documentation behind each rule.
- **Open questions**: what has not been measured yet.

A spec never mentions our own code, and never explains how Apple might have built something.

| Spec | Status |
| --- | --- |
| [Layout/Devices.md](Layout/Devices.md) | Measured on iOS 27.2 |
| [Layout/StackSpacing.md](Layout/StackSpacing.md) | Measured on iOS 26.4 |
| [Layout/ZStack.md](Layout/ZStack.md) | Measured on macOS 27.2 |
| [Controls/ButtonShape.md](Controls/ButtonShape.md) | Radii read from pictures |
| [Controls/Groups.md](Controls/Groups.md) | Measured on iOS 27.2 |
| [Controls/Switch.md](Controls/Switch.md) | At rest. Dragging is chosen by eye |
| [Drawing/Canvas.md](Drawing/Canvas.md) | Shapes only |
| [Drawing/Charts.md](Drawing/Charts.md) | Measured on iOS 27.2 |
| [Drawing/ColorGradient.md](Drawing/ColorGradient.md) | Light mode only |
| [Drawing/Corners.md](Drawing/Corners.md) | Measured on iOS 26.4 |
| [Images/Symbols.md](Images/Symbols.md) | Measured on iOS 27.2 |
| [Images/SymbolEffects.md](Images/SymbolEffects.md) | Measured on iOS 27.2 |
| [Interaction/DragAndDrop.md](Interaction/DragAndDrop.md) | Measured on iOS 27.2 |
| [Interaction/Files.md](Interaction/Files.md) | From Apple's documentation |
| [Interaction/Gestures.md](Interaction/Gestures.md) | Measured on iOS 27.2 |
| [Interaction/Keyframes.md](Interaction/Keyframes.md) | Measured on iOS 27.2 |
| [Interaction/MatchedGeometry.md](Interaction/MatchedGeometry.md) | Measured on iOS 27.2 |
| [Interaction/Touches.md](Interaction/Touches.md) | Measured on iOS 27.2 |
| [Lists/Rows.md](Lists/Rows.md) | Partly measured |
| [Materials/LiquidGlass.md](Materials/LiquidGlass.md) | Measured in light mode |
| [Materials/Material.md](Materials/Material.md) | Partly measured |
| [Navigation/BarColors.md](Navigation/BarColors.md) | Measured on iOS 27.2 |
| [Navigation/Search.md](Navigation/Search.md) | Measured on iOS 27.2, one phone |
| [Navigation/SplitView.md](Navigation/SplitView.md) | Measured on iOS 27.2 |
| [Navigation/TabBar.md](Navigation/TabBar.md) | One phone, one tablet |
| [Navigation/Toolbars.md](Navigation/Toolbars.md) | Measured on iOS 27.2 |
| [Platform/CoreData.md](Platform/CoreData.md) | Measured on macOS 27.2 |
| [Platform/CoreGraphics.md](Platform/CoreGraphics.md) | Measured on iOS 26.4 |
| [Platform/CoreImage.md](Platform/CoreImage.md) | Six filters |
| [Platform/CoreText.md](Platform/CoreText.md) | Measured on iOS 26.4 |
| [Platform/ImageIO.md](Platform/ImageIO.md) | Measured on iOS 26.4 |
| [Platform/Maps.md](Platform/Maps.md) | Partly measured |
| [Platform/Foundation.md](Platform/Foundation.md) | Measured on macOS 27.2 |
| [Platform/ScenePhases.md](Platform/ScenePhases.md) | Measured on iOS 27.2 |
| [Platform/SwiftData.md](Platform/SwiftData.md) | Measured on macOS 27.2 |
| [Platform/UIKitControllers.md](Platform/UIKitControllers.md) | Measured on iOS 27.2 |
| [Platform/UIKitNavigation.md](Platform/UIKitNavigation.md) | Measured on iOS 27.2 |
| [Platform/UIKitCollections.md](Platform/UIKitCollections.md) | Measured on iOS 27.2 |
| [Platform/UIKitTables.md](Platform/UIKitTables.md) | Measured on iOS 27.2 |
| [Platform/UIKitText.md](Platform/UIKitText.md) | Measured on iOS 27.2 |
| [Platform/UIKitScrolling.md](Platform/UIKitScrolling.md) | Measured on iOS 27.2 |
| [Platform/UIKitViews.md](Platform/UIKitViews.md) | Partly measured |
| [Presentation/Popover.md](Presentation/Popover.md) | Partly measured |
| [Presentation/Sheet.md](Presentation/Sheet.md) | Partly measured |
| [Scrolling/Targets.md](Scrolling/Targets.md) | Measured on iOS 27.2, one phone |
| [Text/Bold.md](Text/Bold.md) | Measured on iOS 27.2 |
| [Text/ChangingText.md](Text/ChangingText.md) | Measured on iOS 27.2 |
| [Text/Lines.md](Text/Lines.md) | Measured on iOS 27.2 |
| [Text/Localization.md](Text/Localization.md) | Measured in English, French and German |
| [Text/TextSizes.md](Text/TextSizes.md) | Measured |

Everything else in the runtime still needs its spec.
