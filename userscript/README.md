# Rerate as a userscript

**English** · [Русский](README.ru.md)

The same interface and logic as the [extension](../extension/README.md), in a single file for a userscript manager: [Userscripts](https://github.com/quoid/userscripts) in Safari on iPhone, Tampermonkey or Violentmonkey on a computer. How to install it is in the [README](../README.md#the-easiest-way-the-website-and-a-userscript-for-safari).

## How it differs from the extension

- The script runs right on imdb.com, so ratings are set with a request from that same page, with no background tab.
- Letterboxd and IMDb search are other sites, so the script reaches them through the manager’s `GM.xmlHttpRequest` (CORS doesn’t apply to it).
- The interface opens from the ⇄ button in the page’s corner or at `imdb.com/#rerate`, and is drawn over the site in a shadow DOM: IMDb’s styles don’t break the card, and the card’s styles don’t touch IMDb.
- The “Letterboxd link → IMDb ID” cache is kept with `GM.setValue`.

## Files

```
src/
  main.js          the ⇄ button, the card over the page, opening from #rerate
  platform.js      network through GM.xmlHttpRequest, storage, hint texts
  userscript.css   only what extension/app.css doesn't have
rerate.user.js     the built file — the one people install. Don't edit it by hand
```

Everything else (`app.js`, `app.css`, reading exports, the transfer) comes from `extension/` unchanged.

## Build

```
npm run build:userscript
```

`tools/build-userscript.js` joins `src/main.js` and everything it imports into one `rerate.user.js`, with the CSS inlined as a string. No third-party dependencies. `npm test` fails if `rerate.user.js` wasn’t rebuilt after a change in `src/` or `extension/`, so it can’t be forgotten.

The script’s version comes from `extension/manifest.json`: managers only update a script when its version goes up.
