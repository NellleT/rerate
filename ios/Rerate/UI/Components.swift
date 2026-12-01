import SwiftUI

/// The white card every step lives in, with the step dots on top and a pale
/// vertical band peeking out behind it (the decoration from the reference design).
struct Card<Content: View>: View {
    let step: Int
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            StepDots(current: step)
                .padding(.bottom, 20)
            content
        }
        .padding(.horizontal, 28)
        .padding(.top, 36)
        .padding(.bottom, 30)
        .frame(maxWidth: 420, alignment: .leading)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .shadow(color: Palette.shadow, radius: 24, y: 16)
        .background {
            GeometryReader { geometry in
                Rectangle()
                    .fill(Palette.band)
                    .frame(width: min(130, geometry.size.width * 0.32), height: geometry.size.height + 200)
                    .offset(x: geometry.size.width * 0.56, y: -100)
            }
        }
    }
}

/// ▬ • • • — which of the four steps we're on.
struct StepDots: View {
    let current: Int
    var total = 4

    var body: some View {
        HStack(spacing: 4) {
            ForEach(1...total, id: \.self) { index in
                Capsule()
                    .fill(index == current ? Palette.accent : Palette.control)
                    .frame(width: index == current ? 14 : 4, height: 4)
            }
        }
        .animation(.easeOut(duration: 0.25), value: current)
        .accessibilityHidden(true)
    }
}

struct Heading: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(.system(size: 19, weight: .bold))
            .foregroundStyle(Palette.text)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.bottom, 10)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Grey text under the heading. Supports [markdown links](https://…).
struct Subtitle: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text((try? AttributedString(markdown: text)) ?? AttributedString(text))
            .font(.system(size: 14))
            .foregroundStyle(Palette.muted)
            .tint(Palette.link)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.bottom, 20)
    }
}

/// A soft grey box for side notes.
struct Note: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(.system(size: 13))
            .foregroundStyle(Palette.muted)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.wash, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
    }
}

/// Link on the left, main button on the right.
struct Footer<Leading: View, Trailing: View>: View {
    @ViewBuilder let leading: Leading
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack {
            leading
            Spacer(minLength: 16)
            trailing
        }
        .padding(.top, 30)
    }
}

/// A rounded square that turns dark with a check mark when on.
struct CheckBox: View {
    let isOn: Bool

    var body: some View {
        RoundedRectangle(cornerRadius: 6, style: .continuous)
            .fill(isOn ? Palette.accent : Palette.card)
            .overlay {
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .strokeBorder(isOn ? Palette.accent : Palette.control, lineWidth: 1.5)
            }
            .overlay {
                Image(systemName: "checkmark")
                    .font(.system(size: 11, weight: .heavy))
                    .foregroundStyle(Palette.onAccent)
                    .opacity(isOn ? 1 : 0)
            }
            .frame(width: 22, height: 22)
            .animation(.easeOut(duration: 0.15), value: isOn)
    }
}

/// "☑ Фильмы 380" — used both for radio choices and for checkboxes.
struct OptionRow: View {
    let title: String
    var count: Int?
    let isOn: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 11) {
                CheckBox(isOn: isOn)
                Text(title)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Palette.text)
                if let count {
                    Text(count.formatted())
                        .font(.system(size: 15))
                        .foregroundStyle(Palette.faint)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

/// The card in the bottom-right corner of the reference design.
struct ToastView: View {
    let toast: AppModel.Toast
    let onClose: () -> Void

    var body: some View {
        HStack(spacing: 14) {
            if !toast.posters.isEmpty {
                HStack(spacing: -10) {
                    ForEach(toast.posters, id: \.self) { url in
                        AsyncImage(url: url) { image in
                            image.resizable().scaledToFill()
                        } placeholder: {
                            Palette.wash
                        }
                        .frame(width: 42, height: 42)
                        .clipShape(Circle())
                        .overlay(Circle().stroke(Palette.card, lineWidth: 2))
                    }
                }
            }

            Text(toast.text)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Palette.text)
                .frame(maxWidth: .infinity, alignment: .leading)

            Button(action: onClose) {
                Image(systemName: "xmark")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(Palette.text)
                    .frame(width: 30, height: 30)
                    .background(Palette.wash, in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(tr("Закрыть", "Close"))
        }
        .padding(.leading, 18)
        .padding(.trailing, 14)
        .padding(.vertical, 14)
        .frame(maxWidth: 420)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .shadow(color: Palette.shadow, radius: 20, y: 10)
    }
}
