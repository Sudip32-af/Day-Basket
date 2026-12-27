import Foundation

enum OriginPolicy {
    static let home = URL(string: "https://day-basket.netlify.app/")!
    static func secureHTTPS(_ url: URL?) -> Bool {
        guard let url = url, let c = URLComponents(url: url, resolvingAgainstBaseURL: false),
              c.scheme?.lowercased() == "https", let host = c.host, !host.isEmpty,
              c.user == nil, c.password == nil, c.port == nil || c.port == 443 else { return false }
        return true
    }
    static func trusted(_ url: URL?) -> Bool {
        guard secureHTTPS(url), let host = url?.host else { return false }
        return host.lowercased() == "day-basket.netlify.app"
    }
}
