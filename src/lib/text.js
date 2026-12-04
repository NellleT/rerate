import { t } from '../i18n.js';

/** «Дюна», «Матрица» и ещё 410 · “Dune”, “The Matrix” and 410 more */
export function titlesPhrase(items) {
  const [a, b] = items.slice(0, 2).map((item) => t('titles.quote', { title: item.title }));
  const rest = items.length - 2;
  if (rest > 0) return t('titles.more', { a, b, n: rest });
  return b ? t('titles.two', { a, b }) : (a ?? '');
}
