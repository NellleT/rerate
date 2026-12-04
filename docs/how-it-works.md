# How the app works

**English** · [Русский](how-it-works.ru.md)

A walkthrough for people who write JS or Python and are opening Swift for the first time. Where it helps, the web equivalent sits alongside.

## The big picture

```mermaid
flowchart LR
    files[("ZIP / CSV<br>from Files")] --> reader[ExportReader]
    reader --> model[AppModel]
    model <--> ui[SwiftUI screens]

    model -- "Letterboxd → IMDb" --> engine[TransferEngine]
    engine --> resolver[LetterboxdResolver]
    resolver -- URLSession --> lb[("letterboxd.com")]
    resolver -. "no luck" .-> search[IMDbSearch]
    engine --> session[IMDbSession]
    session -- "WKWebView + fetch" --> imdb[("imdb.com<br>GraphQL")]

    model -- "IMDb → Letterboxd" --> csv[LetterboxdImportFile]
    csv --> share[("Files →<br>letterboxd.com/import")]
```

There are three layers, and dependencies only go downwards:

1. **UI** (`UI/`) — the screens. They only show state and call the model’s methods.
2. **AppModel** (`App/AppModel.swift`) — all the state and all the actions. Knows nothing about the screens.
3. **Logic and network** (`Model/`, `Import/`, `Services/`) — plain functions and types, no SwiftUI. These are what the tests check.

## File map

### App

| File | What it does |
|---|---|
| `RerateApp.swift` | The entry point (`@main`). Creates the `AppModel` and hands it to every screen through `.environment` — like a store provider in React. |
| `AppModel.swift` | State: the current step, direction, loaded file, progress, toast. Methods: `load(url)`, `startTransfer()`, `stopTransfer()`, `makeLetterboxdFiles()`. It’s marked `@Observable`, so SwiftUI redraws the screens whenever a property they read changes (roughly like `reactive()` in Vue, or MobX). |
| `Language.swift` | The interface language: Russian if it comes first of the two in the iPhone’s languages (or is picked in **Settings → Rerate → Language**), English otherwise. `tr("по-русски", "in English")` returns the right one of the two texts: both versions sit right in the screen’s code, side by side. |
| `Words.swift` | Plurals in both languages — “1 оценка, 3 оценки, 5 оценок”, “1 rating, 5 ratings” — and the toast phrase. |

### Model

| File | What it does |
|---|---|
| `RatedTitle.swift` | `RatedTitle` is one rating, wherever it came from: title, year, rating, IMDb ID or Letterboxd link, kind (film, TV show, other). `Rating` keeps the rating on IMDb’s 1–10 scale and can show it as stars: `Rating(stars: 3.5)` → 7, `starsText` → “★★★½”. An invalid rating (3.3 stars, 11 out of 10) can’t be created: the initializer returns `nil`. |

### Import

| File | What it does |
|---|---|
| `CSV.swift` | An RFC 4180 CSV parser: quotes, commas and line breaks inside fields, `""`. It walks Unicode scalars rather than characters: in Swift `"\r\n"` is a single character, and naive parsing breaks on it. |
| `ZipArchive.swift` | Minimal ZIP reading, exactly as much as Letterboxd’s export needs. It finds the archive’s directory at the end of the file and leaves decompression to the system `Compression` framework. No third-party libraries. |
| `ExportReader.swift` | Tells from the CSV headers whose export it is (`Const` + `Your Rating` — IMDb, `Letterboxd URI` + `Rating` — Letterboxd) and turns the rows into `[RatedTitle]`. From a ZIP it takes `ratings.csv` and skips the `deleted/` and `orphaned/` folders. Errors come back as `ReadError` with a message that can be shown to a person as is. |
| `LetterboxdImportFile.swift` | Builds the CSV for Letterboxd’s import: `imdbID,Title,Year,Rating`. TV shows carry only the IMDb ID, no title or year: otherwise Letterboxd, not knowing the ID, swaps in a film with a similar title. If the file goes over Letterboxd’s 1 MB limit, it’s split into parts, each with its own header. |

### Services

| File | What it does |
|---|---|
| `TransferEngine.swift` | The heart of the Letterboxd → IMDb transfer. Three phases: find the IMDb ID of every film → read the ratings already on IMDb → add the missing ones. Returns a `TransferReport`: what was moved, what matched, what was kept, what wasn’t found. |
| `LetterboxdResolver.swift` | Turns a `https://boxd.it/…` link into an IMDb ID. Every Letterboxd film page has an “IMDb” button: the page is read as a stream and cut off as soon as the link turns up. Found IDs are cached in `UserDefaults` (the equivalent of `localStorage`), so a second run doesn’t hit the network. |
| `IMDbSearch.swift` | IMDb’s public search suggestions (the dropdown under the site’s search box). Used in two places: the fallback when a Letterboxd page doesn’t open, and posters for the toast. A match only counts if the title is exactly the same and the year is within ±1. |
| `IMDbSession.swift` | The trickiest part, with its own section below. Keeps an invisible `WKWebView` with imdb.com open and sends GraphQL requests from inside that page. |
| `Retry.swift` | `withRetry` — retries with a 1 → 2 → 4 second pause, but only for temporary errors: 429, 5xx, a dropped connection. There’s no point retrying “you’re not signed in” or a 404. |

### UI

| File | What it does |
|---|---|
| `RootView.swift` | The whole screen: the background, the current step’s card, the toast at the bottom, and that invisible IMDb web view (1×1 pixel, so iOS treats the page as alive). |
| `Theme.swift` | The palette (light and dark) and button styles: the dark “Next”, the outlined “Stop”, the “Back” link. |
| `Components.swift` | Building blocks: `Card` with the step dots and the decorative band behind it, `Heading`, `Subtitle` (handles markdown links), `Note`, `Footer`, the square checkbox `OptionRow`, `ToastView` with posters. |
| `SafariExtensionSheet.swift` | How to turn on the Safari extension that comes with the app. |
| `Steps/DirectionStep.swift` | Step 1: which way the ratings go. |
| `Steps/FileStep.swift` | Step 2: picking the file in the system Files window (`.fileImporter`). |
| `Steps/ReviewStep.swift` | Step 3: the list “title · ★★★½ → 7”, checkboxes. |
| `Steps/TransferStep.swift` | Step 4 for Letterboxd → IMDb: progress, “sign in to IMDb”, errors, the final report with expandable lists. |
| `Steps/ExportStep.swift` | Step 4 for IMDb → Letterboxd: the ready files and a “Save” button (the system Share sheet). |
| `IMDbSignInSheet.swift` | imdb.com’s sign-in page in a sheet. Notices by itself when sign-in is done and carries on with the transfer. |

### Tests (`ios/RerateTests/`)

`ImportTests.swift` checks parsing of CSV, ZIP and both exports, and the Letterboxd import file. `TransferTests.swift` checks the transfer engine against fake IMDb and Letterboxd: what gets skipped, what gets retried, what happens when the sign-in is lost and on cancel. `LanguageTests.swift` checks the language choice, plurals and that the app ships both languages. No network is involved. They use Swift Testing (`@Test`, `#expect`) — Jest-like in spirit.

## How a Letterboxd → IMDb transfer goes

1. **Picking the file.** `FileStep` opens the system Files window. The chosen file goes to `AppModel.load(url)`, which parses it in the background (`Task.detached`) so the interface doesn’t freeze on a big archive: `ExportReader` → `ZipArchive` → `CSV` → `[RatedTitle]`. If you picked the “wrong” site’s export, the model flips the direction itself and shows a toast.

2. **“Move ratings”.** `ReviewStep` calls `AppModel.startTransfer()`. The model starts a `Task` (something like a promise you can cancel) and first checks the sign-in: `IMDbSession.checkSignedIn()`. If you aren’t signed in, “Sign in to IMDb” appears, and after signing in the transfer starts over.

3. **Phase 1, finding IDs.** `TransferEngine` runs `LetterboxdResolver` over every film, four at a time. That’s `withThrowingTaskGroup` — essentially a promise pool: start four, and as soon as one finishes, start the next. If two Letterboxd films point to the same IMDb ID, the one further down the file wins.

4. **Phase 2, comparing.** The current IMDb ratings are read in batches of 25. Identical ones go to “Already matched”, different ones to “Kept” if the checkbox is on.

5. **Phase 3, rating.** The rest are set two at a time with a short pause, so IMDb doesn’t get annoyed. Temporary errors are retried through `withRetry`. If IMDb answers “you’re not signed in”, the whole transfer stops: there’s no point getting the same error for every remaining film.

6. **The report.** `TransferReport` reaches the model, `TransferStep` draws the summary, and the toast shows a couple of titles and three posters.

The “Stop” button simply cancels the `Task`. The engine notices the cancellation between steps (`Task.checkCancellation()`) and returns what it got done, marked `stopped`. Running it again is safe: everything already on IMDb lands in “Already matched”.

## Why IMDb goes through a web view

IMDb has no API for setting ratings and no import. The site does it with the `rateTitle` GraphQL mutation on `api.graphql.imdb.com`, and authentication rides on the browser’s cookies.

Repeating that from `URLSession` with copied cookies is unreliable: IMDb has bot protection that looks at more than cookies. So the app does what the site itself does:

```
IMDbSignInSheet                        IMDbSession
WKWebView with the sign-in page        invisible WKWebView with imdb.com
        │                                        │
        └───── shared cookie store (.default) ───┘
                                                 │
                   callAsyncJavaScript: fetch('https://api.graphql.imdb.com/', …)
                                                 │
                      the request leaves an imdb.com page, with your cookies
```

- Signing in happens on the real imdb.com page in a `WKWebView`. Only IMDb sees the password; the app ends up with cookies, which live in the shared `WKWebsiteDataStore.default()` store and survive restarts.
- `IMDbSession` keeps a second, invisible `WKWebView` with imdb.com’s home page and uses `callAsyncJavaScript` to run a small piece of JS with `fetch` inside it. To IMDb this is no different from pressing the Rate button.
- The JS runs in a separate “world” (`.defaultClient`): same page, same origin, same cookies, but the site’s own scripts can’t see it or get in its way. It’s the equivalent of a content script in extensions.
- `IMDbSession.interpret` parses the answer into data or one of the `IMDbError` errors (`signedOut`, `busy`, `network`, `rejected`).

If IMDb ever changes the request, the fix goes in `IMDbSession.swift`: the `rateMutation`, `myRatingsQuery` and `fetchScript` strings. The easiest way to see the new format: open imdb.com on a computer, DevTools → Network, rate anything, and find the request to `graphql`.

## Swift in a nutshell, if you come from JS

| Swift | Roughly in JS |
|---|---|
| `async` / `await` | the same |
| `Task { … }` | a running promise you can cancel (`task.cancel()`) |
| `withThrowingTaskGroup` | `Promise.all` with a concurrency limit |
| `actor` | an object code talks to strictly one at a time: two requests can’t corrupt a cache at once |
| `@MainActor` | “this code runs on the main thread” — where the interface lives |
| `@Observable` | a reactive store |
| `struct` | a value, copied on assignment (as if JS objects were always cloned) |
| `String?` | `string \| null`, except the compiler won’t let you forget the `null` |
| `guard … else { return }` | an early exit: `if (!…) return` |
| `#expect(…)` | `expect(…)` from Jest |
