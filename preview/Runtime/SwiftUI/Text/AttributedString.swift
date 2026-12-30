extension AttributeScopes {
    public struct SwiftUIAttributes: AttributeScope {
        public let font: F, foregroundColor: C, backgroundColor: B, underlineStyle: U, strikethroughStyle: S, kern: K,
            tracking: T, baselineOffset: O, accessibilitySpeechAnnouncementPriority: P, inlinePresentationIntent: I
        public let foundation: FoundationAttributes
        public enum F: AttributedStringKey {
            public typealias Value = Font
            public static let name = "SwiftUI.Font"
        }
        public enum C: AttributedStringKey {
            public typealias Value = Color
            public static let name = "SwiftUI.ForegroundColor"
        }
        public enum B: AttributedStringKey {
            public typealias Value = Color
            public static let name = "SwiftUI.BackgroundColor"
        }
        public enum U: AttributedStringKey {
            public typealias Value = Text.LineStyle
            public static let name = "SwiftUI.UnderlineStyle"
        }
        public enum S: AttributedStringKey {
            public typealias Value = Text.LineStyle
            public static let name = "SwiftUI.StrikethroughStyle"
        }
        public enum K: AttributedStringKey {
            public typealias Value = CGFloat
            public static let name = "SwiftUI.Kern"
        }
        public enum T: AttributedStringKey {
            public typealias Value = CGFloat
            public static let name = "SwiftUI.Tracking"
        }
        public enum O: AttributedStringKey {
            public typealias Value = CGFloat
            public static let name = "SwiftUI.BaselineOffset"
        }
        public enum I: AttributedStringKey {
            public typealias Value = InlinePresentationIntent
            public static let name = "NSInlinePresentationIntent"
        }
        public enum P: AttributedStringKey {
            public typealias Value = AttributedString.AccessibilitySpeechAnnouncementPriority
            public static let name = "SwiftUI.AccessibilitySpeechAnnouncementPriority"
        }
    }
    public var swiftUI: SwiftUIAttributes.Type { SwiftUIAttributes.self }
}

extension AttributeDynamicLookup {
    public subscript<T: AttributedStringKey>(dynamicMember kp: KeyPath<AttributeScopes.SwiftUIAttributes, T>) -> T {
        self[T.self]
    }
}

extension AttributedString {
    public enum AccessibilitySpeechAnnouncementPriority: Hashable, Sendable { case low, `default`, high }
}
