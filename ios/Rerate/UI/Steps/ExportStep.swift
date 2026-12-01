import SwiftUI

/// Step 4 for IMDb → Letterboxd: the CSV is ready, save it and upload it on Letterboxd.
struct ExportStep: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL

    var body: some View {
        let files = model.savedFiles

        Card(step: 4) {
            Heading(files.count > 1 ? tr("Файлы готовы", "Your files are ready") : tr("Файл готов", "Your file is ready"))
            Subtitle(files.count > 1
                ? tr(
                    "У Letterboxd лимит 1 МБ на файл, поэтому получилось \(Words.parts(files.count)). Сохраните их в Файлы и загрузите по очереди.",
                    "Letterboxd takes files up to 1 MB, so this is split into \(Words.parts(files.count)). Save them to Files and upload them one at a time."
                )
                : tr(
                    "Сохраните его в Файлы и загрузите на странице импорта Letterboxd. Перед сохранением там будет видно, что нашлось.",
                    "Save it to Files and upload it on Letterboxd’s import page. You’ll see what matched before anything is saved."
                ))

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
                            Text(tr("Сохранить", "Save"))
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
                Button(tr("Начать заново", "Start over")) { model.restart() }
                    .buttonStyle(LinkButtonStyle())
            } trailing: {
                Button(tr("Открыть импорт", "Open import")) { openURL(URL(string: "https://letterboxd.com/import/")!) }
                    .buttonStyle(PrimaryButtonStyle())
            }
        }
    }
}
