import SwiftUI
import WebKit

/// imdb.com's own sign-in page inside the app. Whatever you type goes to IMDb;
/// the app only ends up with IMDb's cookies, which live in the shared web data store.
struct IMDbSignInSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var isChecking = false
    @State private var hint: String?

    private let signInPage = URL(string: "https://www.imdb.com/registration/signin")!

    var body: some View {
        NavigationStack {
            SignInWebView(url: signInPage) { url in
                // After signing in, IMDb sends you back to a regular imdb.com page.
                let onSignInPages = url.path.contains("/ap/") || url.path.contains("/registration")
                if url.host?.hasSuffix("imdb.com") == true && !onSignInPages {
                    Task { await check(quietly: true) }
                }
            }
            .ignoresSafeArea(edges: .bottom)
            .navigationTitle(tr("Вход в IMDb", "Sign in to IMDb"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("Отмена", "Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("Готово", "Done")) { Task { await check(quietly: false) } }
                        .disabled(isChecking)
                }
            }
            .safeAreaInset(edge: .bottom) {
                if let hint {
                    Note(hint)
                        .padding(16)
                        .background(.bar)
                }
            }
        }
    }

    private func check(quietly: Bool) async {
        guard !isChecking else { return }
        isChecking = true
        defer { isChecking = false }

        do {
            try await model.imdb.checkSignedIn()
            model.signedIn()
        } catch {
            if !quietly {
                hint = tr(
                    "Похоже, вход ещё не завершён. Войдите через e-mail IMDb, Amazon или Apple: вход через Google во встроенном браузере Google не пускает.",
                    "Looks like you’re not signed in yet. Use your IMDb email, Amazon or Apple: Google doesn’t allow signing in from browsers built into apps."
                )
            }
        }
    }
}

private struct SignInWebView: UIViewRepresentable {
    let url: URL
    let onPageLoaded: (URL) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onPageLoaded: onPageLoaded)
    }

    func makeUIView(context: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero, configuration: IMDbSession.configuration())
        webView.navigationDelegate = context.coordinator
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate {
        let onPageLoaded: (URL) -> Void

        init(onPageLoaded: @escaping (URL) -> Void) {
            self.onPageLoaded = onPageLoaded
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            if let url = webView.url { onPageLoaded(url) }
        }
    }
}
