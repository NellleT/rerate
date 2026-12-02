import Foundation
import Testing
@testable import Rerate

struct RatingTests {
    @Test func starsTimesTwoIsIMDb() {
        for value in 1...10 {
            let rating = Rating(outOfTen: value)!
            #expect(Rating(stars: rating.stars) == rating)
        }
        #expect(Rating(stars: 3.5)?.outOfTen == 7)
        #expect(Rating(stars: 0.5)?.outOfTen == 1)
        #expect(Rating(stars: 3.3) == nil)
        #expect(Rating(stars: 0) == nil)
        #expect(Rating(outOfTen: 11) == nil)
    }

    @Test func formatting() {
        #expect(Rating(outOfTen: 7)!.starsText == "★★★½")
        #expect(Rating(outOfTen: 1)!.starsText == "½")
        #expect(Rating(outOfTen: 7)!.starsForCSV == "3.5")
        #expect(Rating(outOfTen: 8)!.starsForCSV == "4")
    }
}

struct CSVTests {
    @Test func quotesCommasAndNewlines() {
        let text = "\u{FEFF}a,b,c\r\n1,\"Paris, Texas\",\"The \"\"Burbs\"\"\"\r\n2,\"two\nlines\",\r\n"
        #expect(CSV.parse(text) == [
            ["a", "b", "c"],
            ["1", "Paris, Texas", "The \"Burbs\""],
            ["2", "two\nlines", ""],
        ])
    }

    @Test func headersSurviveEmptyFiles() {
        let table = CSV.table("Name,Rating\n")
        #expect(table.headers == ["Name", "Rating"])
        #expect(table.rows.isEmpty)
    }
}

struct ExportReaderTests {
    static let letterboxd = """
    Date,Name,Year,Letterboxd URI,Rating
    2023-01-04,Dune,2021,https://boxd.it/hPPc,4
    2023-02-11,"Paris, Texas",1984,https://boxd.it/1VGE,4.5
    2023-05-20,Cats,2019,https://boxd.it/ivNm,0.5
    """

    static let imdb = """
    Const,Your Rating,Date Rated,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors
    tt0111161,10,2024-05-01,The Shawshank Redemption,The Shawshank Redemption,https://www.imdb.com/title/tt0111161,Movie,9.3,142,1994,Drama,3000000,1994-09-23,Frank Darabont
    tt0903747,9,2024-05-02,Breaking Bad,Breaking Bad,https://www.imdb.com/title/tt0903747,TV Series,9.5,49,2008,"Crime, Drama",2200000,2008-01-20,
    tt2301451,10,2024-05-04,Ozymandias,Ozymandias,https://www.imdb.com/title/tt2301451,TV Episode,10,47,2013,Drama,250000,2013-09-15,Rian Johnson
    tt0000000,,2024-05-07,No rating,No rating,https://www.imdb.com/title/tt0000000,Movie,,,2000,,,,
    """

    @Test func letterboxdRatings() throws {
        let file = try ExportReader.parse(Self.letterboxd)
        #expect(file.source == .letterboxd)
        #expect(file.titles.map(\.title) == ["Dune", "Paris, Texas", "Cats"])
        #expect(file.titles.map(\.rating.outOfTen) == [8, 9, 1])
        #expect(file.titles[0].letterboxdURI?.absoluteString == "https://boxd.it/hPPc")
    }

    @Test func diaryKeepsLatestRating() throws {
        let diary = """
        Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
        2022-01-02,Heat,1995,https://boxd.it/a1,3.5,,,2022-01-01
        2024-03-02,Heat,1995,https://boxd.it/a2,4.5,Yes,,2024-03-01
        2023-03-02,Heat,1995,https://boxd.it/a3,4,Yes,,2023-03-01
        """
        let file = try ExportReader.parse(diary)
        #expect(file.titles.count == 1)
        #expect(file.titles.first?.rating.stars == 4.5)
    }

    @Test func imdbRatingsAndKinds() throws {
        let file = try ExportReader.parse(Self.imdb)
        #expect(file.source == .imdb)
        #expect(file.titles.map(\.imdbID) == ["tt0111161", "tt0903747", "tt2301451"])
        #expect(file.titles.map(\.kind) == [.film, .series, .other])
        #expect(file.titles.map(\.rating.stars) == [5, 4.5, 5])
    }

    @Test func oldIMDbTypeNames() {
        #expect(ExportReader.kind(ofIMDbType: "tvMiniSeries") == .series)
        #expect(ExportReader.kind(ofIMDbType: "TV Mini Series") == .series)
        #expect(ExportReader.kind(ofIMDbType: "tvEpisode") == .other)
        #expect(ExportReader.kind(ofIMDbType: "TV Movie") == .film)
    }

    @Test func wrongFilesExplainThemselves() {
        #expect(throws: ReadError.self) { try ExportReader.parse("Date,Name,Year,Letterboxd URI\n2023-01-04,Dune,2021,https://boxd.it/x\n") }
        #expect(throws: ReadError.self) { try ExportReader.parse("Const,Title\ntt1,X\n") }
        #expect(throws: ReadError.self) { try ExportReader.parse("foo,bar\n1,2\n") }
    }

    @Test func windows1252IsDecoded() throws {
        let bytes: [UInt8] = Array("Const,Your Rating,Title,Title Type,Year\ntt0211915,8,Am".utf8) + [0xE9] + Array("lie,movie,2001\n".utf8)
        let file = try ExportReader.read(Data(bytes))
        #expect(file.titles.first?.title == "Amélie")
    }
}

struct ZipTests {
    /// A deflated archive holding ratings.csv = "Name,Rating\nAmélie,3.5\n" and lists/x.csv = "x",
    /// written the way streaming zippers do it (sizes in a trailing data descriptor).
    /// Generated with tests/helpers/make-zip.js from the Chrome extension's test suite.
    static let archive = Data(base64Encoded: """
    UEsDBBQACAgIAAAAAAAAAAAAAAAAAAAAAAALAAAAcmF0aW5ncy5jc3bzS8xN1QlKLMnMS+dyzD28MiczVcdYz5QLAFBLBwhnzov9GgAAABgAAABQSwMEFAAICAgAAAAAAAAAAAAAAAAAAAAAAAsAAABsaXN0cy94LmNzdqsAAFBLBwiDFtyMAwAAAAEAAABQSwECFAAUAAgICAAAAAAAZ86L/RoAAAAYAAAACwAAAAAAAAAAAAAAAAAAAAAAcmF0aW5ncy5jc3ZQSwECFAAUAAgICAAAAAAAgxbcjAMAAAABAAAACwAAAAAAAAAAAAAAAABTAAAAbGlzdHMveC5jc3ZQSwUGAAAAAAIAAgByAAAAjwAAAAAA
    """, options: .ignoreUnknownCharacters)!

    @Test func readsDeflatedEntries() throws {
        let zip = try ZipArchive(data: Self.archive)
        #expect(zip.entries.map(\.name) == ["ratings.csv", "lists/x.csv"])
        let text = String(decoding: try zip.contents(of: zip.entries[0]), as: UTF8.self)
        #expect(text == "Name,Rating\nAmélie,3.5\n")
    }

    @Test func rejectsNonZip() {
        #expect(throws: (any Error).self) { try ZipArchive(data: Data("not a zip at all, just text".utf8)) }
    }
}

struct LetterboxdImportFileTests {
    private func title(_ id: String, _ name: String, _ year: Int?, _ ten: Int) -> RatedTitle {
        RatedTitle(id: id, title: name, year: year, rating: Rating(outOfTen: ten)!, imdbID: id,
                   letterboxdURI: nil, kind: .film, date: "")
    }

    @Test func documentedColumnsAndEscaping() {
        let files = LetterboxdImportFile.build(from: [
            title("tt0118799", "Life Is Beautiful", 1997, 7),
            title("tt0087884", "Paris, Texas", 1984, 8),
            title("tt0098150", "The \"Burbs\"", 1989, 1),
            title("tt0000001", "No year", nil, 10),
        ])
        #expect(files.count == 1)
        #expect(files[0].text == """
        imdbID,Title,Year,Rating
        tt0118799,Life Is Beautiful,1997,3.5
        tt0087884,"Paris, Texas",1984,4
        tt0098150,"The \\"Burbs\\"",1989,0.5
        tt0000001,No year,,5

        """)
    }

    /// A real import matched Breaking Bad to El Camino by title: TV shows carry the ID alone.
    @Test func tvShowsGoByIMDbIDOnly() {
        var show = title("tt0903747", "Breaking Bad", 2008, 10)
        show.kind = .series
        let files = LetterboxdImportFile.build(from: [show, title("tt0816692", "Interstellar", 2014, 10)])
        #expect(files[0].text == "imdbID,Title,Year,Rating\ntt0903747,,,5\ntt0816692,Interstellar,2014,5\n")
    }

    @Test func splitsUnderTheSizeLimit() {
        let titles = (0..<100).map { title("tt\(1_000_000 + $0)", "Film \($0)", 2000, 6) }
        let files = LetterboxdImportFile.build(from: titles, maxBytes: 400)
        #expect(files.count > 1)
        #expect(files.map(\.count).reduce(0, +) == 100)
        for file in files {
            #expect(file.text.utf8.count <= 400)
            #expect(file.text.hasPrefix("imdbID,Title,Year,Rating\n"))
        }
        #expect(files.last?.fileName == "letterboxd-import-\(files.count).csv")
    }
}
