import Foundation
import Observation

/// All app state in one place. Views read it and call its methods;
/// it never knows about views. Think of it as a small store.
@MainActor
@Observable
final class AppModel {
    enum Direction {
        case toIMDb, toLetterboxd
    }

    enum Step: Int {
        case direction = 1, file, review, finish
    }

    enum TransferState {
        case idle
        /// `phase == nil` while we're still checking the IMDb sign-in.
        case running(TransferEngine.Phase?, done: Int, total: Int)
        case needsSignIn
        case failed(String)
        case finished(TransferReport)
    }

    struct Toast: Identifiable, Equatable {
        let id = UUID()
        let text: String
        var posters: [URL] = []
    }

    struct SavedFile: Identifiable {
        let file: LetterboxdImportFile
        let url: URL
        var id: Int { file.id }
    }

    // Steps 1–2
    var step: Step = .direction
    var direction: Direction = .toIMDb
    var fileName = ""
    var export: ExportFile?
    var isReading = false
    var readError: String?

    // Step 3
    var keepExistingRatings = true
    var includeFilms = true
    var includeSeries = true

    // Step 4
    var transfer: TransferState = .idle
    var isStopping = false
    var savedFiles: [SavedFile] = []
    var isSignInPresented = false
    var toast: Toast?

    let imdb: IMDbSession
    private let resolver = LetterboxdResolver()
    @ObservationIgnored private var transferTask: Task<Void, Never>?

    init() {
        imdb = IMDbSession()
    }

    // MARK: - What's selected

    var selectedTitles: [RatedTitle] {
        guard let export else { return [] }
        guard direction == .toLetterboxd else { return export.titles }
        return export.titles.filter {
            ($0.kind == .film && includeFilms) || ($0.kind == .series && includeSeries)
        }
    }

    var kindCounts: (films: Int, series: Int, other: Int) {
        let titles = export?.titles ?? []
        return (
            titles.filter { $0.kind == .film }.count,
            titles.filter { $0.kind == .series }.count,
            titles.filter { $0.kind == .other }.count
        )
    }

    private var expectedSource: ExportSource {
        direction == .toIMDb ? .letterboxd : .imdb
    }

    // MARK: - Navigation

    func go(to step: Step) {
        self.step = step
    }

    func choose(_ direction: Direction) {
        self.direction = direction
        if let export, export.source != expectedSource {
            self.export = nil
            fileName = ""
        }
    }

    func restart() {
        transferTask?.cancel()
        step = .direction
        fileName = ""
        export = nil
        readError = nil
        transfer = .idle
        savedFiles = []
    }

    // MARK: - Step 2: reading the export

    func load(_ url: URL) {
        fileName = url.lastPathComponent
        export = nil
        readError = nil
        isReading = true

        Task {
            do {
                // Parsing a big export takes a moment: do it off the main thread.
                let file = try await Task.detached(priority: .userInitiated) { try ExportReader.read(url) }.value
                guard !file.titles.isEmpty else { throw ReadError(tr("В файле не нашлось ни одной оценки.", "There are no ratings in this file.")) }

                // Picked the "wrong" site's file? Just flip the direction for the user.
                if file.source != expectedSource {
                    direction = file.source == .imdb ? .toLetterboxd : .toIMDb
                    show(Toast(text: file.source == .imdb
                        ? tr("Это экспорт IMDb — переключили направление: из IMDb в Letterboxd.", "That’s an IMDb export, so the direction is now IMDb → Letterboxd.")
                        : tr("Это экспорт Letterboxd — переключили направление: из Letterboxd в IMDb.", "That’s a Letterboxd export, so the direction is now Letterboxd → IMDb.")))
                }
                export = file
            } catch {
                readError = (error as? ReadError)?.message ?? tr("Не удалось прочитать файл.", "Couldn’t read the file.")
                fileName = ""
            }
            isReading = false
        }
    }

    // MARK: - Step 4a: Letterboxd → IMDb

    func startTransfer() {
        transferTask?.cancel()
        step = .finish
        isStopping = false
        transfer = .running(nil, done: 0, total: 0)

        let titles = selectedTitles
        let keepExisting = keepExistingRatings

        transferTask = Task {
            do {
                try await imdb.checkSignedIn()
                let engine = TransferEngine(imdb: imdb, resolver: resolver)
                let report = try await engine.run(
                    titles,
                    keepExisting: keepExisting,
                    onPhase: { phase, total in
                        self.transfer = .running(phase, done: 0, total: total)
                    },
                    onProgress: { done in
                        if case .running(let phase, _, let total) = self.transfer {
                            self.transfer = .running(phase, done: done, total: total)
                        }
                    }
                )
                await resolver.save()
                transfer = .finished(report)
                if !report.stopped {
                    celebrate(report.rated + report.unchanged, tr("— оценки уже на IMDb.", "— now rated on IMDb."))
                }
            } catch IMDbError.signedOut {
                transfer = .needsSignIn
            } catch {
                transfer = .failed(error.localizedDescription)
            }
            isStopping = false
        }
    }

    func stopTransfer() {
        isStopping = true
        transferTask?.cancel()
    }

    /// Called by the sign-in sheet once IMDb confirms the login.
    func signedIn() {
        isSignInPresented = false
        startTransfer()
    }

    // MARK: - Step 4b: IMDb → Letterboxd

    func makeLetterboxdFiles() {
        let titles = selectedTitles
        savedFiles = LetterboxdImportFile.build(from: titles).compactMap { file in
            guard let url = try? file.temporaryURL() else { return nil }
            return SavedFile(file: file, url: url)
        }
        step = .finish
        celebrate(titles, tr("— файл для Letterboxd готов.", "— ready for Letterboxd."))
    }

    // MARK: - Toast

    func show(_ toast: Toast) {
        self.toast = toast
        Task {
            try? await Task.sleep(nanoseconds: 10_000_000_000)
            if self.toast?.id == toast.id { self.toast = nil }
        }
    }

    func dismissToast() {
        toast = nil
    }

    /// "«Дюна», «Матрица» и ещё 410 — оценки уже на IMDb." plus three posters.
    private func celebrate(_ titles: [RatedTitle], _ tail: String) {
        guard !titles.isEmpty else { return }
        let top = titles.sorted { $0.rating > $1.rating }
        let toast = Toast(text: "\(Words.titlesPhrase(top)) \(tail)")
        show(toast)

        Task {
            let posters = await IMDbSearch.posters(for: top.prefix(3).compactMap(\.imdbID))
            if self.toast?.id == toast.id { self.toast?.posters = posters }
        }
    }
}
