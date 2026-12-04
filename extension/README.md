# Rerate for Chrome

**English** · [Русский](README.ru.md)

The same as the iPhone app, in a desktop browser. Works in Chrome 116+ and everything built on it: Edge, Brave, Arc. The same code runs in Safari on iPhone: that extension comes with the iOS app, see the [README](../README.md#turn-on-the-safari-extension).

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** → choose this folder (`extension`).
3. Click the ⇄ icon — a tab with the transfer opens.

The interface is in English or Russian: whichever of the two comes first in the browser’s languages. If neither is there, it’s English.

## How it differs from the iPhone app

- No separate sign-in: the extension uses the imdb.com sign-in the browser already has.
- Ratings are set through a background imdb.com tab, which closes by itself.
- You can just drag an export onto the window.

## Files

```
manifest.json       permissions and the entry point
_locales/           name and description for the store and menus, in English and Russian
background.js       clicking the icon opens app.html in a tab
app.html, app.css   the interface
src/
  main.js           app.html's entry point: the extension or the demo
  app.js            the steps and their state; mountApp() draws the card anywhere
  strings.js        every interface string, English and Russian side by side
  i18n.js           picks the language from the browser, t() and plurals
  readers.js        Letterboxd (ZIP/CSV) and IMDb (CSV) exports → one list
  rating.js         ★ × 2 ⇄ /10
  letterboxd.js     Letterboxd link → IMDb ID, the file for Letterboxd's import
  imdb.js           IMDb requests from an imdb.com tab, search, posters
  transfer.js       Letterboxd → IMDb: find → compare → rate
  platform.js       network and chrome.* in one place
  demo.js           simulated IMDb and Letterboxd for npm run demo
  lib/              csv, zip, a promise pool with retries, dom, the toast phrase

../ios/RerateSafari/  the manifest and popup for Safari; everything else comes from here
../userscript/        the userscript: the same code in one file, for imdb.com
```

## Development

From the repository root:

```
npm test        # unit tests, Node 22+
npm run demo    # the interface in a normal tab: http://localhost:5178
npm run site    # the website with this same card: http://localhost:5179
```

In demo mode IMDb and Letterboxd are simulated (the card shows a “demo” badge in its corner), so you can click through the whole interface without any accounts.
