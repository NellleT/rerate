import SwiftUI

/// How to turn on the Safari extension that ships inside the app.
/// iOS has no API to open the extension's settings or to tell whether it is
/// on, so this is a short how-to.
struct SafariExtensionSheet: View {
    @Environment(\.dismiss) private var dismiss

    private let steps = [
        tr(
            "Откройте **Настройки → Приложения → Safari → Расширения** (на iOS 17: **Настройки → Safari → Расширения**).",
            "Open **Settings → Apps → Safari → Extensions** (on iOS 17: **Settings → Safari → Extensions**)."
        ),
        tr(
            "Выберите **Rerate**, включите его и в разделе «Разрешения» поставьте **«Разрешить»** для «Других веб-сайтов».",
            "Choose **Rerate**, turn it on, and under Permissions set **Other Websites** to **Allow**."
        ),
        tr(
            "В Safari нажмите на значок **«аА»** или **⧉** в адресной строке и выберите **Rerate**. Перенос откроется в новой вкладке.",
            "In Safari, tap **“aA”** or **⧉** in the address bar and choose **Rerate**. It opens in a new tab."
        ),
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text(tr(
                        "То же самое, что в приложении, только прямо в Safari. Расширение пользуется входом на imdb.com, который уже есть в Safari, поэтому там работает и вход через Google.",
                        "The same as the app, right in Safari. The extension uses the imdb.com sign-in you already have in Safari, so signing in with Google works there too."
                    ))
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

                    Note(tr(
                        "Пока идёт перенос, не уходите с вкладки Rerate: в фоне откроется вкладка IMDb, через неё ставятся оценки. Она закроется сама.",
                        "Stay on the Rerate tab while ratings are moving: an IMDb tab opens in the background to set them and closes by itself."
                    ))
                        .padding(.top, 6)
                }
                .padding(24)
                .frame(maxWidth: 480, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .background(Palette.background.ignoresSafeArea())
            .navigationTitle(tr("Расширение для Safari", "Safari extension"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("Готово", "Done")) { dismiss() }
                }
            }
        }
    }
}
