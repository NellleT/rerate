import Foundation

/// Russian plurals and the little phrases the UI builds from data.
enum Words {
    /// form(1, …) → one, form(3, …) → few, form(11, …) → many
    static func form(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let mod10 = n % 10
        let mod100 = n % 100
        if mod10 == 1 && mod100 != 11 { return one }
        if (2...4).contains(mod10) && !(12...14).contains(mod100) { return few }
        return many
    }

    /// plural(5, "оценка", "оценки", "оценок") → "5 оценок"
    static func plural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        "\(n.formatted()) \(form(n, one, few, many))"
    }

    static func ratings(_ n: Int) -> String {
        plural(n, "оценка", "оценки", "оценок")
    }

    /// «Дюна», «Матрица» и ещё 410
    static func titlesPhrase(_ titles: [RatedTitle]) -> String {
        let names = titles.prefix(2).map { "«\($0.title)»" }
        let rest = titles.count - names.count
        if rest > 0 { return "\(names.joined(separator: ", ")) и ещё \(rest.formatted())" }
        return names.joined(separator: " и ")
    }
}
