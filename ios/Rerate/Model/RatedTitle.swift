import Foundation

/// One rated film or series, no matter which site it came from.
struct RatedTitle: Identifiable, Hashable, Sendable {
    enum Kind: String, Sendable {
        case film
        case series
        case other // episodes, games, podcasts — Letterboxd has none of these
    }

    /// Letterboxd URI or IMDb ID: unique within one export file.
    var id: String
    var title: String
    var year: Int?
    var rating: Rating
    var imdbID: String?
    var letterboxdURI: URL?
    var kind: Kind
    /// "YYYY-MM-DD" or "". Used to keep the newest entry when a film is logged twice.
    var date: String
}

/// A rating on IMDb's 1–10 scale. Letterboxd stars are exactly half of it:
/// ★★★½ (3.5) ⇄ 7, ½ (0.5) ⇄ 1, ★★★★★ (5) ⇄ 10.
struct Rating: Hashable, Comparable, Sendable {
    let outOfTen: Int

    init?(outOfTen value: Int) {
        guard (1...10).contains(value) else { return nil }
        outOfTen = value
    }

    init?(stars: Double) {
        guard let value = Int(exactly: stars * 2) else { return nil } // 3.3 stars → nil
        self.init(outOfTen: value)
    }

    var stars: Double { Double(outOfTen) / 2 }

    /// "★★★½"
    var starsText: String {
        String(repeating: "★", count: outOfTen / 2) + (outOfTen % 2 == 1 ? "½" : "")
    }

    /// "3.5" or "4" — the format Letterboxd's importer expects.
    var starsForCSV: String {
        outOfTen % 2 == 0 ? "\(outOfTen / 2)" : "\(outOfTen / 2).5"
    }

    static func < (a: Rating, b: Rating) -> Bool { a.outOfTen < b.outOfTen }
}
