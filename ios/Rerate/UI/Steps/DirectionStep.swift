import SwiftUI

/// Step 1: which way are we moving ratings?
struct DirectionStep: View {
    @Environment(AppModel.self) private var model
    @State private var showsHowItWorks = false
    @State private var showsSafariExtension = false

    var body: some View {
        Card(step: 1) {
            Heading("Куда переносим оценки?")
            Subtitle("Оценки пересчитаются сами: ★★★½ на Letterboxd — это 7 на IMDb.")

            VStack(alignment: .leading, spacing: 12) {
                OptionRow(title: "Из Letterboxd в IMDb", isOn: model.direction == .toIMDb) {
                    model.choose(.toIMDb)
                }
                OptionRow(title: "Из IMDb в Letterboxd", isOn: model.direction == .toLetterboxd) {
                    model.choose(.toLetterboxd)
                }
            }

            if showsHowItWorks {
                VStack(alignment: .leading, spacing: 12) {
                    Note("Всё происходит на телефоне. На IMDb оценки ставятся от аккаунта, в который вы войдёте внутри приложения, а в Letterboxd попадают через их штатный импорт CSV.")
                    Button("Можно и прямо в Safari: расширение →") { showsSafariExtension = true }
                        .buttonStyle(LinkButtonStyle())
                }
                .padding(.top, 22)
                .transition(.opacity)
            }

            Footer {
                Button(showsHowItWorks ? "Скрыть" : "Как это работает") {
                    withAnimation(.easeOut(duration: 0.2)) { showsHowItWorks.toggle() }
                }
                .buttonStyle(LinkButtonStyle())
            } trailing: {
                Button("Далее") { model.go(to: .file) }
                    .buttonStyle(PrimaryButtonStyle())
            }
        }
        .sheet(isPresented: $showsSafariExtension) {
            SafariExtensionSheet()
        }
    }
}
