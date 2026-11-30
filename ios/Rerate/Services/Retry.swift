import Foundation

struct HTTPStatusError: Error, Equatable {
    let status: Int
}

/// Rate limits, server hiccups and dropped connections deserve another try.
/// Everything else (404, "you're signed out", bad input) does not.
func isTransient(_ error: Error) -> Bool {
    if let http = error as? HTTPStatusError {
        return http.status == 429 || http.status >= 500
    }
    if let url = error as? URLError {
        return [.timedOut, .networkConnectionLost, .notConnectedToInternet, .cannotConnectToHost, .dnsLookupFailed]
            .contains(url.code)
    }
    if let imdb = error as? IMDbError {
        return imdb.isTransient
    }
    return false
}

/// Runs `operation`, retrying transient failures with jittered backoff: ~1 s, 2 s, 4 s.
func withRetry<T>(attempts: Int = 4, _ operation: () async throws -> T) async throws -> T {
    var attempt = 1
    while true {
        do {
            return try await operation()
        } catch {
            guard attempt < attempts, isTransient(error), !Task.isCancelled else { throw error }
            let seconds = pow(2, Double(attempt - 1)) * Double.random(in: 0.8...1.2)
            try await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
            attempt += 1
        }
    }
}

extension Array {
    /// [1, 2, 3, 4, 5].chunked(into: 2) → [[1, 2], [3, 4], [5]]
    func chunked(into size: Int) -> [[Element]] {
        stride(from: 0, to: count, by: size).map { Array(self[$0..<Swift.min($0 + size, count)]) }
    }
}
