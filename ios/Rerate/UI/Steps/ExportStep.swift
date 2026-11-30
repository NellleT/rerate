import SwiftUI

/// Step 4 for IMDb → Letterboxd: the CSV is ready, save it and upload it on Letterboxd.
struct ExportStep: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL

    var body: some View {
        let files = model.savedFiles

        Card(step: 4) {
            Heading(files.count > 1 ? "Файлы готовы" : "Файл готов")
            Subtitle(files.count > 1
                ? "У Letterboxd лимит 1 МБ на файл, поэтому получилось \(Words.plural(files.count, "часть", "части", "частей")). Сохраните их в Файлы и загрузите по очереди."
                : "Сохраните его в Файлы и загрузите на странице импорта Letterboxd. Перед сохранением там будет видно, что нашлось.")

            VStack(spacing: 8) {
                ForEach(files) { saved in
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(saved.file.fileName)
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Palette.text)
                            Text(Words.ratings(saved.file.count))
                                .font(.system(size: 13))
                                .foregroundStyle(Palette.faint)
                        }
                        Spacer()
                        ShareLink(item: saved.url) {
                            Text("Сохранить")
                                .font(.system(size: 14, weight: .semibold))
                                .underline()
                                .foregroundStyle(Palette.link)
                        }
                    }
                    .padding(14)
                    .overlay {
                        RoundedRectangle(cornerRadius: 11, style: .continuous)
                            .strokeBorder(Palette.line, lineWidth: 1)
                    }
                }
            }

            Footer {
                Button("Начать заново") { model.restart() }
                    .buttonStyle(LinkButtonStyle())
            } trailing: {
                Button("Открыть импорт") { openURL(URL(string: "https://letterboxd.com/import/")!) }
                    .buttonStyle(PrimaryButtonStyle())
            }
        }
    }
}
