import Foundation
import Testing
@testable import Rerate

// MARK: - Fakes

private let ids = ["A": "tt0000001", "B": "tt0000002", "C": "tt0000003", "D": "tt0000004", "E": "tt0000005"]

private func film(_ name: String, stars: Double, uri: String? = nil) -> RatedTitle {
    RatedTitle(id: uri ?? "https://boxd.it/\(name)", title: name, year: 2000, rating: Rating(stars: stars)!,
               imdbID: nil, letterboxdURI: URL(string: uri ?? "https://boxd.it/\(name)"), kind: .film, date: "")
}

private struct FakeResolver: IMDbIDResolver {
    func imdbID(for title: RatedTitle) async -> String? { ids[title.title] }
}

private actor FakeIMDb: IMDbClient {
    var existing: [String: Int]
    var failFor: Set<String>
    var busyTimes: Int
    var signedOutAfter: Int?
    private(set) var rated: [String: Int] = [:]
    private var calls = 0

    init(existing: [String: Int] = [:], failFor: Set<String> = [], busyTimes: Int = 0, signedOutAfter: Int? = nil) {
        self.existing = existing
        self.failFor = failFor
        self.busyTimes = busyTimes
        self.signedOutAfter = signedOutAfter
    }

    func myRatings(for ids: [String]) async throws -> [String: Int] {
        existing.filter { ids.contains($0.key) }
    }

    func rate(_ imdbID: String, value: Int) async throws {
        calls += 1
        if let limit = signedOutAfter, calls > limit { throw IMDbError.signedOut }
        if busyTimes > 0 { busyTimes -= 1; throw IMDbError.busy(status: 429) }
        if failFor.contains(imdbID) { throw IMDbError.rejected("IMDb не принял оценку.") }
        rated[imdbID] = value
    }
}

@MainActor
private func engine(_ imdb: FakeIMDb) -> TransferEngine {
    TransferEngine(imdb: imdb, resolver: FakeResolver(), pauseBetweenRatings: 1_000_000)
}

// MARK: - Engine

@MainActor
struct TransferEngineTests {
    @Test func ratesNewSkipsSameKeepsDifferentReportsMissing() async throws {
        let imdb = FakeIMDb(existing: [ids["B"]!: 8, ids["C"]!: 3])
        var phases: [String] = []

        let report = try await engine(imdb).run(
            [film("A", stars: 3.5), film("B", stars: 4), film("C", stars: 5), film("Z", stars: 1)],
            keepExisting: true,
            onPhase: { phase, total in phases.append("\(phase):\(total)") },
            onProgress: { _ in }
        )

        #expect(phases == ["resolving:4", "checking:3", "rating:1"])
        #expect(await imdb.rated == [ids["A"]!: 7])
        #expect(report.rated.map(\.title) == ["A"])
        #expect(report.unchanged.map(\.title) == ["B"])
        #expect(report.kept.map(\.title.title) == ["C"])
        #expect(report.kept.map(\.current) == [3])
        #expect(report.notFound.map(\.title) == ["Z"])
        #expect(!report.stopped)
    }

    @Test func overwritesWhenAsked() async throws {
        let imdb = FakeIMDb(existing: [ids["C"]!: 3])
        let report = try await engine(imdb).run([film("C", stars: 5)], keepExisting: false, onPhase: { _, _ in }, onProgress: { _ in })
        #expect(await imdb.rated[ids["C"]!] == 10)
        #expect(report.rated.count == 1)
    }

    @Test func retriesTransientErrorsAndReportsHardOnes() async throws {
        let imdb = FakeIMDb(failFor: [ids["B"]!], busyTimes: 1)
        let report = try await engine(imdb).run([film("A", stars: 1), film("B", stars: 1)], keepExisting: true, onPhase: { _, _ in }, onProgress: { _ in })
        #expect(report.rated.map(\.title) == ["A"])
        #expect(report.failed.map(\.title.title) == ["B"])
        #expect(report.failed.first?.reason == "IMDb не принял оценку.")
    }

    @Test func lostLoginStopsTheRun() async {
        let imdb = FakeIMDb(signedOutAfter: 0)
        await #expect(throws: IMDbError.signedOut) {
            try await engine(imdb).run([film("A", stars: 1), film("B", stars: 1)], keepExisting: true, onPhase: { _, _ in }, onProgress: { _ in })
        }
    }

    @Test func twoEntriesForOneTitleAreRatedOnce() async throws {
        let imdb = FakeIMDb()
        let report = try await engine(imdb).run(
            [film("A", stars: 1, uri: "https://boxd.it/1"), film("A", stars: 2, uri: "https://boxd.it/2")],
            keepExisting: true, onPhase: { _, _ in }, onProgress: { _ in }
        )
        #expect(report.rated.count == 1)
        #expect(await imdb.rated[ids["A"]!] == 4)
    }

    @Test func cancellingReturnsAPartialReport() async throws {
        let imdb = FakeIMDb()
        let titles = ["A", "B", "C", "D", "E"].map { film($0, stars: 1) }
        let task = Task { @MainActor in
            try await engine(imdb).run(titles, keepExisting: true, onPhase: { _, _ in }, onProgress: { _ in })
        }
        task.cancel()
        let report = try await task.value
        #expect(report.stopped)
        #expect(report.rated.count < 5)
    }
}

// MARK: - Pure helpers

struct LetterboxdPageTests {
    @Test func findsTheIMDbLink() {
        let html = #"<a href="http://www.imdb.com/title/tt1160419/maindetails" class="micro-button" data-track-action="IMDb">IMDb</a>"#
        #expect(LetterboxdResolver.imdbID(inHTML: html) == "tt1160419")
        #expect(LetterboxdResolver.imdbID(inHTML: #"<a href="https://www.themoviedb.org/movie/438631/">TMDB</a>"#) == nil)
        #expect(LetterboxdResolver.imdbID(inHTML: "imdb.com/title/tt11604") == nil) // cut off mid-ID
    }

    @Test func findsTheLinkAcrossAChunkBoundary() {
        let bytes = Array((String(repeating: "x", count: 100) + "imdb.com/title/tt0113277/").utf8)
        #expect(LetterboxdResolver.imdbID(inHTML: bytes, from: 110) == "tt0113277")
    }

    @Test func diaryEntryURLsPointToTheFilm() {
        #expect(LetterboxdResolver.filmPage(forEntry: URL(string: "https://letterboxd.com/someone/film/dune-2021/")!)?.absoluteString
                == "https://letterboxd.com/film/dune-2021/")
        #expect(LetterboxdResolver.filmPage(forEntry: URL(string: "https://letterboxd.com/someone/film/dune-2021/2/")!)?.absoluteString
                == "https://letterboxd.com/film/dune-2021/")
        #expect(LetterboxdResolver.filmPage(forEntry: URL(string: "https://letterboxd.com/film/dune-2021/")!) == nil)
    }
}

struct IMDbSearchTests {
    private func suggestion(_ id: String, _ title: String, _ year: Int, _ type: String) -> IMDbSearch.Suggestion {
        IMDbSearch.Suggestion(id: id, l: title, y: year, qid: type, i: nil)
    }

    @Test func onlyExactTitleAndYear() {
        let found = [
            suggestion("tt0365467", "Making 'The Matrix'", 1999, "tvShort"),
            suggestion("tt9999999", "The Matrix", 1999, "tvEpisode"),
            suggestion("tt0133093", "The Matrix", 1999, "movie"),
        ]
        #expect(IMDbSearch.pick(found, title: "The Matrix", year: 1999) == "tt0133093")
        #expect(IMDbSearch.pick(found, title: "The Matrix", year: 2000) == "tt0133093")
        #expect(IMDbSearch.pick(found, title: "The Matrix", year: 2005) == nil)
        #expect(IMDbSearch.pick(found, title: "Matrix", year: 1999) == nil)
    }

    @Test func normalizesTitles() {
        #expect(IMDbSearch.normalize("Amélie & Co.: Part II") == "amelie and co part ii")
        #expect(IMDbSearch.resized("https://m.media-amazon.com/images/M/MV5BMDAy@._V1_.jpg") == "https://m.media-amazon.com/images/M/MV5BMDAy@._V1_UX120_.jpg")
    }
}

struct IMDbResponseTests {
    /// What api.graphql.imdb.com actually answers when nobody is signed in.
    static let signedOut = #"""
    {"errors":[{"message":"FORBIDDEN exception code while fetching data (/rateTitle) : Authentication required for mutation.","path":["rateTitle"],"extensions":{"code":"FORBIDDEN","errorType":"CLIENT","isRetryable":false}}],"data":null}
    """#

    @Test func mapsResponsesToErrors() throws {
        #expect(throws: IMDbError.signedOut) { try IMDbSession.interpret(status: 200, body: Self.signedOut) }
        #expect(throws: IMDbError.network) { try IMDbSession.interpret(status: 0, body: "TypeError") }
        #expect(throws: IMDbError.busy(status: 429)) { try IMDbSession.interpret(status: 429, body: "") }
        #expect(throws: IMDbError.busy(status: 403)) { try IMDbSession.interpret(status: 403, body: "<html>") }
        #expect(throws: IMDbError.rejected("Bad input")) {
            try IMDbSession.interpret(status: 400, body: #"{"errors":[{"message":"Bad input"}]}"#)
        }

        let ok = try IMDbSession.interpret(status: 200, body: #"{"data":{"rateTitle":{"rating":{"value":7}}}}"#)
        #expect(((ok.data["rateTitle"] as? [String: Any])?["rating"] as? [String: Any])?["value"] as? Int == 7)
    }
}
