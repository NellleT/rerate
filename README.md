<div align="center">

# Rerate

Moves film and TV ratings between Letterboxd and IMDb.<br>
The easiest way is a userscript for Safari on iPhone: a couple of minutes to set up, no computer needed, and easy to share.<br>
There’s also an iPhone app, a Safari extension and a Chrome extension.

`★★★½ → 7` &nbsp;·&nbsp; `7 → ★★★½`

**[nelllet.github.io/rerate](https://nelllet.github.io/rerate/)** — the website: IMDb → Letterboxd right in the browser, the userscript, and a [guide](https://nelllet.github.io/rerate/guide.html)

**English** · [Русский](README.ru.md)

![Swift](https://img.shields.io/badge/swift-C8461F?style=for-the-badge&logo=swift&logoColor=white)
![SwiftUI](https://img.shields.io/badge/swiftui-9A4A22?style=for-the-badge&logo=swift&logoColor=white)
![WebKit](https://img.shields.io/badge/webkit-B5631F?style=for-the-badge&logo=safari&logoColor=white)
![iOS 17+](https://img.shields.io/badge/ios_17%2B-A6761E?style=for-the-badge&logo=apple&logoColor=white)
![JavaScript](https://img.shields.io/badge/javascript-C8461F?style=for-the-badge&logo=javascript&logoColor=white)
![Chrome](https://img.shields.io/badge/chrome-9A4A22?style=for-the-badge&logo=googlechrome&logoColor=white)
![Git](https://img.shields.io/badge/git-6E2A1C?style=for-the-badge&logo=git&logoColor=white)

</div>

---

A Letterboxd rating times two is the IMDb rating; back the other way, it’s halved. Half stars land exactly on the odd numbers, so nothing gets rounded or lost.

IMDb has no import and no public API for writing ratings, so in that direction ratings are set “by hand”: with the same request the Rate button on the site sends, from your own account. Letterboxd is simpler: it has its own CSV import, and Rerate just prepares the right file.

The interface is in English or Russian: whichever of the two comes first in your phone’s or browser’s languages, English if neither does. On iPhone you can also pick it per app: **Settings → Rerate → Language**.

## The easiest way: the website and a userscript for Safari

**IMDb → Letterboxd** needs nothing installed: open [nelllet.github.io/rerate](https://nelllet.github.io/rerate/), upload your IMDb export and get a file for Letterboxd’s import. Step by step in the [guide](https://nelllet.github.io/rerate/guide.html).

**Letterboxd → IMDb** works through a userscript on imdb.com. No computer, no Xcode, no Apple ID: just a free app from the App Store. To share it with a friend, send them the website — it has the same steps, with buttons.

1. Install the free **[Userscripts](https://github.com/quoid/userscripts)** app from the App Store and open it once. If it asks for a folder for scripts, any folder will do.
2. Go to **Settings → Apps → Safari → Extensions → Userscripts** (on iOS 17: **Settings → Safari → Extensions**), turn it on, and set **Other Websites** to **Allow**.
3. Open [rerate.user.js](https://raw.githubusercontent.com/NellleT/rerate/main/userscript/rerate.user.js) in Safari, tap **“aA”** or **⧉** in the address bar → **Userscripts** → **Install**.
4. Open [imdb.com](https://www.imdb.com/): a **⇄** button shows up in the bottom right corner. Or go straight to [imdb.com/#rerate](https://www.imdb.com/#rerate).

From there it works like the app, except it uses the IMDb sign-in you already have in Safari (signing in with Google works too). Stay on the tab while ratings are moving. The file for Letterboxd is saved with Share → Save to Files. To update the script, open the link from step 3 again.

On a computer, the same file installs in Tampermonkey or Violentmonkey.

## Install the app on iPhone

A free Apple ID and Xcode 16 or later are enough.

1. Open `ios/Rerate.xcodeproj` in Xcode.
2. **Xcode → Settings → Accounts → +** and sign in with your Apple ID.
3. On the left, select the **Rerate** project, the **Rerate** target and the **Signing & Capabilities** tab. Under **Team**, choose “your name (Personal Team)”.
   If Xcode says the Bundle Identifier is taken, replace `io.github.nelllet.rerate` with one of your own, for example `com.yourname.rerate`.
4. Connect your iPhone with a cable. On the phone, turn on **Settings → Privacy & Security → Developer Mode** (it appears after the first connection to Xcode) and restart.
5. Pick your iPhone in the device list at the top of the Xcode window and press **⌘R**.
6. On first launch iOS asks you to trust the developer: **Settings → General → VPN & Device Management**, choose your Apple ID and tap Trust.

If Xcode complains about signing the **RerateSafari** target, choose the same Team for it. Its Bundle Identifier has to start with the app’s: `io.github.nelllet.rerate.safari`, or for example `com.yourname.rerate.safari`.

With a free account the signature lasts 7 days. After that the app won’t open: connect the phone and press ⌘R again. Your data and IMDb sign-in are kept.

## Turn on the Safari extension

The extension comes with the app, there’s nothing else to download. It does the same thing, right in Safari and with the IMDb account you’re already signed in to there (so signing in with Google works too).

1. **Settings → Apps → Safari → Extensions** (on iOS 17: **Settings → Safari → Extensions**) → **Rerate**: turn it on.
2. In the same place, under Permissions, set **Other Websites** to **Allow**. You can also do it later: the extension asks for access to imdb.com and letterboxd.com before moving ratings.
3. In Safari, tap **“aA”** or **⧉** in the address bar → **Rerate**. It opens in a new tab.

Stay on the Rerate tab while ratings are moving: an IMDb tab opens in the background to set them. The file for Letterboxd is saved with Share → Save to Files.

## Move your ratings

**Letterboxd → IMDb**

1. In Safari, open letterboxd.com → **Settings → Data → Export your data**. The ZIP is saved to Files.
2. In Rerate, choose “From Letterboxd to IMDb”, pick that ZIP, check the list and tap “Move ratings”.
3. The first time, the app asks you to sign in to IMDb. It’s the regular imdb.com sign-in page inside the app, and your password goes straight to the site. Signing in with Google won’t work there (Google blocks browsers built into apps): use your IMDb email, Amazon or Apple.

“Don’t overwrite IMDb ratings” is on by default: if a film on IMDb already has a different rating, it’s left alone. You can stop at any time, and running it again skips everything that already matches.

**IMDb → Letterboxd**

1. On imdb.com, open **Your ratings → Export**. When the file shows up under **Exports**, download the CSV.
2. In Rerate, choose “From IMDb to Letterboxd”, pick the CSV and tap “Save file”.
3. Upload it at [letterboxd.com/import](https://letterboxd.com/import/). Letterboxd matches films exactly by IMDb ID and shows a preview before saving.

## How it works

A detailed walkthrough with a file map and a diagram is in [docs/how-it-works.md](docs/how-it-works.md) (in Russian). In short:

```
ios/Rerate/
├── App/         entry point and AppModel — all of the app's state; language and plurals
├── Model/       RatedTitle and Rating (★ × 2 ⇄ /10)
├── Import/      reading exports: CSV, ZIP, the file for Letterboxd's import
├── Services/    network: Letterboxd, IMDb search, the IMDb session, the transfer engine
└── UI/          SwiftUI screens, one file per step
```

No third-party libraries: ZIP is unpacked by the system Compression framework, networking is URLSession and WebKit.

## Good to know

- The request that sets ratings is IMDb’s internal website API. Its format was checked against imdb.com’s code in November 2026. If IMDb changes it, only the “Adding ratings” step stops working, and there’s one place to fix: `Services/IMDbSession.swift`.
- Letterboxd has films and miniseries, but far from every long-running TV show. TV shows go to Letterboxd by IMDb ID only, so it skips the ones it doesn’t have instead of matching a film with a similar title. Episodes and games from IMDb aren’t moved at all.
- Keep the app on screen while ratings are moving: iOS pauses apps in the background.
- An import on Letterboxd can’t be undone, so it’s worth scrolling through the preview there.

## Chrome extension

The same thing for a computer lives in [`extension/`](extension/README.md): load it with “Load unpacked”, and it works with the accounts you’re already signed in to in the browser.

The Safari extension is the same code. The `RerateSafari` target in the Xcode project copies the files from `extension/` as they are; only `ios/RerateSafari/` is its own: the manifest (with a popup instead of a toolbar click, since iPhone has no toolbar icon) and an empty handler Safari needs to load the extension.

The userscript is the same code too, bundled into one file: [`userscript/`](userscript/README.md). It runs right on imdb.com, so it doesn’t need a background IMDb tab, and it reads Letterboxd through the userscript manager’s `GM.xmlHttpRequest`.

Every string of the web interface lives in `extension/src/strings.js`, Russian and English side by side; in the app each text is `tr("по-русски", "in English")` right where it’s shown.

## Tests

In Xcode, **⌘U**. For the extension, the userscript and the website, `npm test` at the repository root (Node 22+). GitHub Actions runs both on every push.

The website lives in `site/` and takes the card and the userscript from `extension/` and `userscript/` when it’s built. `npm run site` builds it into `_site/` and serves it at http://localhost:5179. After a push to `main`, GitHub Actions builds the site and publishes it to the `gh-pages` branch, which GitHub Pages serves.
