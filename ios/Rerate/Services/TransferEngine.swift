import Foundation

struct TransferReport: Sendable {
    struct Kept: Sendable, Identifiable {
        let title: RatedTitle
        let current: Int
        var id: String { title.id }
    }

    struct Failed: Sendable, Identifiable {
        let title: RatedTitle
        let reason: String
        var id: String { title.id }
    }

    var rated: [RatedTitle] = []
    var unchanged: [RatedTitle] = []
    var kept: [Kept] = []
    var notFound: [RatedTitle] = []
    var failed: [Failed] = []
    var stopped = false
}

/// Letterboxd → IMDb in three phases:
///   1. find the IMDb ID of every title (4 lookups at a time),
///   2. read the ratings already on IMDb: identical ones are skipped,
///      different ones are kept if the user asked for that,
///   3. set the rest (2 at a time, with a short pause — be a polite client).
///
/// Running it again after a stop is safe: identical ratings are simply skipped.
/// Cancelling the surrounding Task stops it and returns what was done so far.
@MainActor
struct TransferEngine {
    enum Phase: Sendable {
        case resolving, checking, rating
    }

    let imdb: any IMDbClient
    let resolver: any IMDbIDResolver
    var resolveConcurrency = 4
    var rateConcurrency = 2
    var pauseBetweenRatings: UInt64 = 150_000_000 // nanoseconds

    func run(
        _ titles: [RatedTitle],
        keepExisting: Bool,
        onPhase: (Phase, Int) -> Void,
        onProgress: (Int) -> Void
    ) async throws -> TransferReport {
        var report = TransferReport()
        do {
            onPhase(.resolving, titles.count)
            let (matched, missing) = try await resolve(titles, onProgress: onProgress)
            report.notFound = missing

            onPhase(.checking, matched.count)
            var current: [String: Int] = [:]
            var checked = 0
            for chunk in matched.chunked(into: 25) {
                try Task.checkCancellation()
                let ids = chunk.compactMap(\.imdbID)
                let ratings = try await withRetry { try await imdb.myRatings(for: ids) }
                current.merge(ratings) { _, new in new }
                checked += chunk.count
                onProgress(checked)
            }

            var todo: [RatedTitle] = []
            for title in matched {
                let existing = title.imdbID.flatMap { current[$0] }
                if existing == title.rating.outOfTen {
                    report.unchanged.append(title)
                } else if let existing, keepExisting {
                    report.kept.append(.init(title: title, current: existing))
                } else {
                    todo.append(title)
                }
            }

            onPhase(.rating, todo.count)
            try await rate(todo, into: &report, onProgress: onProgress)
        } catch is CancellationError {
            report.stopped = true
        }
        return report
    }

    /// Returns titles with `imdbID` filled in, plus the ones that couldn't be found.
    private func resolve(
        _ titles: [RatedTitle],
        onProgress: (Int) -> Void
    ) async throws -> (matched: [RatedTitle], missing: [RatedTitle]) {
        var matchedByID: [String: (index: Int, title: RatedTitle)] = [:]
        var order: [String] = []
        var missing: [RatedTitle] = []
        var done = 0
        let resolver = self.resolver

        // A task group is a pool of child tasks: start `resolveConcurrency` lookups,
        // and every time one finishes, start the next one.
        try await withThrowingTaskGroup(of: (Int, String?).self) { group in
            var queue = titles.indices.makeIterator()
            for _ in 0..<resolveConcurrency {
                guard let index = queue.next() else { break }
                group.addTask {
                    let id = await resolver.imdbID(for: titles[index])
                    return (index, id)
                }
            }

            while let (index, imdbID) = try await group.next() {
                try Task.checkCancellation()
                var title = titles[index]
                if let imdbID {
                    title.imdbID = imdbID
                    // Two entries for one IMDb title: the one further down the file wins.
                    // (Lookups finish in any order, so compare positions, not arrival.)
                    if let seen = matchedByID[imdbID] {
                        if index > seen.index { matchedByID[imdbID] = (index, title) }
                    } else {
                        order.append(imdbID)
                        matchedByID[imdbID] = (index, title)
                    }
                } else {
                    missing.append(title)
                }
                done += 1
                onProgress(done)

                if let index = queue.next() {
                    group.addTask {
                        let id = await resolver.imdbID(for: titles[index])
                        return (index, id)
                    }
                }
            }
        }
        return (order.compactMap { matchedByID[$0]?.title }, missing)
    }

    private enum Outcome: Sendable {
        case rated(RatedTitle)
        case failed(RatedTitle, String)
    }

    private func rate(_ todo: [RatedTitle], into report: inout TransferReport, onProgress: (Int) -> Void) async throws {
        let imdb = self.imdb
        let pause = pauseBetweenRatings

        let rateOne: @Sendable (RatedTitle) async throws -> Outcome = { title in
            do {
                try await withRetry { try await imdb.rate(title.imdbID ?? "", value: title.rating.outOfTen) }
                try? await Task.sleep(nanoseconds: pause)
                return .rated(title)
            } catch let error as IMDbError where error == .signedOut {
                throw error // no point rating the rest: stop and ask to sign in
            } catch is CancellationError {
                throw CancellationError()
            } catch {
                return .failed(title, error.localizedDescription)
            }
        }

        var done = 0
        try await withThrowingTaskGroup(of: Outcome.self) { group in
            var queue = todo.makeIterator()
            for _ in 0..<rateConcurrency {
                guard let title = queue.next() else { break }
                group.addTask { try await rateOne(title) }
            }

            while let outcome = try await group.next() {
                switch outcome {
                case .rated(let title):
                    report.rated.append(title)
                case .failed(let title, let reason):
                    report.failed.append(.init(title: title, reason: reason))
                }
                done += 1
                onProgress(done)

                try Task.checkCancellation()
                if let title = queue.next() {
                    group.addTask { try await rateOne(title) }
                }
            }
        }
    }
}
