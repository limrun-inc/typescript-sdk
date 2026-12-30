import Combine
import SwiftUI

@main struct SchedulersApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

/// A scheduler of the app's own, which counts what goes through it.
final class CountingScheduler<S: Scheduler>: Scheduler {
    let inner: S
    private(set) var count = 0
    init(_ inner: S) { self.inner = inner }
    var now: S.SchedulerTimeType { inner.now }
    var minimumTolerance: S.SchedulerTimeType.Stride { inner.minimumTolerance }
    func schedule(options: S.SchedulerOptions?, _ action: @escaping () -> Void) {
        count += 1
        inner.schedule(options: options, action)
    }
    func schedule(
        after date: S.SchedulerTimeType, tolerance: S.SchedulerTimeType.Stride, options: S.SchedulerOptions?,
        _ action: @escaping () -> Void
    ) {
        count += 1
        inner.schedule(after: date, tolerance: tolerance, options: options, action)
    }
    func schedule(
        after date: S.SchedulerTimeType, interval: S.SchedulerTimeType.Stride, tolerance: S.SchedulerTimeType.Stride,
        options: S.SchedulerOptions?, _ action: @escaping () -> Void
    ) -> any Cancellable {
        inner.schedule(after: date, interval: interval, tolerance: tolerance, options: options, action)
    }
}

/// Asks for two values, and for one more when it gets the first.
final class Picky: Subscriber {
    let done: ([Int]) -> Void
    private var all: [Int] = []
    init(_ done: @escaping ([Int]) -> Void) { self.done = done }
    func receive(subscription: any Subscription) { subscription.request(.max(2)) }
    func receive(_ input: Int) -> Subscribers.Demand {
        all.append(input)
        if all.count == 3 { done(all) }
        return all.count == 1 ? .max(1) : .none
    }
    func receive(completion: Subscribers.Completion<Never>) { all.append(-1) }
}

/// A publisher of the app's own, which counts down.
struct Countdown: Publisher {
    typealias Output = Int
    typealias Failure = Never
    let from: Int
    final class Inner<S: Subscriber<Int, Never>>: Subscription {
        var left: Int, target: S?
        init(_ left: Int, _ target: S) { (self.left, self.target) = (left, target) }
        func request(_ demand: Subscribers.Demand) {
            var demand = demand
            while demand > 0, left > 0, let target {
                demand -= 1
                demand += target.receive(left)
                left -= 1
            }
            if left == 0 { target?.receive(completion: .finished) }
        }
        func cancel() { target = nil }
    }
    func receive<S: Subscriber>(subscriber: S) where S.Input == Int, S.Failure == Never {
        subscriber.receive(subscription: Inner(from, subscriber))
    }
}

/// Answers in place of the network.
final class Sample: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { request.url?.host() == "sample.test" }
    override func startLoading() {
        let response = HTTPURLResponse(url: request.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data("from a sample".utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}

@MainActor final class Model: ObservableObject {
    @Published var lines: [String] = []
    private var bag = Set<AnyCancellable>()
    private let clock: Publishers.Autoconnect<Timer.TimerPublisher> =
        Timer.publish(every: 0.05, on: .main, in: .common).autoconnect()
    private var ticks: (any Cancellable)?
    private let scheduler = CountingScheduler(DispatchQueue.main)

    func start() {
        let numbers = PassthroughSubject<Int, Never>()
        numbers.debounce(for: .milliseconds(200), scheduler: scheduler)
            .sink { [unowned self] in lines.append("debounce \($0)") }.store(in: &bag)
        numbers.throttle(for: 0.1, scheduler: RunLoop.main, latest: true).collect(2)
            .sink { [unowned self] in lines.append("throttle \($0)") }.store(in: &bag)
        numbers.throttle(for: 0.1, scheduler: DispatchQueue.main, latest: false).collect(2)
            .sink { [unowned self] in lines.append("throttle first \($0)") }.store(in: &bag)
        for n in 1...5 { numbers.send(n) }
        // The last value arrives, and then the end.
        Just("value").debounce(for: 1, scheduler: OperationQueue.main)
            .sink { [unowned self] _ in
                lines.append("end")
            } receiveValue: { [unowned self] in
                lines.append($0)
            }
            .store(in: &bag)
        Just("now").receive(on: ImmediateScheduler.shared).sink { [unowned self] in lines.append($0) }.store(in: &bag)
        (1...9).publisher.subscribe(Picky { [unowned self] in lines.append("picky \($0)") })
        Countdown(from: 5).filter { $0 % 2 == 1 }.collect()
            .sink { [unowned self] in lines.append("countdown \($0)") }.store(in: &bag)
        clock.map { _ in 1 }.scan(0, +).prefix(2).collect()
            .sink { [unowned self] in lines.append("clock \($0)") }.store(in: &bag)
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [Sample.self]
        let session = URLSession(configuration: configuration)
        Task {
            let (data, response) = try await session.data(from: URL(string: "https://sample.test/a")!)
            lines.append("\((response as! HTTPURLResponse).statusCode) \(String(decoding: data, as: UTF8.self))")
        }
        var count = 0
        let queue = DispatchQueue.main
        ticks = queue.schedule(after: queue.now.advanced(by: .milliseconds(50)), interval: .milliseconds(50)) {
            [unowned self] in
            count += 1
            if count == 3 {
                ticks?.cancel()
                lines.append("ticked \(count), scheduled \(scheduler.count)")
            }
        }
    }
}

struct ContentView: View {
    @StateObject private var model = Model()
    var body: some View {
        VStack {
            ForEach(model.lines, id: \.self) { Text($0) }
        }
        .onAppear { model.start() }
    }
}
