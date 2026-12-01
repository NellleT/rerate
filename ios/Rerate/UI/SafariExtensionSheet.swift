import SwiftUI

/// How to turn on the Safari extension that ships inside the app.
/// iOS has no API to open the extension's settings or to tell whether it is
/// on, so this is a short how-to.
struct SafariExtensionSheet: View {
    @Environment(\.dismiss) private var dismiss

    private let steps = [
        "Откройте **Настройки → Приложения → Safari → Расширения** (на iOS 17: **Настройки → Safari → Расширения**).",
        "Выберите **Rerate**, включите его и в разделе «Разрешения» поставьте **«Разрешить»** для «Других веб-сайтов».",
        "В Safari нажмите на значок **«аА»** или **⧉** в адресной строке и выберите **Rerate**. Перенос откроется в новой вкладке.",
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("То же самое, что в приложении, только прямо в Safari. Расширение пользуется входом на imdb.com, который уже есть в Safari, поэтому там работает и вход через Google.")
                        .font(.system(size: 14))
                        .foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)

                    ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                        HStack(alignment: .top, spacing: 12) {
                            Text("\(index + 1)")
                                .font(.system(size: 13, weight: .bold))
                                .foregroundStyle(Palette.onAccent)
                                .frame(width: 22, height: 22)
                                .background(Palette.accent, in: Circle())
                            Text((try? AttributedString(markdown: step)) ?? AttributedString(step))
                                .font(.system(size: 15))
                                .foregroundStyle(Palette.text)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    Note("Пока идёт перенос, не уходите с вкладки Rerate: в фоне откроется вкладка IMDb, через неё ставятся оценки. Она закроется сама.")
                        .padding(.top, 6)
                }
                .padding(24)
                .frame(maxWidth: 480, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .background(Palette.background.ignoresSafeArea())
            .navigationTitle("Расширение для Safari")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Готово") { dismiss() }
                }
            }
        }
    }
}
