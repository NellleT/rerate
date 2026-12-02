// Every string the user reads, in Russian and English side by side.
// t() fills in `{name}`; an entry with plural forms is picked by `n`
// (Russian: one / few / many / other, English: one / other).

export const STRINGS = {
  // ── Common ───────────────────────────────────────────
  next: { ru: 'Далее', en: 'Next' },
  back: { ru: 'Назад', en: 'Back' },
  retry: { ru: 'Повторить', en: 'Try again' },
  startOver: { ru: 'Начать заново', en: 'Start over' },
  close: { ru: 'Закрыть', en: 'Close' },
  openImdb: { ru: 'Открыть IMDb', en: 'Open IMDb' },
  ratings: {
    ru: { one: '{n} оценка', few: '{n} оценки', many: '{n} оценок', other: '{n} оценки' },
    en: { one: '{n} rating', other: '{n} ratings' },
  },

  // ── 1. Direction ─────────────────────────────────────
  'direction.title': { ru: 'Куда переносим оценки?', en: 'Where should your ratings go?' },
  'direction.sub': {
    // \u00a0 keeps "★★★½ on Letterboxd" and "7 on IMDb" from breaking across lines.
    ru: 'Оценки пересчитаются сами: ★★★½\u00a0на\u00a0Letterboxd — это 7\u00a0на\u00a0IMDb.',
    en: 'Ratings convert on their own: ★★★½\u00a0on\u00a0Letterboxd is a 7\u00a0on\u00a0IMDb.',
  },
  'direction.toImdb': { ru: 'Из Letterboxd в IMDb', en: 'From Letterboxd to IMDb' },
  'direction.toLetterboxd': { ru: 'Из IMDb в Letterboxd', en: 'From IMDb to Letterboxd' },
  'direction.showHow': { ru: 'Как это работает', en: 'How it works' },
  'direction.hideHow': { ru: 'Скрыть', en: 'Hide' },
  'direction.how': {
    ru: 'Всё происходит в этом браузере, пароли не нужны. На IMDb оценки ставятся от аккаунта, в который вы уже вошли, а в Letterboxd попадают через их штатный импорт CSV.',
    en: 'Everything happens in this browser, no passwords needed. On IMDb, ratings are set from the account you’re already signed in to; Letterboxd gets them through its own CSV import.',
  },

  // ── 2. File ──────────────────────────────────────────
  'file.title.letterboxd': { ru: 'Загрузите экспорт Letterboxd', en: 'Upload your Letterboxd export' },
  'file.title.imdb': { ru: 'Загрузите экспорт IMDb', en: 'Upload your IMDb export' },
  'file.howto.letterboxd': {
    ru: 'На Letterboxd откройте {link} и нажмите Export your data. Подойдёт весь ZIP или ratings.csv из него.',
    en: 'On Letterboxd, open {link} and choose Export your data. The whole ZIP works, or just ratings.csv from it.',
  },
  'file.howto.imdb': {
    ru: 'На IMDb откройте {link} и нажмите Export. Готовый CSV появится в разделе Exports.',
    en: 'On IMDb, open {link} and choose Export. The CSV shows up under Exports when it’s ready.',
  },
  'file.reading': { ru: 'Читаем файл…', en: 'Reading the file…' },
  'file.chooseOther': { ru: 'выбрать другой файл', en: 'choose another file' },
  'file.pick': { ru: 'Выбрать файл', en: 'Choose a file' },
  'file.pick.zipCsv': { ru: 'ZIP или CSV из Файлов', en: 'ZIP or CSV from Files' },
  'file.pick.csv': { ru: 'CSV из Файлов', en: 'CSV from Files' },
  'file.drop': { ru: 'Перетащите файл сюда', en: 'Drop the file here' },
  'file.drop.zipCsv': { ru: 'или нажмите, чтобы выбрать ZIP или CSV', en: 'or click to choose a ZIP or CSV' },
  'file.drop.csv': { ru: 'или нажмите, чтобы выбрать CSV', en: 'or click to choose a CSV' },
  'file.empty': { ru: 'В файле не нашлось ни одной оценки.', en: 'There are no ratings in this file.' },
  'file.unreadable': { ru: 'Не удалось прочитать файл.', en: 'Couldn’t read the file.' },
  'file.switched.imdb': {
    ru: 'Это экспорт IMDb — переключили направление: из IMDb в Letterboxd.',
    en: 'That’s an IMDb export, so the direction is now IMDb → Letterboxd.',
  },
  'file.switched.letterboxd': {
    ru: 'Это экспорт Letterboxd — переключили направление: из Letterboxd в IMDb.',
    en: 'That’s a Letterboxd export, so the direction is now Letterboxd → IMDb.',
  },

  // Reading exports (readers.js)
  'read.badZip': {
    ru: 'Не удалось открыть архив. Попробуйте загрузить ratings.csv из него.',
    en: 'Couldn’t open the archive. Try uploading ratings.csv from it instead.',
  },
  'read.noRatingsCsv': {
    ru: 'В архиве нет ratings.csv — это точно экспорт Letterboxd?',
    en: 'There’s no ratings.csv in this archive. Is it really a Letterboxd export?',
  },
  'read.imdbList': {
    ru: 'В этом списке IMDb нет ваших оценок. Нужен экспорт со страницы Your ratings.',
    en: 'This IMDb list has none of your ratings. Export from the Your ratings page instead.',
  },
  'read.letterboxdNoRatings': {
    ru: 'В этом файле нет оценок. Нужен ratings.csv или весь ZIP-архив экспорта.',
    en: 'This file has no ratings. Use ratings.csv or the whole export ZIP.',
  },
  'read.unknown': { ru: 'Не похоже на экспорт Letterboxd или IMDb.', en: 'This doesn’t look like a Letterboxd or IMDb export.' },

  // ── 3. Review ────────────────────────────────────────
  'review.title': {
    ru: {
      one: '{n} оценка готова к переносу',
      few: '{n} оценки готовы к переносу',
      many: '{n} оценок готовы к переносу',
      other: '{n} оценки готовы к переносу',
    },
    en: { one: '{n} rating ready to move', other: '{n} ratings ready to move' },
  },
  'review.nothing': { ru: 'Нечего переносить', en: 'Nothing to move' },
  'review.sub.toImdb': { ru: 'Каждая оценка умножается на 2: ★★★½ → 7.', en: 'Every rating is doubled: ★★★½ → 7.' },
  'review.sub.toLetterboxd': { ru: 'Каждая оценка делится на 2: 7 → ★★★½.', en: 'Every rating is halved: 7 → ★★★½.' },
  'review.keepExisting': { ru: 'Не перезаписывать оценки IMDb', en: 'Don’t overwrite IMDb ratings' },
  'review.films': { ru: 'Фильмы', en: 'Films' },
  'review.series': { ru: 'Сериалы', en: 'TV shows' },
  'review.seriesHint': {
    ru: 'Letterboxd знает не все сериалы — ненайденные он покажет при импорте.',
    en: 'Letterboxd doesn’t have every TV show; it lists the ones it can’t find during import.',
  },
  'review.otherHint': {
    ru: 'Эпизоды и игры пропустим: на Letterboxd их нет ({n}).',
    en: 'Episodes and games are skipped: Letterboxd doesn’t have them ({n}).',
  },
  'review.more': { ru: 'и ещё {n}', en: 'and {n} more' },
  'review.transfer': { ru: 'Перенести', en: 'Move ratings' },
  'review.save': { ru: 'Сохранить файл', en: 'Save file' },
  'review.download': { ru: 'Скачать файл', en: 'Download file' },

  // ── 4a. Letterboxd → IMDb ────────────────────────────
  'transfer.title': { ru: 'Переносим на IMDb', en: 'Moving to IMDb' },
  'transfer.count': { ru: '{done} из {total}', en: '{done} of {total}' },
  'transfer.stop': { ru: 'Остановить', en: 'Stop' },
  'transfer.stopping': { ru: 'Останавливаем…', en: 'Stopping…' },
  'phase.auth': { ru: 'Проверяем вход в IMDb…', en: 'Checking your IMDb sign-in…' },
  'phase.resolve': { ru: 'Ищем фильмы на IMDb', en: 'Finding films on IMDb' },
  'phase.check': { ru: 'Сверяем с оценками, которые уже есть на IMDb', en: 'Comparing with ratings already on IMDb' },
  'phase.rate': { ru: 'Ставим оценки', en: 'Adding ratings' },

  // Hints a platform may replace with its own
  'hint.transfer': {
    ru: 'В фоне откроется вкладка IMDb — через неё ставятся оценки. Она закроется сама, а эту страницу пока не закрывайте.',
    en: 'An IMDb tab opens in the background to set the ratings. It closes by itself; keep this page open until then.',
  },
  'hint.transfer.page': {
    ru: 'Оценки ставятся прямо с этой страницы. Пока идёт перенос, не закрывайте её и не уходите на другие вкладки.',
    en: 'Ratings are set right from this page. Keep it open and stay on this tab until it’s done.',
  },
  'hint.access': {
    ru: 'Откройте меню расширений справа от адресной строки и разрешите Rerate доступ к сайтам.',
    en: 'Open the extensions menu next to the address bar and let Rerate access the sites.',
  },
  'hint.access.safariTouch': {
    ru: 'В адресной строке Safari нажмите на значок «аА» или ⧉, выберите Rerate и разрешите доступ ко всем сайтам. Или: Настройки → Приложения → Safari → Расширения → Rerate → «Другие веб-сайты» → «Разрешить».',
    en: 'In Safari’s address bar, tap “aA” or ⧉, choose Rerate and allow it on all websites. Or go to Settings → Apps → Safari → Extensions → Rerate → Other Websites → Allow.',
  },
  'hint.access.safariMac': {
    ru: 'Нажмите на значок Rerate слева от адресной строки Safari и разрешите доступ ко всем сайтам.',
    en: 'Click the Rerate icon next to Safari’s address bar and allow it on all websites.',
  },
  'hint.access.userscripts': {
    ru: 'Userscripts не может открыть letterboxd.com. Разрешите ему все сайты: Настройки → Приложения → Safari → Расширения → Userscripts → «Другие веб-сайты» → «Разрешить».',
    en: 'Userscripts can’t reach letterboxd.com. Allow it on all websites: Settings → Apps → Safari → Extensions → Userscripts → Other Websites → Allow.',
  },
  'hint.access.manager': {
    ru: '{manager} не пускает скрипт на letterboxd.com. Разрешите ему этот сайт в настройках {manager} и нажмите «Повторить».',
    en: '{manager} is keeping the script off letterboxd.com. Allow that site in the {manager} settings, then press “Try again”.',
  },

  'access.title': { ru: 'Разрешите доступ к сайтам', en: 'Allow access to the sites' },
  'access.sub': {
    ru: 'Расширению нужны imdb.com и letterboxd.com: на первом оно ставит оценки, на втором ищет фильмы. Другие сайты оно не трогает.',
    en: 'Rerate needs imdb.com and letterboxd.com: it sets ratings on the first and looks up films on the second. It doesn’t touch any other site.',
  },
  'login.title': { ru: 'Войдите в IMDb', en: 'Sign in to IMDb' },
  'login.sub': {
    ru: 'Оценки ставятся от вашего аккаунта, поэтому нужен вход на imdb.com в {browser}. Войдите и нажмите «Повторить».',
    en: 'Ratings are set from your own account, so you need to be signed in to imdb.com in {browser}. Sign in, then press “Try again”.',
  },
  'login.thisBrowser': { ru: 'этом браузере', en: 'this browser' },
  'error.title': { ru: 'Не получилось', en: 'Something went wrong' },
  'error.hint': {
    ru: 'Уже перенесённое не потеряется: при повторе одинаковые оценки пропускаются.',
    en: 'Nothing already moved is lost: on retry, matching ratings are skipped.',
  },
  'error.unknown': { ru: 'Неизвестная ошибка.', en: 'Unknown error.' },

  'done.title': { ru: 'Готово', en: 'Done' },
  'done.stopped': { ru: 'Остановлено', en: 'Stopped' },
  'done.sub.stopped': {
    ru: 'Можно продолжить с того же места: одинаковые оценки пропустим.',
    en: 'You can pick up where you left off: matching ratings are skipped.',
  },
  'done.sub.problems': {
    ru: 'Почти всё на месте. Что не получилось — ниже: нажмите на название, чтобы оценить вручную.',
    en: 'Almost everything made it. The rest is below: open a title to rate it by hand.',
  },
  'done.sub.kept': {
    ru: 'Где на IMDb уже стояла другая оценка, её оставили — список ниже.',
    en: 'Where IMDb already had a different rating, it was kept. They’re listed below.',
  },
  'done.sub.ok': { ru: 'Все оценки на IMDb.', en: 'All your ratings are on IMDb.' },
  'done.rated': { ru: 'Перенесено', en: 'Moved' },
  'done.unchanged': { ru: 'Уже совпадали', en: 'Already matched' },
  'done.kept': { ru: 'Оставили как на IMDb', en: 'Kept as on IMDb' },
  'done.notFound': { ru: 'Не нашли на IMDb', en: 'Not found on IMDb' },
  'done.failed': { ru: 'Не удалось поставить', en: 'Couldn’t be set' },
  'done.continue': { ru: 'Продолжить', en: 'Continue' },

  // IMDb (imdb.js)
  'imdb.network': { ru: 'IMDb не отвечает. Проверьте подключение к интернету.', en: 'IMDb isn’t responding. Check your internet connection.' },
  'imdb.auth': { ru: 'Нужно войти в IMDb.', en: 'You need to sign in to IMDb.' },
  'imdb.busy': { ru: 'IMDb временно ограничил запросы (HTTP {status}).', en: 'IMDb is limiting requests for now (HTTP {status}).' },
  'imdb.unexpected': { ru: 'Неожиданный ответ IMDb (HTTP {status}).', en: 'Unexpected response from IMDb (HTTP {status}).' },
  'imdb.slow': { ru: 'IMDb слишком долго открывается.', en: 'IMDb is taking too long to open.' },
  'imdb.tabClosed': { ru: 'Вкладку IMDb закрыли.', en: 'The IMDb tab was closed.' },
  'imdb.noTab': { ru: 'Не удалось открыть вкладку IMDb.', en: 'Couldn’t open an IMDb tab.' },
  'imdb.rejected': { ru: 'IMDb не принял оценку.', en: 'IMDb didn’t accept the rating.' },

  // ── 4b. IMDb → Letterboxd ────────────────────────────
  'export.title.one': { ru: 'Файл готов', en: 'Your file is ready' },
  'export.title.many': { ru: 'Файлы готовы', en: 'Your files are ready' },
  'export.sub.one': {
    ru: 'Загрузите его на странице импорта Letterboxd. Перед сохранением там будет видно, что нашлось.',
    en: 'Upload it on Letterboxd’s import page. You’ll see what matched before anything is saved.',
  },
  'export.sub.many': {
    ru: 'У Letterboxd лимит 1 МБ на файл, поэтому получилось {parts}. Загрузите их по очереди на странице импорта.',
    en: 'Letterboxd takes files up to 1 MB, so this is split into {parts}. Upload them one at a time on the import page.',
  },
  parts: {
    ru: { one: '{n} часть', few: '{n} части', many: '{n} частей', other: '{n} части' },
    en: { one: '{n} part', other: '{n} parts' },
  },
  'export.save': { ru: 'Сохранить', en: 'Save' },
  'export.download': { ru: 'Скачать', en: 'Download' },
  'export.openImport': { ru: 'Открыть импорт', en: 'Open import' },

  // ── Toast ────────────────────────────────────────────
  'toast.onImdb': { ru: '{titles} — оценки уже на IMDb.', en: '{titles} — now rated on IMDb.' },
  'toast.fileReady': { ru: '{titles} — файл для Letterboxd готов.', en: '{titles} — ready for Letterboxd.' },
  'titles.quote': { ru: '«{title}»', en: '“{title}”' },
  'titles.two': { ru: '{a} и {b}', en: '{a} and {b}' },
  'titles.more': { ru: '{a}, {b} и ещё {n}', en: '{a}, {b} and {n} more' },

  // ── The website (site/web.js) ────────────────────────
  'web.title': { ru: 'Это делается на imdb.com', en: 'This part happens on imdb.com' },
  'web.sub': {
    ru: 'Сайт не может ставить оценки на IMDb: открытого API для этого нет. Их ставит юзерскрипт прямо на imdb.com, от вашего аккаунта, — с той же карточкой, что здесь. Поставить его — пара минут.',
    en: 'A website can’t add ratings to IMDb: there’s no public API for it. A userscript does it right on imdb.com, from your account, with the same card as here. Installing it takes a couple of minutes.',
  },
  'web.hint': { ru: 'Уже поставили? Откройте {link} и нажмите ⇄.', en: 'Already installed? Open {link} and tap ⇄.' },
  'web.install': { ru: 'Как поставить', en: 'How to install' },

  // ── Outside the card ─────────────────────────────────
  'demo.badge': { ru: 'демо', en: 'demo' },
  'demo.title': {
    ru: 'Страница открыта вне расширения: IMDb и Letterboxd имитируются',
    en: 'Opened outside the extension: IMDb and Letterboxd are simulated',
  },
  'launcher.label': { ru: 'Перенести оценки (Rerate)', en: 'Move ratings (Rerate)' },
};
