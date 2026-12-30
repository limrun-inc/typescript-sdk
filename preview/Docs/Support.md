# Supported SwiftUI

Written by `Scripts/support-table.py`. Do not edit it by hand.

Listed means the name exists and has an implementation. It does not mean every overload exists or that every detail matches iOS. Layout that is checked against iOS is in `Conformance/`.

## Views (101)

- **Animation**: `KeyframeAnimator`, `PhaseAnimator`, `PlaceholderContentView`, `TimelineView`
- **App**: `PreviewModifierContent`
- **Charts**: `Chart`, `ChartPlotContent`
- **Controls**: `Button`, `ColorPicker`, `ContentUnavailableView`, `ControlGroup`, `DatePicker`, `DefaultDateProgressLabel`, `DisclosureGroup`, `Gauge`, `GroupBox`, `Label`, `LabeledContent`, `Link`, `Menu`, `MultiDatePicker`, `Picker`, `ProgressView`, `SecureField`, `ShareLink`, `SignInWithAppleButton`, `Slider`, `Stepper`, `TextEditor`, `TextField`, `TipView`, `Toggle`
- **Drawing**: `AngularGradient`, `Canvas`, `Color`, `EllipticalGradient`, `GlassEffectContainer`, `LinearGradient`, `MeshGradient`, `RadialGradient`
- **Images**: `AsyncImage`, `Image`
- **Layout**: `Divider`, `GeometryReader`, `Grid`, `GridRow`, `HStack`, `LazyHGrid`, `LazyHStack`, `LazyVGrid`, `LazyVStack`, `Spacer`, `VStack`, `ViewThatFits`, `ZStack`
- **Lists**: `EditButton`, `Form`, `List`, `OutlineGroup`, `Section`
- **Maps**: `Map`, `MapReader`
- **Navigation**: `NavigationLink`, `NavigationSplitView`, `NavigationStack`, `NavigationView`, `Tab`, `TabSection`, `TabView`
- **Photos**: `PhotosPicker`
- **Platform**: `VideoPlayer`
- **Presentation**: `ProductView`, `StoreView`, `SubscriptionStoreView`
- **Scrolling**: `ScrollView`, `ScrollViewReader`
- **Shapes**: `AnyShape`, `Capsule`, `Circle`, `ContainerRelativeShape`, `Ellipse`, `Path`, `Rectangle`, `RoundedRectangle`, `TrimmedShape`, `UnevenRoundedRectangle`
- **Text**: `Text`
- **Unsupported**: `MapCompass`, `MapPitchToggle`, `MapScaleView`, `MapUserLocationButton`
- **View**: `AnyView`, `EmptyView`, `ForEach`, `Group`, `ModifiedContent`, `Optional`, `Subview`, `SubviewsCollection`, `SubviewsCollectionSlice`, `TupleView`

## Modifiers that work (250)

- **Accessibility**: `accessibility`, `accessibilityAction`, `accessibilityAddTraits`, `accessibilityElement`, `accessibilityHidden`, `accessibilityHint`, `accessibilityIdentifier`, `accessibilityLabel`, `accessibilityValue`, `help`
- **Animation**: `animation`, `contentTransition`, `keyframeAnimator`, `phaseAnimator`, `transaction`, `transition`
- **Charts**: `chartBackground`, `chartForegroundStyleScale`, `chartLegend`, `chartOverlay`, `chartPlotStyle`, `chartXAxis`, `chartXAxisLabel`, `chartXScale`, `chartXSelection`, `chartYAxis`, `chartYAxisLabel`, `chartYScale`, `chartYSelection`
- **Controls**: `autocapitalization`, `autocorrectionDisabled`, `buttonBorderShape`, `buttonStyle`, `contextMenu`, `controlSize`, `datePickerStyle`, `disableAutocorrection`, `focused`, `gaugeStyle`, `keyboardType`, `labelStyle`, `labeledContentStyle`, `labelsHidden`, `onSubmit`, `pickerStyle`, `progressViewStyle`, `signInWithAppleButtonStyle`, `submitLabel`, `textContentType`, `textFieldStyle`, `textInputAutocapitalization`, `toggleStyle`
- **Drawing**: `accentColor`, `background`, `blendMode`, `blur`, `border`, `brightness`, `clipShape`, `clipped`, `colorEffect`, `colorInvert`, `colorMultiply`, `compositingGroup`, `containerBackground`, `contrast`, `cornerRadius`, `distortionEffect`, `flipsForRightToLeftLayoutDirection`, `foregroundColor`, `foregroundStyle`, `glassEffect`, `grayscale`, `hidden`, `hueRotation`, `layerEffect`, `mask`, `opacity`, `overlay`, `redacted`, `rotation3DEffect`, `rotationEffect`, `saturation`, `scaleEffect`, `shadow`, `tint`, `unredacted`, `visualEffect`
- **Environment**: `anchorPreference`, `colorScheme`, `environment`, `environmentObject`, `onPreferenceChange`, `preference`, `preferredColorScheme`, `statusBar`, `statusBarHidden`, `transformEnvironment`, `transformPreference`
- **Files**: `fileExporter`, `fileImporter`, `fileMover`
- **Gestures**: `gesture`, `highPriorityGesture`, `onLongPressGesture`, `onTapGesture`, `simultaneousGesture`
- **Images**: `imageScale`, `symbolEffect`, `symbolEffectsRemoved`, `symbolRenderingMode`, `symbolVariant`
- **Interaction**: `allowsHitTesting`, `contentShape`, `disabled`, `onHover`
- **Layout**: `alignmentGuide`, `aspectRatio`, `backgroundPreferenceValue`, `containerRelativeFrame`, `coordinateSpace`, `edgesIgnoringSafeArea`, `fixedSize`, `frame`, `gridCellColumns`, `gridColumnAlignment`, `ignoresSafeArea`, `layoutPriority`, `layoutValue`, `matchedGeometryEffect`, `offset`, `overlayPreferenceValue`, `padding`, `position`, `safeAreaBar`, `safeAreaInset`, `safeAreaPadding`, `scaledToFill`, `scaledToFit`, `zIndex`
- **Lists**: `badge`, `deleteDisabled`, `listRowBackground`, `listRowInsets`, `listRowSeparator`, `listRowSeparatorTint`, `listRowSpacing`, `listSectionSpacing`, `listStyle`, `moveDisabled`, `swipeActions`
- **Maps**: `onMapCameraChange`
- **Navigation**: `navigationBarBackButtonHidden`, `navigationBarHidden`, `navigationBarItems`, `navigationBarTitle`, `navigationBarTitleDisplayMode`, `navigationDestination`, `navigationSubtitle`, `navigationTitle`, `navigationViewStyle`, `searchCompletion`, `searchScopes`, `searchSuggestions`, `searchable`, `tabItem`, `tabViewStyle`, `toolbar`, `toolbarBackground`, `toolbarBackgroundVisibility`, `toolbarColorScheme`, `toolbarTitleDisplayMode`, `toolbarVisibility`
- **Photos**: `photosPicker`
- **Platform**: `modelContainer`, `modelContext`
- **Presentation**: `actionSheet`, `alert`, `confirmationDialog`, `draggable`, `dropDestination`, `fullScreenCover`, `inspector`, `interactiveDismissDisabled`, `onDrag`, `onDrop`, `onInAppPurchaseCompletion`, `onInAppPurchaseStart`, `popover`, `presentationBackground`, `presentationCornerRadius`, `presentationDetents`, `presentationDragIndicator`, `productDescription`, `productViewStyle`, `sheet`, `storeButton`, `translationPresentation`
- **Scrolling**: `contentMargins`, `defaultScrollAnchor`, `onScrollGeometryChange`, `onScrollPhaseChange`, `onScrollVisibilityChange`, `refreshable`, `scrollBounceBehavior`, `scrollClipDisabled`, `scrollContentBackground`, `scrollDisabled`, `scrollDismissesKeyboard`, `scrollIndicators`, `scrollIndicatorsFlash`, `scrollPosition`, `scrollTarget`, `scrollTargetBehavior`, `scrollTargetLayout`, `scrollTransition`
- **State**: `focusedSceneValue`, `focusedValue`
- **Text**: `bold`, `dynamicTypeSize`, `font`, `fontDesign`, `fontWeight`, `fontWidth`, `italic`, `kerning`, `lineHeight`, `lineLimit`, `lineSpacing`, `minimumScaleFactor`, `monospaced`, `monospacedDigit`, `multilineTextAlignment`, `strikethrough`, `textCase`, `textSelection`, `tracking`, `truncationMode`, `underline`
- **View**: `containerValue`, `id`, `modifier`, `onAppear`, `onChange`, `onDisappear`, `onGeometryChange`, `onOpenURL`, `onReceive`, `tag`, `task`

These also have overloads that are ignored: `accessibilityAction`, `chartXScale`, `chartYScale`.

## Modifiers that are ignored, with a warning (43)

- **Accessibility**: `accessibilityAdjustableAction`, `accessibilityFocused`, `accessibilityInputLabels`, `accessibilityShowsLargeContentViewer`, `accessibilitySortPriority`
- **Animation**: `matchedTransitionSource`, `navigationTransition`
- **Charts**: `chartAngleSelection`, `chartScrollPosition`, `chartScrollableAxes`, `chartXVisibleDomain`, `chartYVisibleDomain`
- **Controls**: `buttonRepeatBehavior`, `focusable`, `menuIndicator`, `menuOrder`, `menuStyle`, `submitScope`, `textEditorStyle`
- **Drawing**: `backgroundStyle`, `glassEffectID`
- **Interaction**: `hoverEffect`, `keyboardShortcut`, `persistentSystemOverlays`
- **Layout**: `gridCellAnchor`, `gridCellUnsizedAxes`
- **Lists**: `formStyle`, `headerProminence`, `listSectionSeparator`
- **Maps**: `mapControlVisibility`, `mapControls`, `mapStyle`
- **Navigation**: `indexViewStyle`, `navigationSplitViewStyle`, `tabBarMinimizeBehavior`, `tabViewBottomAccessory`, `toolbarRole`
- **Presentation**: `popoverTip`, `presentationBackgroundInteraction`, `presentationCompactAdaptation`, `presentationContentInteraction`
- **Scrolling**: `scrollEdgeEffectStyle`
- **Text**: `allowsTightening`

## Modifiers with nothing to show in a preview (11)

`defersSystemGestures`, `drawingGroup`, `equatable`, `geometryGroup`, `onContinueUserActivity`, `previewDevice`, `previewDisplayName`, `previewLayout`, `privacySensitive`, `sensoryFeedback`, `userActivity`
