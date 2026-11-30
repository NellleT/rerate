import Foundation

/// RFC 4180 CSV: quoted fields, "" escapes, commas and newlines inside quotes,
/// CRLF or LF line endings, optional BOM.
enum CSV {
    struct Table {
        let headers: [String]
        let rows: [[String: String]]
    }

    static func parse(_ text: String) -> [[String]] {
        var rows: [[String]] = []
        var row: [String] = []
        var field = String.UnicodeScalarView()
        var quoted = false
        var quoteInsideQuotes = false

        // Unicode scalars, not Characters: in Swift "\r\n" is a single Character.
        for scalar in text.unicodeScalars {
            if quoted {
                if quoteInsideQuotes {
                    quoteInsideQuotes = false
                    if scalar == "\"" { field.append(scalar); continue } // "" → "
                    quoted = false // the quote closed the field; handle this scalar below
                } else if scalar == "\"" {
                    quoteInsideQuotes = true
                    continue
                } else {
                    field.append(scalar)
                    continue
                }
            }

            switch scalar {
            case "\"" where field.isEmpty:
                quoted = true
            case ",":
                row.append(String(field))
                field = String.UnicodeScalarView()
            case "\n":
                row.append(String(field))
                rows.append(row)
                row = []
                field = String.UnicodeScalarView()
            case "\r", "\u{FEFF}":
                break
            default:
                field.append(scalar)
            }
        }

        if !field.isEmpty || !row.isEmpty {
            row.append(String(field))
            rows.append(row)
        }
        return rows.filter { !($0.count == 1 && $0[0].isEmpty) } // blank lines
    }

    /// First row is the header; every other row becomes `[column: value]`.
    static func table(_ text: String) -> Table {
        var all = parse(text)
        guard !all.isEmpty else { return Table(headers: [], rows: []) }

        let headers = all.removeFirst().map { $0.trimmingCharacters(in: .whitespaces) }
        let rows = all.map { cells in
            var record: [String: String] = [:]
            for (index, header) in headers.enumerated() {
                record[header] = index < cells.count ? cells[index].trimmingCharacters(in: .whitespaces) : ""
            }
            return record
        }
        return Table(headers: headers, rows: rows)
    }
}
