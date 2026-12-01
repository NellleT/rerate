import Foundation

enum ExportSource: Sendable {
    case letterboxd, imdb
}

struct ExportFile: Sendable {
    let source: ExportSource
    let titles: [RatedTitle]
}

/// An error whose message is written for the user and can be shown as is.
struct ReadError: LocalizedError, Equatable {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

/// Turns a Letterboxd export (ZIP or ratings.csv) or an IMDb ratings CSV
/// into one common list of `RatedTitle`.
enum ExportReader {
    static func read(_ url: URL) throws -> ExportFile {
        // Files picked with .fileImporter live outside the sandbox.
        let granted = url.startAccessingSecurityScopedResource()
        defer { if granted { url.stopAccessingSecurityScopedResource() } }

        guard let data = try? Data(contentsOf: url) else { throw ReadError(tr("Не удалось открыть файл.", "Couldn’t open the file.")) }
        return try read(data)
    }

    static func read(_ data: Data) throws -> ExportFile {
        let isZip = data.starts(with: [0x50, 0x4B]) // "PK"
        return try isZip ? readZip(data) : parse(decodeText(data))
    }

    /// Current exports are UTF-8; very old IMDb exports were Windows-1252.
    static func decodeText(_ data: Data) -> String {
        String(data: data, encoding: .utf8)
            ?? String(data: data, encoding: .windowsCP1252)
            ?? String(decoding: data, as: UTF8.self)
    }

    static func parse(_ text: String) throws -> ExportFile {
        let table = CSV.table(text)
        let has = Set(table.headers)

        if has.contains("Const") && has.contains("Your Rating") {
            return ExportFile(source: .imdb, titles: imdbTitles(table.rows))
        }
        if has.contains("Const") {
            throw ReadError(tr("В этом списке IMDb нет ваших оценок. Нужен экспорт со страницы Your ratings.", "This IMDb list has none of your ratings. Export from the Your ratings page instead."))
        }
        if has.contains("Letterboxd URI") && has.contains("Rating") {
            return ExportFile(source: .letterboxd, titles: letterboxdTitles(table.rows, isDiary: has.contains("Watched Date")))
        }
        if has.contains("Letterboxd URI") {
            throw ReadError(tr("В этом файле нет оценок. Нужен ratings.csv или весь ZIP-архив экспорта.", "This file has no ratings. Use ratings.csv or the whole export ZIP."))
        }
        throw ReadError(tr("Не похоже на экспорт Letterboxd или IMDb.", "This doesn’t look like a Letterboxd or IMDb export."))
    }

    /// Handles both "TV Mini Series" (current exports) and "tvMiniSeries" (old ones).
    static func kind(ofIMDbType type: String) -> RatedTitle.Kind {
        switch type.lowercased().filter(\.isLetter) {
        case "tvseries", "tvminiseries":
            return .series
        case "tvepisode", "videogame", "musicvideo", "podcastseries", "podcastepisode":
            return .other
        default:
            return .film
        }
    }

    // MARK: - Private

    private static func readZip(_ data: Data) throws -> ExportFile {
        guard let archive = try? ZipArchive(data: data) else {
            throw ReadError(tr("Не удалось открыть архив. Попробуйте выбрать ratings.csv из него.", "Couldn’t open the archive. Try choosing ratings.csv from it instead."))
        }
        // The archive also has deleted/ and orphaned/ folders with their own ratings.csv.
        let ratings = archive.entries
            .filter { $0.name == "ratings.csv" || $0.name.hasSuffix("/ratings.csv") }
            .filter { !$0.name.contains("deleted/") && !$0.name.contains("orphaned/") }
            .min { $0.name.count < $1.name.count }

        guard let ratings else { throw ReadError(tr("В архиве нет ratings.csv — это точно экспорт Letterboxd?", "There’s no ratings.csv in this archive. Is it really a Letterboxd export?")) }
        guard let contents = try? archive.contents(of: ratings) else { throw ReadError(tr("Архив повреждён.", "The archive is damaged.")) }
        return try parse(decodeText(contents))
    }

    private static func letterboxdTitles(_ rows: [[String: String]], isDiary: Bool) -> [RatedTitle] {
        let titles = rows.compactMap { row -> RatedTitle? in
            guard let name = row["Name"], !name.isEmpty,
                  let stars = Double(row["Rating"] ?? ""),
                  let rating = Rating(stars: stars)
            else { return nil }

            let uri = row["Letterboxd URI"] ?? ""
            let year = Int(row["Year"] ?? "")
            return RatedTitle(
                id: uri.isEmpty ? "\(name)|\(year ?? 0)" : uri,
                title: name,
                year: year,
                rating: rating,
                imdbID: nil,
                letterboxdURI: URL(string: uri),
                kind: .film,
                date: firstNonEmpty(row["Watched Date"], row["Date"])
            )
        }
        // A diary has one row per viewing: keep the latest rating of each film.
        return keepingLatest(titles) { isDiary ? "\($0.title)|\($0.year ?? 0)" : $0.id }
    }

    private static func imdbTitles(_ rows: [[String: String]]) -> [RatedTitle] {
        let titles = rows.compactMap { row -> RatedTitle? in
            guard let imdbID = row["Const"], imdbID.hasPrefix("tt"), Int(imdbID.dropFirst(2)) != nil,
                  let value = Int(row["Your Rating"] ?? ""),
                  let rating = Rating(outOfTen: value)
            else { return nil }

            return RatedTitle(
                id: imdbID,
                title: firstNonEmpty(row["Title"], row["Original Title"], imdbID),
                year: Int(row["Year"] ?? ""),
                rating: rating,
                imdbID: imdbID,
                letterboxdURI: nil,
                kind: kind(ofIMDbType: row["Title Type"] ?? ""),
                date: row["Date Rated"] ?? ""
            )
        }
        return keepingLatest(titles) { $0.id }
    }

    /// Dedupes by key, keeping the entry with the newest date at the position of the first one.
    private static func keepingLatest(_ titles: [RatedTitle], by key: (RatedTitle) -> String) -> [RatedTitle] {
        var order: [String] = []
        var byKey: [String: RatedTitle] = [:]
        for title in titles {
            let k = key(title)
            if let seen = byKey[k] {
                if title.date >= seen.date { byKey[k] = title }
            } else {
                order.append(k)
                byKey[k] = title
            }
        }
        return order.compactMap { byKey[$0] }
    }

    private static func firstNonEmpty(_ values: String?...) -> String {
        values.compactMap { $0 }.first { !$0.isEmpty } ?? ""
    }
}
