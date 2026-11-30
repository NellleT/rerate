const rules = new Intl.PluralRules('ru');

/** plural(5, ['оценка', 'оценки', 'оценок']) → "5 оценок" */
export function plural(n, [one, few, many]) {
  const word = { one, few, many }[rules.select(n)] ?? few;
  return `${n.toLocaleString('ru')} ${word}`;
}

export const isOne = (n) => rules.select(n) === 'one';

/** «Дюна», «Матрица» и ещё 410 */
export function titlesPhrase(items) {
  const names = items.slice(0, 2).map((item) => `«${item.title}»`);
  const rest = items.length - names.length;
  if (rest > 0) return `${names.join(', ')} и ещё ${rest.toLocaleString('ru')}`;
  return names.join(' и ');
}
