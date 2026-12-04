# Rerate как юзерскрипт

[English](README.md) · **Русский**

Тот же интерфейс и та же логика, что в [расширении](../extension/README.ru.md), но одним файлом, который ставится в менеджер юзерскриптов: [Userscripts](https://github.com/quoid/userscripts) в Safari на iPhone, Tampermonkey или Violentmonkey на компьютере. Как поставить — в [README](../README.ru.md#проще-всего-сайт-и-юзерскрипт-для-safari).

## Отличия от расширения

- Скрипт работает прямо на imdb.com, поэтому оценки ставятся запросом с этой же страницы, без фоновой вкладки.
- Letterboxd и поиск IMDb — другие сайты, туда скрипт ходит через `GM.xmlHttpRequest` менеджера (на него не действует CORS).
- Интерфейс открывается кнопкой ⇄ в углу страницы или по адресу `imdb.com/#rerate` и рисуется поверх сайта в shadow DOM: стили IMDb не ломают карточку, а стили карточки не трогают IMDb.
- Кеш «ссылка Letterboxd → ID IMDb» хранится через `GM.setValue`.

## Файлы

```
src/
  main.js          кнопка ⇄, карточка поверх страницы, открытие по #rerate
  platform.js      сеть через GM.xmlHttpRequest, хранилище, тексты подсказок
  userscript.css   только то, чего нет в extension/app.css
rerate.user.js     собранный файл — его и ставят. Руками не править
```

Остальное (`app.js`, `app.css`, чтение экспортов, перенос) берётся из `extension/` без изменений.

## Сборка

```
npm run build:userscript
```

`tools/build-userscript.js` склеивает `src/main.js` и всё, что он импортирует, в один `rerate.user.js`, CSS — строкой внутри. Сторонних зависимостей нет. `npm test` падает, если `rerate.user.js` не пересобран после правок в `src/` или `extension/`, так что забыть не получится.

Версия скрипта берётся из `extension/manifest.json`: менеджеры обновляют скрипт, только когда она растёт.
