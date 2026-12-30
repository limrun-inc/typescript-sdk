public enum EKEntityType: Int, Sendable { case event, reminder }
public enum EKAuthorizationStatus: Int, Sendable {
    case notDetermined, restricted, denied, fullAccess, writeOnly
    public static var authorized: Self { .fullAccess }
}
public enum EKSpan: Int, Sendable { case thisEvent, futureEvents }
public struct EKError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable { case eventStoreNotAuthorized = 29 }
    public let code: Code
}
public final class EKCalendar: NSObject, @unchecked Sendable { public var title = "" }
public class EKCalendarItem: NSObject, @unchecked Sendable {
    public var title: String! = "", location: String?, notes: String?, url: URL?, calendar: EKCalendar!
    public let calendarItemIdentifier = UUID().uuidString
}
public final class EKEvent: EKCalendarItem, @unchecked Sendable {
    public var startDate: Date! = Date(), endDate: Date! = Date(), isAllDay = false
    public var eventIdentifier: String! { calendarItemIdentifier }
    public init(eventStore: EKEventStore) {}
}
public final class EKReminder: EKCalendarItem, @unchecked Sendable {
    public var dueDateComponents: DateComponents?, isCompleted = false, priority = 0
    public init(eventStore: EKEventStore) {}
}
/// Behaves as if the person had not let the app see their calendar, because a page has none.
public final class EKEventStore: NSObject, @unchecked Sendable {
    public static func authorizationStatus(for type: EKEntityType) -> EKAuthorizationStatus { .denied }
    public func requestFullAccessToEvents() async throws -> Bool { false }
    public func requestWriteOnlyAccessToEvents() async throws -> Bool { false }
    public func requestFullAccessToReminders() async throws -> Bool { false }
    public func requestAccess(to type: EKEntityType) async throws -> Bool { false }
    public func requestFullAccessToEvents(completion: @escaping (Bool, (any Error)?) -> Void) {
        _later(0) { completion(false, nil) }
    }
    public func requestAccess(to type: EKEntityType, completion: @escaping (Bool, (any Error)?) -> Void) {
        _later(0) { completion(false, nil) }
    }
    public var defaultCalendarForNewEvents: EKCalendar? { nil }
    public func defaultCalendarForNewReminders() -> EKCalendar? { nil }
    public func calendars(for type: EKEntityType) -> [EKCalendar] { [] }
    public func predicateForEvents(withStart start: Date, end: Date, calendars: [EKCalendar]?) -> NSPredicate {
        NSPredicate(value: true)
    }
    public func events(matching predicate: NSPredicate) -> [EKEvent] { [] }
    public func save(_ event: EKEvent, span: EKSpan, commit: Bool = true) throws {
        throw EKError(code: .eventStoreNotAuthorized)
    }
    public func save(_ reminder: EKReminder, commit: Bool) throws { throw EKError(code: .eventStoreNotAuthorized) }
    public func remove(_ event: EKEvent, span: EKSpan, commit: Bool = true) throws {
        throw EKError(code: .eventStoreNotAuthorized)
    }
}
