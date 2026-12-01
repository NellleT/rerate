import Foundation

/// Russian or English: whichever of the two comes first in the user's languages
/// (Settings → Rerate → Language counts too), English if neither is there.
/// The same rule as the web version (extension/src/i18n.js).
enum Language {
    case ru, en

    /// ["de-DE", "ru-RU", "en"] → .ru
    static func pick(_ preferred: [String]) -> Language {
        for tag in preferred {
            switch tag.lowercased().split(whereSeparator: { $0 == "-" || $0 == "_" }).first {
            case "ru": return .ru
            case "en": return .en
            default: continue
            }
        }
        return .en
    }

    /// Chosen once at launch. iOS restarts the app when its language is changed.
    static let current = pick(Locale.preferredLanguages)
}

/// The same text in both languages, side by side; the user reads one of them.
/// Like t() in the web version, minus the keys: with two languages the pair
/// reads better in place.
func tr(_ ru: String, _ en: String, in language: Language = .current) -> String {
    language == .ru ? ru : en
}
