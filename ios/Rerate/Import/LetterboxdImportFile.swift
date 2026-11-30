import Foundation

/// The CSV you upload at letterboxd.com/import.
/// Format: https://letterboxd.com/about/importing-data/
struct LetterboxdImportFile: Identifiable, Hashable {
    let id: Int
    let fileName: String
    let text: String
    let count: Int

    /// Letterboxd rejects files over 1 MB, so big libraries are split into parts,
    /// each with its own header row. `imdbID` gives Letterboxd an exact match;
    /// Title and Year are only there so its import preview is readable.
    static func build(from titles: [RatedTitle], maxBytes: Int = 950_000) -> [LetterboxdImportFile] {
        let header = "imdbID,Title,Year,Rating\n"
        var parts: [(text: String, count: Int)] = []
        var body = ""
        var bytes = header.utf8.count
        var count = 0

        for title in titles {
            guard let imdbID = title.imdbID else { continue }
            let cells = [imdbID, title.title, title.year.map { String($0) } ?? "", title.rating.starsForCSV]
            let line = cells.map(field).joined(separator: ",") + "\n"
            let size = line.utf8.count

            if count > 0 && bytes + size > maxBytes {
                parts.append((header + body, count))
                body = ""
                bytes = header.utf8.count
                count = 0
            }
            body += line
            bytes += size
            count += 1
        }
        if count > 0 { parts.append((header + body, count)) }

        return parts.enumerated().map { index, part in
            LetterboxdImportFile(
                id: index,
                fileName: parts.count > 1 ? "letterboxd-import-\(index + 1).csv" : "letterboxd-import.csv",
                text: part.text,
                count: part.count
            )
        }
    }

    /// Writes the file to a temporary folder so it can be shared or saved to Files.
    func temporaryURL() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
        try Data(text.utf8).write(to: url, options: .atomic)
        return url
    }

    // Letterboxd's importer documents backslash-escaped quotes inside quoted fields.
    private static func field(_ value: String) -> String {
        let flat = value.components(separatedBy: .newlines).joined(separator: " ")
        guard flat.contains(",") || flat.contains("\"") else { return flat }
        return "\"" + flat.replacingOccurrences(of: "\"", with: "\\\"") + "\""
    }
}
