<div align="center">

# Rerate

Переносит оценки фильмов и сериалов между Letterboxd и IMDb.<br>
Есть приложение для iPhone и расширение для Chrome.

`★★★½ → 7` &nbsp;·&nbsp; `7 → ★★★½`

![Swift](https://img.shields.io/badge/swift-C8461F?style=for-the-badge&logo=swift&logoColor=white)
![SwiftUI](https://img.shields.io/badge/swiftui-9A4A22?style=for-the-badge&logo=swift&logoColor=white)
![WebKit](https://img.shields.io/badge/webkit-B5631F?style=for-the-badge&logo=safari&logoColor=white)
![iOS 17+](https://img.shields.io/badge/ios_17%2B-A6761E?style=for-the-badge&logo=apple&logoColor=white)
![JavaScript](https://img.shields.io/badge/javascript-C8461F?style=for-the-badge&logo=javascript&logoColor=white)
![Chrome](https://img.shields.io/badge/chrome-9A4A22?style=for-the-badge&logo=googlechrome&logoColor=white)
![Git](https://img.shields.io/badge/git-6E2A1C?style=for-the-badge&logo=git&logoColor=white)

</div>

---

Оценка на Letterboxd умножается на два, и получается оценка на IMDb. Обратно — делится. Половинки звёзд ложатся ровно на нечётные баллы, так что ничего не округляется и не теряется.

У IMDb нет ни импорта, ни открытого API для записи, поэтому в ту сторону оценки ставятся «руками»: тем же запросом, что отправляет кнопка Rate на сайте, от вашего аккаунта. В Letterboxd всё проще: у них есть штатный импорт CSV, Rerate просто готовит правильный файл.

## Поставить на iPhone

Хватит бесплатного Apple ID и Xcode 16 или новее.

1. Откройте `ios/Rerate.xcodeproj` в Xcode.
2. **Xcode → Settings → Accounts → +** и войдите своим Apple ID.
3. Слева выберите проект **Rerate**, таргет **Rerate**, вкладку **Signing & Capabilities**. В поле **Team** выберите «ваше имя (Personal Team)».
   Если Xcode скажет, что Bundle Identifier занят, замените `io.github.nelllet.rerate` на любой свой, например `com.yourname.rerate`.
4. Подключите iPhone кабелем. На телефоне включите **Настройки → Конфиденциальность и безопасность → Режим разработчика** (пункт появляется после первого подключения к Xcode) и перезагрузитесь.
5. Выберите iPhone в списке устройств вверху окна Xcode и нажмите **⌘R**.
6. При первом запуске iOS попросит доверять разработчику: **Настройки → Основные → VPN и управление устройством**, выберите свой Apple ID и нажмите «Доверять».

С бесплатным аккаунтом подпись живёт 7 дней. Потом приложение перестанет открываться — подключите телефон и снова нажмите ⌘R. Данные и вход в IMDb при этом сохраняются.

## Перенести оценки

**Letterboxd → IMDb**

1. В Safari откройте letterboxd.com → **Settings → Data → Export your data**. ZIP-архив сохранится в Файлы.
2. В Rerate выберите «Из Letterboxd в IMDb», укажите этот ZIP, проверьте список и нажмите «Перенести».
3. В первый раз приложение попросит войти в IMDb. Это обычная страница входа imdb.com внутри приложения, пароль уходит прямо на сайт. Вход через Google там не сработает (Google не пускает встроенные браузеры), используйте почту IMDb, Amazon или Apple.

Галочка «Не перезаписывать оценки IMDb» включена по умолчанию: если фильм на IMDb уже оценён по-другому, его не тронут. Остановить перенос можно в любой момент, а повторный запуск пропустит всё, что уже совпадает.

**IMDb → Letterboxd**

1. На imdb.com откройте **Your ratings → Export**. Когда файл появится в разделе **Exports**, скачайте CSV.
2. В Rerate выберите «Из IMDb в Letterboxd», укажите CSV и нажмите «Сохранить файл».
3. Загрузите его на [letterboxd.com/import](https://letterboxd.com/import/). Letterboxd сопоставит фильмы точно по ID IMDb и покажет предпросмотр до сохранения.

## Как это устроено

Подробный разбор с картой файлов и схемой — в [docs/how-it-works.md](docs/how-it-works.md). Если коротко:

```
ios/Rerate/
├── App/         точка входа и AppModel — всё состояние приложения
├── Model/       RatedTitle и Rating (★ × 2 ⇄ /10)
├── Import/      чтение экспортов: CSV, ZIP, файл для импорта в Letterboxd
├── Services/    сеть: Letterboxd, поиск IMDb, сессия IMDb, движок переноса
└── UI/          экраны SwiftUI, по одному файлу на шаг
```

Сторонних библиотек нет: ZIP распаковывает системный фреймворк Compression, сеть — URLSession и WebKit.

## Что стоит знать

- Запрос, которым ставятся оценки, — внутренний API сайта IMDb. Его формат сверен с кодом imdb.com в ноябре 2026. Если IMDb его поменяет, перестанет работать только шаг «Ставим оценки», и чинить его в одном месте: `Services/IMDbSession.swift`.
- На Letterboxd есть фильмы и мини-сериалы, но далеко не все длинные сериалы. Эпизоды и игры с IMDb не переносятся вообще.
- Пока идёт перенос, приложение должно быть на экране: свёрнутые приложения iOS ставит на паузу.
- Импорт на Letterboxd нельзя отменить, поэтому предпросмотр там лучше пролистать.

## Расширение для Chrome

То же самое для компьютера лежит в [`extension/`](extension/README.md): ставится через «Загрузить распакованное», работает с аккаунтами, в которые вы уже вошли в браузере.

## Тесты

В Xcode — **⌘U**. Для расширения — `npm test` в корне репозитория (нужен Node 22+). На каждый пуш оба набора гоняет GitHub Actions.
