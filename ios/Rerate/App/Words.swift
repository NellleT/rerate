import Foundation

/// Plurals and the little phrases the UI builds from data, in both languages.
enum Words {
    /// Russian forms: form(1, …) → one, form(3, …) → few, form(11, …) → many
    static func form(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let mod10 = n % 10
        let mod100 = n % 100
        if mod10 == 1 && mod100 != 11 { return one }
        if (2...4).contains(mod10) && !(12...14).contains(mod100) { return few }
        return many
    }

    /// count(5, ru: ("оценка", "оценки", "оценок"), en: ("rating", "ratings")) → "5 оценок" / "5 ratings"
    static func count(_ n: Int, ru: (String, String, String), en: (String, String), in language: Language = .current) -> String {
        let word = language == .ru ? form(n, ru.0, ru.1, ru.2) : (n == 1 ? en.0 : en.1)
        return "\(n.formatted()) \(word)"
    }

    static func ratings(_ n: Int, in language: Language = .current) -> String {
        count(n, ru: ("оценка", "оценки", "оценок"), en: ("rating", "ratings"), in: language)
    }

    static func parts(_ n: Int, in language: Language = .current) -> String {
        count(n, ru: ("часть", "части", "частей"), en: ("part", "parts"), in: language)
    }

    /// «Дюна», «Матрица» и ещё 410 · “Dune”, “The Matrix” and 410 more
    static func titlesPhrase(_ titles: [RatedTitle], in language: Language = .current) -> String {
        let names = titles.prefix(2).map { tr("«\($0.title)»", "“\($0.title)”", in: language) }
        let rest = titles.count - names.count
        if rest > 0 {
            let first = names.joined(separator: ", ")
            return tr("\(first) и ещё \(rest.formatted())", "\(first) and \(rest.formatted()) more", in: language)
        }
        return names.joined(separator: tr(" и ", " and ", in: language))
    }
}
