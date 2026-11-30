import SwiftUI
import UniformTypeIdentifiers

/// Step 2: pick the export file from the Files app.
struct FileStep: View {
    @Environment(AppModel.self) private var model
    @State private var isPicking = false

    var body: some View {
        let toIMDb = model.direction == .toIMDb

        Card(step: 2) {
            Heading(toIMDb ? "Загрузите экспорт Letterboxd" : "Загрузите экспорт IMDb")
            Subtitle(toIMDb
                ? "На Letterboxd откройте [Settings → Data](https://letterboxd.com/settings/data/) и нажмите Export your data. Подойдёт весь ZIP или ratings.csv из него."
                : "На IMDb откройте [Your ratings](https://www.imdb.com/list/ratings/) и нажмите Export. Готовый CSV появится в разделе Exports — сохраните его в Файлы.")

            Button { isPicking = true } label: {
                FileBox(
                    title: titleText,
                    detail: detailText(toIMDb: toIMDb),
                    hasFile: model.export != nil
                )
            }
            .buttonStyle(.plain)
            .disabled(model.isReading)

            if let error = model.readError {
                Text(error)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Palette.danger)
                    .padding(.top, 12)
            }

            Footer {
                Button("Назад") { model.go(to: .direction) }
                    .buttonStyle(LinkButtonStyle())
            } trailing: {
                Button("Далее") { model.go(to: .review) }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(model.export == nil || model.isReading)
            }
        }
        .fileImporter(isPresented: $isPicking, allowedContentTypes: [.zip, .commaSeparatedText, .text]) { result in
            if case .success(let url) = result { model.load(url) }
        }
    }

    private var titleText: String {
        if model.isReading { return "Читаем файл…" }
        if model.export != nil { return model.fileName }
        return "Выбрать файл"
    }

    private func detailText(toIMDb: Bool) -> String {
        if let export = model.export { return "\(Words.ratings(export.titles.count)) · выбрать другой" }
        return toIMDb ? "ZIP или CSV из приложения Файлы" : "CSV из приложения Файлы"
    }
}

/// The dashed box you tap to choose a file; turns solid once a file is loaded.
private struct FileBox: View {
    let title: String
    let detail: String
    let hasFile: Bool

    var body: some View {
        VStack(alignment: hasFile ? .leading : .center, spacing: 3) {
            Text(title)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Palette.text)
                .lineLimit(1)
                .truncationMode(.middle)
            Text(detail)
                .font(.system(size: 13))
                .foregroundStyle(Palette.faint)
        }
        .frame(maxWidth: .infinity, alignment: hasFile ? .leading : .center)
        .padding(.horizontal, 16)
        .padding(.vertical, hasFile ? 16 : 26)
        .contentShape(Rectangle())
        .overlay {
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .strokeBorder(
                    hasFile ? Palette.line : Palette.control,
                    style: StrokeStyle(lineWidth: 1.5, dash: hasFile ? [] : [5, 4])
                )
        }
    }
}
