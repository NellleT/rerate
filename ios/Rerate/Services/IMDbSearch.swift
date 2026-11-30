import Foundation

/// IMDb's public search suggestions — the dropdown under the search box on imdb.com.
/// No login needed, so plain URLSession is enough here.
enum IMDbSearch {
    struct Suggestion: Decodable, Sendable {
        struct Image: Decodable, Sendable {
            let imageUrl: String?
        }

        let id: String?  // "tt0133093"
        let l: String?   // title
        let y: Int?      // year
        let qid: String? // movie, tvSeries, tvEpisode…
        let i: Image?
    }

    private struct Response: Decodable {
        let d: [Suggestion]?
    }

    /// Fallback for when a Letterboxd page can't be read.
    static func find(title: String, year: Int?, session: URLSession = .shared) async throws -> String? {
        let query = ([normalize(title)] + (year.map { [String($0)] } ?? [])).joined(separator: " ")
        let found = try await suggestions(for: query, session: session)
        return pick(found, title: title, year: year)
    }

    /// Poster thumbnails for the toast. Purely cosmetic, so it never throws.
    static func posters(for ids: [String], session: URLSession = .shared) async -> [URL] {
        var urls: [URL] = []
        for id in ids {
            guard let match = try? await suggestions(for: id, session: session).first(where: { $0.id == id }),
                  let raw = match.i?.imageUrl,
                  let url = URL(string: resized(raw))
            else { continue }
            urls.append(url)
        }
        return urls
    }

    /// Only an exact title match counts, with the same year (or ±1, release dates differ
    /// between sites). Episodes and games are never picked.
    static func pick(_ suggestions: [Suggestion], title: String, year: Int?) -> String? {
        let skip: Set<String> = ["tvEpisode", "videoGame", "podcastSeries", "podcastEpisode", "musicVideo"]
        let wanted = normalize(title)
        let matches = suggestions.filter {
            ($0.id ?? "").hasPrefix("tt") && !skip.contains($0.qid ?? "") && normalize($0.l ?? "") == wanted
        }

        func closest(within delta: Int) -> Suggestion? {
            matches.first { candidate in
                guard let year else { return true }
                guard let found = candidate.y else { return false }
                return abs(found - year) <= delta
            }
        }
        return (closest(within: 0) ?? closest(within: 1))?.id
    }

    /// "Amélie & Co.: Part II" → "amelie and co part ii"
    static func normalize(_ text: String) -> String {
        text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
            .replacingOccurrences(of: "&", with: " and ")
            .components(separatedBy: CharacterSet.alphanumerics.inverted)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
    }

    /// Full-size poster URL → small thumbnail of the same image.
    static func resized(_ url: String, width: Int = 120) -> String {
        url.replacingOccurrences(of: #"\._V1_.*\.(jpg|jpeg|png)$"#, with: "._V1_UX\(width)_.$1", options: .regularExpression)
    }

    private static func suggestions(for query: String, session: URLSession) async throws -> [Suggestion] {
        guard let path = query.lowercased().addingPercentEncoding(withAllowedCharacters: .urlPathAllowed),
              let url = URL(string: "https://v3.sg.media-imdb.com/suggestion/x/\(path).json")
        else { return [] }

        let (data, response) = try await session.data(from: url)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else { throw HTTPStatusError(status: status) }
        return try JSONDecoder().decode(Response.self, from: data).d ?? []
    }
}
