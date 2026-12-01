import SwiftUI

/// Step 1: which way are we moving ratings?
struct DirectionStep: View {
    @Environment(AppModel.self) private var model
    @State private var showsHowItWorks = false
    @State private var showsSafariExtension = false

    var body: some View {
        Card(step: 1) {
            Heading(tr("Куда переносим оценки?", "Where should your ratings go?"))
            Subtitle(tr("Оценки пересчитаются сами: ★★★½ на Letterboxd — это 7 на IMDb.", "Ratings convert on their own: ★★★½ on Letterboxd is a 7 on IMDb."))

            VStack(alignment: .leading, spacing: 12) {
                OptionRow(title: tr("Из Letterboxd в IMDb", "From Letterboxd to IMDb"), isOn: model.direction == .toIMDb) {
                    model.choose(.toIMDb)
                }
                OptionRow(title: tr("Из IMDb в Letterboxd", "From IMDb to Letterboxd"), isOn: model.direction == .toLetterboxd) {
                    model.choose(.toLetterboxd)
                }
            }

            if showsHowItWorks {
                VStack(alignment: .leading, spacing: 12) {
                    Note(tr(
                        "Всё происходит на телефоне. На IMDb оценки ставятся от аккаунта, в который вы войдёте внутри приложения, а в Letterboxd попадают через их штатный импорт CSV.",
                        "Everything happens on your phone. On IMDb, ratings are set from the account you sign in to inside the app; Letterboxd gets them through its own CSV import."
                    ))
                    Button(tr("Можно и прямо в Safari: расширение →", "Or right in Safari: the extension →")) { showsSafariExtension = true }
                        .buttonStyle(LinkButtonStyle())
                }
                .padding(.top, 22)
                .transition(.opacity)
            }

            Footer {
                Button(showsHowItWorks ? tr("Скрыть", "Hide") : tr("Как это работает", "How it works")) {
                    withAnimation(.easeOut(duration: 0.2)) { showsHowItWorks.toggle() }
                }
                .buttonStyle(LinkButtonStyle())
            } trailing: {
                Button(tr("Далее", "Next")) { model.go(to: .file) }
                    .buttonStyle(PrimaryButtonStyle())
            }
        }
        .sheet(isPresented: $showsSafariExtension) {
            SafariExtensionSheet()
        }
    }
}
