import Security
import SwiftUI

@main struct KeychainApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    @State private var lines: [String] = []
    var body: some View {
        VStack { ForEach(lines, id: \.self) { Text($0) } }
            .task { lines = await results() }
    }

    private func query(_ account: String?, _ more: [CFString: Any] = [:]) -> CFDictionary {
        var all: [CFString: Any] = [kSecClass: kSecClassInternetPassword, kSecAttrProtocol: kSecAttrProtocolHTTPS]
        all[kSecAttrAccount] = account
        return all.merging(more) { $1 } as CFDictionary
    }
    private func results() async -> [String] {
        var out: [String] = []
        let secret = Data("secret".utf8)
        for account in ["ada", "bob"] {
            out.append("add \(account) \(SecItemAdd(query(account, [kSecValueData: secret, kSecAttrLabel: "L"]), nil))")
        }
        out.append("again \(SecItemAdd(query("ada", [kSecValueData: secret]), nil) == errSecDuplicateItem)")
        SecItemUpdate(query("bob"), [kSecAttrLabel: "M"] as CFDictionary)
        var found: AnyObject?
        SecItemCopyMatching(query(nil, [kSecMatchLimit: kSecMatchLimitAll, kSecReturnAttributes: true]), &found)
        let all = found as? [[String: Any]] ?? []
        out.append("labels \(all.compactMap { $0[kSecAttrLabel as String] as? String })")
        SecItemCopyMatching(query("bob", [kSecReturnData: true]), &found)
        out.append("data \((found as? Data).map { String(decoding: $0, as: UTF8.self) } ?? "none")")
        SecItemDelete(query("ada"))
        out.append("gone \(SecItemCopyMatching(query("ada"), nil) == errSecItemNotFound)")
        do {
            throw URLError(.timedOut)
        } catch URLError.cancelled {
            out.append("wrong")
        } catch URLError.timedOut {
            out.append("timed out")
        } catch {}
        return out
    }
}
