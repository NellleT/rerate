import Foundation

protocol IMDbIDResolver: Sendable {
    /// The IMDb ID of a title, or nil if it can't be found. Never throws: a miss is just a miss.
    func imdbID(for title: RatedTitle) async -> String?
}

/// Letterboxd URI (https://boxd.it/…) → IMDb ID.
///
/// Every Letterboxd film page has an "IMDb" button linking to the title, so we read
/// the page until that link shows up. If the page can't be read, we fall back to
/// IMDb's own search, which only counts an exact title + year match.
actor LetterboxdResolver: IMDbIDResolver {
    /// Letterboxd sits behind Cloudflare, which is friendlier to browser-looking clients.
    static let userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

    private static let cacheKey = "imdbIDByLetterboxdURI"

    private let session: URLSession
    /// A Letterboxd URI always points to the same film, so found IDs are kept between runs.
    private var cache: [String: String]
    private var unsaved = 0

    init(session: URLSession = .shared) {
        self.session = session
        cache = UserDefaults.standard.dictionary(forKey: Self.cacheKey) as? [String: String] ?? [:]
    }

    func imdbID(for title: RatedTitle) async -> String? {
        if let id = title.imdbID { return id }

        if let uri = title.letterboxdURI {
            if let cached = cache[uri.absoluteString] { return cached }
            if let id = try? await withRetry({ try await self.readIMDbID(from: uri) }) {
                remember(id, for: uri)
                return id
            }
        }
        return try? await withRetry {
            try await IMDbSearch.find(title: title.title, year: title.year, session: self.session)
        }
    }

    func save() {
        guard unsaved > 0 else { return }
        unsaved = 0
        UserDefaults.standard.set(cache, forKey: Self.cacheKey)
    }

    // MARK: - Reading pages

    private func remember(_ id: String, for uri: URL) {
        cache[uri.absoluteString] = id
        unsaved += 1
        if unsaved >= 25 { save() }
    }

    private func readIMDbID(from url: URL) async throws -> String? {
        let page = try await scan(url)
        if let id = page.imdbID { return id }
        // Diary and review links open letterboxd.com/<user>/film/<slug>/ — try the film page itself.
        guard let film = page.finalURL.flatMap(Self.filmPage(forEntry:)) else { return nil }
        return try await scan(film).imdbID
    }

    /// Streams the page and stops as soon as the IMDb link appears:
    /// film pages are heavy and the link is in the first fifth of the HTML.
    private func scan(_ url: URL) async throws -> (imdbID: String?, finalURL: URL?) {
        var request = URLRequest(url: url)
        request.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")

        let (stream, response) = try await session.bytes(for: request) // follows boxd.it redirects
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else { throw HTTPStatusError(status: status) }

        var buffer: [UInt8] = []
        var scanned = 0
        for try await byte in stream {
            buffer.append(byte)
            if buffer.count - scanned >= 16_384 {
                if let id = Self.imdbID(inHTML: buffer, from: scanned) {
                    stream.task.cancel()
                    return (id, response.url)
                }
                scanned = buffer.count
            }
        }
        return (Self.imdbID(inHTML: buffer, from: scanned), response.url)
    }

    // MARK: - Pure helpers (unit-tested)

    /// Looks for the link in the bytes after `start` (with a small overlap, so a link
    /// cut in half by a chunk boundary is still found next time).
    static func imdbID(inHTML bytes: [UInt8], from start: Int) -> String? {
        imdbID(inHTML: String(decoding: bytes[max(0, start - 64)...], as: UTF8.self))
    }

    /// `href="http://www.imdb.com/title/tt1160419/maindetails"` → "tt1160419"
    static func imdbID(inHTML html: String) -> String? {
        guard let range = html.range(of: #"imdb\.com/title/tt[0-9]{7,10}/"#, options: .regularExpression) else {
            return nil
        }
        return String(html[range].dropFirst("imdb.com/title/".count).dropLast())
    }

    /// letterboxd.com/<user>/film/<slug>/… → letterboxd.com/film/<slug>/
    static func filmPage(forEntry url: URL) -> URL? {
        let parts = url.pathComponents.filter { $0 != "/" }
        guard parts.count >= 3, parts[0] != "film", parts[1] == "film" else { return nil }
        return URL(string: "https://letterboxd.com/film/\(parts[2])/")
    }
}
