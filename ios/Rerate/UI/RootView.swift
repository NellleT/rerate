import SwiftUI
import WebKit

/// The whole screen: background, the current step's card, the toast,
/// and the invisible IMDb web view that does the actual rating.
struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model

        ZStack(alignment: .bottom) {
            Palette.background.ignoresSafeArea()

            GeometryReader { geometry in
                ScrollView {
                    currentStep
                        .id(model.step)
                        .transition(.opacity.combined(with: .offset(y: 6)))
                        .padding(.horizontal, 16)
                        .padding(.top, 48)
                        .padding(.bottom, 120) // room for the toast
                        .frame(maxWidth: .infinity, minHeight: geometry.size.height)
                }
                .scrollBounceBehavior(.basedOnSize)
            }

            if let toast = model.toast {
                ToastView(toast: toast) { model.dismissToast() }
                    .padding(16)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }

            HiddenWebView(webView: model.imdb.webView)
                .frame(width: 1, height: 1)
                .opacity(0.01)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        .animation(.easeOut(duration: 0.22), value: model.step)
        .animation(.spring(duration: 0.35), value: model.toast)
        .sheet(isPresented: $model.isSignInPresented) {
            IMDbSignInSheet()
        }
    }

    @ViewBuilder private var currentStep: some View {
        switch model.step {
        case .direction:
            DirectionStep()
        case .file:
            FileStep()
        case .review:
            ReviewStep()
        case .finish:
            if model.direction == .toIMDb { TransferStep() } else { ExportStep() }
        }
    }
}

/// Puts an existing WKWebView into the SwiftUI tree.
struct HiddenWebView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
