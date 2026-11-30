import SwiftUI

/// Step 3: what exactly will be moved, and how each rating converts.
struct ReviewStep: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let titles = model.selectedTitles
        let toIMDb = model.direction == .toIMDb
        let counts = model.kindCounts
        let n = titles.count

        Card(step: 3) {
            Heading(n == 0
                ? "Нечего переносить"
                : "\(Words.ratings(n)) \(Words.form(n, "готова", "готовы", "готовы")) к переносу")
            Subtitle(toIMDb ? "Каждая оценка умножается на 2: ★★★½ → 7." : "Каждая оценка делится на 2: 7 → ★★★½.")

            VStack(alignment: .leading, spacing: 12) {
                if toIMDb {
                    OptionRow(title: "Не перезаписывать оценки IMDb", isOn: model.keepExistingRatings) {
                        model.keepExistingRatings.toggle()
                    }
                } else if counts.films > 0 && counts.series > 0 {
                    OptionRow(title: "Фильмы", count: counts.films, isOn: model.includeFilms) {
                        model.includeFilms.toggle()
                    }
                    OptionRow(title: "Сериалы", count: counts.series, isOn: model.includeSeries) {
                        model.includeSeries.toggle()
                    }
                }
            }

            if let hint = hint(toIMDb: toIMDb, counts: counts) {
                Text(hint)
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.faint)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 14)
            }

            PreviewList(titles: titles, toIMDb: toIMDb)

            Footer {
                Button("Назад") { model.go(to: .file) }
                    .buttonStyle(LinkButtonStyle())
            } trailing: {
                if toIMDb {
                    Button("Перенести") { model.startTransfer() }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(n == 0)
                } else {
                    Button("Сохранить файл") { model.makeLetterboxdFiles() }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(n == 0)
                }
            }
        }
    }

    private func hint(toIMDb: Bool, counts: (films: Int, series: Int, other: Int)) -> String? {
        if toIMDb {
            return "Если на IMDb уже стоит другая оценка, мы её не тронем. Снимите галочку, чтобы главной была оценка с Letterboxd."
        }
        var lines: [String] = []
        if counts.series > 0 && model.includeSeries {
            lines.append("Letterboxd знает не все сериалы — ненайденные он покажет при импорте.")
        }
        if counts.other > 0 {
            lines.append("Эпизоды и игры пропустим: на Letterboxd их нет (\(counts.other)).")
        }
        return lines.isEmpty ? nil : lines.joined(separator: " ")
    }
}

/// Scrollable list: "Dune 2021      ★★★★ → 8".
private struct PreviewList: View {
    let titles: [RatedTitle]
    let toIMDb: Bool

    private static let limit = 500

    var body: some View {
        if !titles.isEmpty {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(titles.prefix(Self.limit)) { title in
                        row(title)
                        Divider().overlay(Palette.line)
                    }
                    if titles.count > Self.limit {
                        Text("и ещё \(titles.count - Self.limit)")
                            .font(.system(size: 13))
                            .foregroundStyle(Palette.faint)
                            .padding(.vertical, 10)
                    }
                }
            }
            .frame(maxHeight: 250)
            .padding(.top, 20)
        }
    }

    private func row(_ title: RatedTitle) -> some View {
        let from = toIMDb ? title.rating.starsText : String(title.rating.outOfTen)
        let to = toIMDb ? String(title.rating.outOfTen) : title.rating.starsText

        return HStack(alignment: .firstTextBaseline, spacing: 12) {
            (Text(title.title).fontWeight(.semibold).foregroundStyle(Palette.text)
                + Text(title.year.map { "  \($0)" } ?? "").foregroundStyle(Palette.faint))
                .lineLimit(1)

            Spacer(minLength: 8)

            HStack(spacing: 5) {
                Text(from).foregroundStyle(Palette.muted)
                Text("→").foregroundStyle(Palette.faint)
                Text(to).fontWeight(.bold).foregroundStyle(Palette.text)
            }
            .monospacedDigit()
        }
        .font(.system(size: 14))
        .padding(.vertical, 9)
    }
}
