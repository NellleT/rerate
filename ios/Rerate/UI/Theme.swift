import SwiftUI
import UIKit

/// Same palette as the Chrome extension: lavender-grey background, white card,
/// near-black buttons. Every color has a dark-mode twin.
enum Palette {
    static let background = Color(light: 0xF1F3FA, dark: 0x0E0F14)
    static let band = Color(light: 0xE4E6F1, dark: 0x15161E)
    static let card = Color(light: 0xFFFFFF, dark: 0x1A1B24)
    static let text = Color(light: 0x14141F, dark: 0xECECF3)
    static let muted = Color(light: 0x3E404D, dark: 0xB3B5C3)
    static let faint = Color(light: 0x8A8C9D, dark: 0x7D7F91)
    static let line = Color(light: 0xECEDF3, dark: 0x272834)
    static let control = Color(light: 0xC8CAD8, dark: 0x4A4C5D)
    static let accent = Color(light: 0x1B1A2A, dark: 0xECECF3)
    static let onAccent = Color(light: 0xFFFFFF, dark: 0x14141C)
    static let link = Color(light: 0x4338CA, dark: 0xA7A1FF)
    static let danger = Color(light: 0xC0392B, dark: 0xFF8A7A)
    static let wash = Color(light: 0xF6F7FB, dark: 0x20212B)
    static let shadow = Color(red: 32 / 255, green: 36 / 255, blue: 84 / 255).opacity(0.13)
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            UIColor(hex: traits.userInterfaceStyle == .dark ? dark : light)
        })
    }
}

private extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}

// MARK: - Buttons

/// The dark "Далее" button.
struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(Palette.onAccent)
            .padding(.horizontal, 24)
            .frame(minWidth: 96, minHeight: 46)
            .background(Palette.accent, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            .opacity(isEnabled ? (configuration.isPressed ? 0.85 : 1) : 0.3)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Outlined button, used for "Остановить".
struct GhostButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(Palette.text)
            .padding(.horizontal, 22)
            .frame(minHeight: 46)
            .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous).strokeBorder(Palette.control, lineWidth: 1.5))
            .opacity(isEnabled ? (configuration.isPressed ? 0.6 : 1) : 0.4)
    }
}

/// Underlined text link: "Назад", "Как это работает".
struct LinkButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 14, weight: .semibold))
            .underline()
            .foregroundStyle(Palette.link)
            .opacity(configuration.isPressed ? 0.55 : 1)
    }
}
