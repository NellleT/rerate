import SwiftUI

/// Step 4 for Letterboxd → IMDb: progress, sign-in prompt, errors and the final report.
struct TransferStep: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Card(step: 4) {
            switch model.transfer {
            case .idle:
                EmptyView()
            case .running(let phase, let done, let total):
                progress(phase: phase, done: done, total: total)
            case .needsSignIn:
                signIn
            case .failed(let message):
                failure(message)
            case .finished(let report):
                ReportView(report: report)
            }
        }
    }

    private func progress(phase: TransferEngine.Phase?, done: Int, total: Int) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Heading("Переносим на IMDb")
            Subtitle(label(for: phase))

            ProgressView(value: Double(done), total: Double(max(total, 1)))
                .tint(Palette.accent)
                .animation(.easeOut(duration: 0.2), value: done)

            Text(total > 0 ? "\(done.formatted()) из \(total.formatted())" : " ")
                .font(.system(size: 13))
                .monospacedDigit()
                .foregroundStyle(Palette.faint)
                .frame(maxWidth: .infinity, alignment: .trailing)
                .padding(.top, 8)

            Note("Не сворачивайте приложение, пока идёт перенос: iOS ставит свёрнутые приложения на паузу.")
                .padding(.top, 18)

            Footer {
                EmptyView()
            } trailing: {
                Button(model.isStopping ? "Останавливаем…" : "Остановить") { model.stopTransfer() }
                    .buttonStyle(GhostButtonStyle())
                    .disabled(model.isStopping)
            }
        }
    }

    private func label(for phase: TransferEngine.Phase?) -> String {
        switch phase {
        case nil: return "Проверяем вход в IMDb…"
        case .resolving?: return "Ищем фильмы на IMDb"
        case .checking?: return "Сверяем с оценками, которые уже есть на IMDb"
        case .rating?: return "Ставим оценки"
        }
    }

    private var signIn: some View {
        VStack(alignment: .leading, spacing: 0) {
            Heading("Войдите в IMDb")
            Subtitle("Оценки ставятся от вашего аккаунта, поэтому один раз войдите на IMDb внутри приложения. Пароль вводится на сайте IMDb — приложение его не видит.")
            Footer {
                Button("Назад") { model.go(to: .review) }
                    .buttonStyle(LinkButtonStyle())
            } trailing: {
                Button("Войти") { model.isSignInPresented = true }
                    .buttonStyle(PrimaryButtonStyle())
            }
        }
    }

    private func failure(_ message: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Heading("Не получилось")
            Subtitle(message)
            Note("Уже перенесённое не потеряется: при повторе одинаковые оценки пропускаются.")
            Footer {
                Button("Назад") { model.go(to: .review) }
                    .buttonStyle(LinkButtonStyle())
            } trailing: {
                Button("Повторить") { model.startTransfer() }
                    .buttonStyle(PrimaryButtonStyle())
            }
        }
    }
}

/// The summary at the end: what moved, what was skipped and what needs a manual look.
private struct ReportView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    let report: TransferReport

    init(report: TransferReport) {
        self.report = report
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Heading(report.stopped ? "Остановлено" : "Готово")
            Subtitle(summary)

            VStack(spacing: 0) {
                StatRow(label: "Перенесено", lines: report.rated.map { Line($0, detail: "") }, expandable: false)
                StatRow(label: "Уже совпадали", lines: report.unchanged.map { Line($0, detail: "") }, expandable: false)
                StatRow(label: "Оставили как на IMDb", lines: report.kept.map {
                    Line($0.title, detail: "IMDb \($0.current) · LB \($0.title.rating.starsText)", url: titleURL($0.title))
                })
                StatRow(label: "Не нашли на IMDb", lines: report.notFound.map {
                    Line($0, detail: $0.rating.starsText, url: searchURL($0))
                })
                StatRow(label: "Не удалось поставить", lines: report.failed.map {
                    Line($0.title, detail: $0.reason, url: titleURL($0.title))
                })
            }
            .overlay(alignment: .top) { Divider().overlay(Palette.line) }

            Footer {
                Button("Начать заново") { model.restart() }
                    .buttonStyle(LinkButtonStyle())
            } trailing: {
                if report.stopped {
                    Button("Продолжить") { model.startTransfer() }
                        .buttonStyle(PrimaryButtonStyle())
                } else {
                    Button("Открыть IMDb") { openURL(URL(string: "https://www.imdb.com/list/ratings/")!) }
                        .buttonStyle(PrimaryButtonStyle())
                }
            }
        }
    }

    private var summary: String {
        if report.stopped { return "Можно продолжить с того же места: одинаковые оценки пропустим." }
        if !report.notFound.isEmpty || !report.failed.isEmpty {
            return "Почти всё на месте. Что не получилось — ниже: нажмите на название, чтобы оценить вручную."
        }
        if !report.kept.isEmpty { return "Где на IMDb уже стояла другая оценка, её оставили — список ниже." }
        return "Все оценки на IMDb."
    }

    private func titleURL(_ title: RatedTitle) -> URL? {
        title.imdbID.flatMap { URL(string: "https://www.imdb.com/title/\($0)/") }
    }

    private func searchURL(_ title: RatedTitle) -> URL? {
        var components = URLComponents(string: "https://www.imdb.com/find/")
        components?.queryItems = [URLQueryItem(name: "q", value: "\(title.title) \(title.year.map(String.init) ?? "")")]
        return components?.url
    }
}

private struct Line: Identifiable {
    let id: String
    let title: String
    let year: Int?
    let detail: String
    let url: URL?

    init(_ title: RatedTitle, detail: String, url: URL? = nil) {
        id = title.id
        self.title = title.title
        year = title.year
        self.detail = detail
        self.url = url
    }
}

/// "Не нашли на IMDb   7 ⌄" — tap to see the list.
private struct StatRow: View {
    @Environment(\.openURL) private var openURL
    @State private var isExpanded = false

    let label: String
    let lines: [Line]
    let expandable: Bool

    init(label: String, lines: [Line], expandable: Bool = true) {
        self.label = label
        self.lines = lines
        self.expandable = expandable
    }

    var body: some View {
        if !lines.isEmpty {
            VStack(spacing: 0) {
                Button {
                    if expandable { withAnimation(.easeOut(duration: 0.2)) { isExpanded.toggle() } }
                } label: {
                    HStack {
                        Text(label)
                        Spacer()
                        Text(lines.count.formatted()).fontWeight(.bold).monospacedDigit()
                        if expandable {
                            Image(systemName: "chevron.down")
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(Palette.faint)
                                .rotationEffect(.degrees(isExpanded ? 180 : 0))
                        }
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Palette.text)
                    .padding(.vertical, 11)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                if isExpanded {
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 0) {
                            ForEach(lines) { line in
                                Button {
                                    if let url = line.url { openURL(url) }
                                } label: {
                                    HStack(alignment: .firstTextBaseline) {
                                        (Text(line.title).foregroundStyle(line.url == nil ? Palette.text : Palette.link)
                                            + Text(line.year.map { "  \($0)" } ?? "").foregroundStyle(Palette.faint))
                                            .lineLimit(1)
                                        Spacer(minLength: 8)
                                        Text(line.detail)
                                            .foregroundStyle(Palette.muted)
                                            .lineLimit(1)
                                    }
                                    .font(.system(size: 13))
                                    .padding(.vertical, 7)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                    .frame(maxHeight: 200)
                    .padding(.bottom, 8)
                }

                Divider().overlay(Palette.line)
            }
        }
    }
}
