import Foundation
import WebKit

protocol IMDbClient: Sendable {
    /// Your current ratings for a batch of titles (up to 25): [IMDb ID: 1…10]. Unrated titles are absent.
    func myRatings(for ids: [String]) async throws -> [String: Int]
    func rate(_ imdbID: String, value: Int) async throws
}

enum IMDbError: LocalizedError, Equatable {
    case signedOut
    case busy(status: Int)
    case network
    case rejected(String)

    var isTransient: Bool {
        switch self {
        case .busy, .network: return true
        case .signedOut, .rejected: return false
        }
    }

    var errorDescription: String? {
        switch self {
        case .signedOut: return tr("Нужно войти в IMDb.", "You need to sign in to IMDb.")
        case .busy(let status): return tr("IMDb временно ограничил запросы (HTTP \(status)).", "IMDb is limiting requests for now (HTTP \(status)).")
        case .network: return tr("IMDb не отвечает. Проверьте интернет.", "IMDb isn’t responding. Check your internet connection.")
        case .rejected(let message): return message
        }
    }
}

struct GraphQLResult {
    let data: [String: Any]
    let errors: [[String: Any]]
}

/// IMDb has no import and no public API for writing. So the app does what the site does:
/// it keeps an invisible web view with imdb.com open and, from inside that page, sends the
/// same GraphQL request as the "Rate" button. The request carries the cookies of the account
/// you signed in with on the login screen — the app never sees your password.
@MainActor
final class IMDbSession: NSObject, IMDbClient, WKNavigationDelegate {
    static let home = URL(string: "https://www.imdb.com/")!

    /// Not shown to the user. It sits in the view hierarchy at 1×1 so iOS keeps the page alive.
    let webView: WKWebView

    private var pageReady = false
    private var waiters: [CheckedContinuation<Void, Error>] = []

    override init() {
        webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: IMDbSession.configuration())
        super.init()
        webView.navigationDelegate = self
    }

    /// The default data store means cookies are shared with the login sheet and survive relaunches.
    static func configuration() -> WKWebViewConfiguration {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.applicationNameForUserAgent = "Version/17.0 Mobile/15E148 Safari/604.1"
        return configuration
    }

    /// Throws `IMDbError.signedOut` if nobody is signed in to IMDb inside the app.
    func checkSignedIn() async throws {
        _ = try await myRatings(for: ["tt0111161"])
    }

    func myRatings(for ids: [String]) async throws -> [String: Int] {
        let result = try await graphQL(Self.myRatingsQuery, variables: ["ids": ids], operation: "MyRatings")
        var ratings: [String: Int] = [:]
        for case let title as [String: Any] in result.data["titles"] as? [Any] ?? [] {
            if let id = title["id"] as? String,
               let value = (title["userRating"] as? [String: Any])?["value"] as? Int {
                ratings[id] = value
            }
        }
        return ratings
    }

    func rate(_ imdbID: String, value: Int) async throws {
        let result = try await graphQL(
            Self.rateMutation,
            variables: ["rating": value, "titleId": imdbID],
            operation: "UpdateTitleRating"
        )
        let saved = ((result.data["rateTitle"] as? [String: Any])?["rating"] as? [String: Any])?["value"] as? Int
        guard saved == value else {
            throw IMDbError.rejected(result.errors.first?["message"] as? String ?? tr("IMDb не принял оценку.", "IMDb didn’t accept the rating."))
        }
    }

    // MARK: - GraphQL over the page

    // Taken from imdb.com's own JavaScript bundle.
    private static let rateMutation = """
    mutation UpdateTitleRating($rating: Int!, $titleId: ID!) {
      rateTitle(input: { rating: $rating, titleId: $titleId }) { rating { value } }
    }
    """

    private static let myRatingsQuery = """
    query MyRatings($ids: [ID!]!) {
      titles(ids: $ids) { id userRating { value } }
    }
    """

    /// The body of an async JS function that runs inside imdb.com. `body` is passed in as an argument.
    /// Headers mirror what the site's own GraphQL client sends.
    private static let fetchScript = """
    const sessionId = document.cookie.split(';').map(c => c.trim().split('=')).find(([name]) => name === 'session-id')?.[1];
    const headers = { 'content-type': 'application/json', 'x-imdb-client-name': 'imdb-web-next' };
    if (sessionId) headers['x-amzn-sessionid'] = sessionId;
    try {
      const response = await fetch('https://api.graphql.imdb.com/', { method: 'POST', credentials: 'include', headers, body });
      return { status: response.status, body: await response.text() };
    } catch (error) {
      return { status: 0, body: String(error) };
    }
    """

    private func graphQL(_ query: String, variables: [String: Any], operation: String) async throws -> GraphQLResult {
        let body = try JSONSerialization.data(withJSONObject: [
            "query": query,
            "variables": variables,
            "operationName": operation,
        ])
        let response = try await send(String(decoding: body, as: UTF8.self))
        return try Self.interpret(status: response.status, body: response.body)
    }

    /// Retries once on a fresh page if the web view was reloaded or its process died meanwhile.
    private func send(_ body: String) async throws -> (status: Int, body: String) {
        for attempt in 1...2 {
            try await openIMDb()
            do {
                return try await evaluate(body)
            } catch {
                pageReady = false
                if attempt == 2 { throw IMDbError.network }
            }
        }
        throw IMDbError.network
    }

    private func evaluate(_ body: String) async throws -> (status: Int, body: String) {
        try await withCheckedThrowingContinuation { continuation in
            // .defaultClient: our own JS world — same page, cookies and origin, but the site's
            // scripts can't see or interfere with ours.
            webView.callAsyncJavaScript(Self.fetchScript, arguments: ["body": body], in: nil, in: .defaultClient) { result in
                switch result {
                case .success(let value):
                    let object = value as? [String: Any]
                    let status = (object?["status"] as? NSNumber)?.intValue ?? 0
                    continuation.resume(returning: (status, object?["body"] as? String ?? ""))
                case .failure(let error):
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    /// Maps a raw response to data or a typed error.
    nonisolated static func interpret(status: Int, body: String) throws -> GraphQLResult {
        guard status != 0 else { throw IMDbError.network }

        let json = (try? JSONSerialization.jsonObject(with: Data(body.utf8))) as? [String: Any]
        let errors = json?["errors"] as? [[String: Any]] ?? []

        if status == 401 || errors.contains(where: isAuthError) { throw IMDbError.signedOut }
        if status == 429 || status >= 500 || (status == 403 && json == nil) { throw IMDbError.busy(status: status) }
        guard let data = json?["data"] as? [String: Any] else {
            throw IMDbError.rejected(errors.first?["message"] as? String ?? tr("Неожиданный ответ IMDb (HTTP \(status)).", "Unexpected response from IMDb (HTTP \(status))."))
        }
        return GraphQLResult(data: data, errors: errors)
    }

    /// Signed out, IMDb answers e.g. "Authentication required for mutation." (code FORBIDDEN).
    nonisolated private static func isAuthError(_ error: [String: Any]) -> Bool {
        let message = (error["message"] as? String ?? "").lowercased()
        let code = (error["extensions"] as? [String: Any])?["code"] as? String ?? ""
        return message.contains("authenticat") || message.contains("not logged in") || message.contains("unauthori")
            || code == "UNAUTHENTICATED" || code == "UNAUTHORIZED"
    }

    // MARK: - Page loading

    /// Loads imdb.com once (or again after a crash) and waits until it can run requests.
    private func openIMDb() async throws {
        if pageReady { return }
        let startsLoad = waiters.isEmpty

        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            waiters.append(continuation)
            guard startsLoad else { return }

            webView.load(URLRequest(url: Self.home))
            // Ads can keep the page "loading" for ages. Once it's on imdb.com, that's good enough.
            Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 20_000_000_000)
                guard let self, !self.waiters.isEmpty else { return }
                self.finishLoading(self.isOnIMDb ? nil : IMDbError.network)
            }
        }
    }

    private var isOnIMDb: Bool {
        webView.url?.host?.hasSuffix("imdb.com") == true
    }

    private func finishLoading(_ error: Error?) {
        pageReady = error == nil
        let pending = waiters
        waiters = []
        for waiter in pending {
            if let error { waiter.resume(throwing: error) } else { waiter.resume() }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if !waiters.isEmpty { finishLoading(isOnIMDb ? nil : IMDbError.network) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if !waiters.isEmpty { finishLoading(isOnIMDb ? nil : IMDbError.network) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // -999 means "replaced by another navigation" (a redirect); wait for that one instead.
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        if !waiters.isEmpty { finishLoading(IMDbError.network) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pageReady = false
    }
}
