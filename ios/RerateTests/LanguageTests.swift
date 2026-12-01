import Foundation
import Testing
@testable import Rerate

struct LanguageTests {
    @Test func russianOnlyForRussianSpeakers() {
        #expect(Language.pick(["ru-RU", "en-US"]) == .ru)
        #expect(Language.pick(["de-DE", "ru"]) == .ru) // the first language we have wins
        #expect(Language.pick(["en-GB", "ru-RU"]) == .en)
        #expect(Language.pick(["uk-UA"]) == .en)
        #expect(Language.pick(["ru_RU"]) == .ru)
        #expect(Language.pick([]) == .en)
    }

    @Test func pluralsInBothLanguages() {
        #expect(Words.ratings(1, in: .ru) == "1 оценка")
        #expect(Words.ratings(3, in: .ru) == "3 оценки")
        #expect(Words.ratings(11, in: .ru) == "11 оценок")
        #expect(Words.ratings(21, in: .ru) == "21 оценка")
        #expect(Words.parts(2, in: .ru) == "2 части")

        #expect(Words.ratings(1, in: .en) == "1 rating")
        #expect(Words.ratings(0, in: .en) == "0 ratings")
        #expect(Words.parts(2, in: .en) == "2 parts")
    }

    @Test func titlePhrasesInBothLanguages() {
        let titles = ["Dune", "Heat", "Alien"].map {
            RatedTitle(id: $0, title: $0, year: nil, rating: Rating(outOfTen: 8)!, imdbID: nil, letterboxdURI: nil, kind: .film, date: "")
        }
        #expect(Words.titlesPhrase(titles, in: .ru) == "«Dune», «Heat» и ещё 1")
        #expect(Words.titlesPhrase(titles, in: .en) == "“Dune”, “Heat” and 1 more")
        #expect(Words.titlesPhrase(Array(titles.prefix(2)), in: .en) == "“Dune” and “Heat”")
        #expect(tr("Готово", "Done", in: .en) == "Done")
    }

    /// Two localizations in the bundle are what makes iOS offer Settings → Rerate → Language.
    @Test func appShipsBothLanguages() {
        #expect(Set(Bundle.main.localizations).isSuperset(of: ["en", "ru"]))
    }
}
