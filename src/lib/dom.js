/**
 * Tiny element factory. Text children are always inserted as text nodes, so
 * titles coming from user files can never inject markup.
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);

  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }

  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === '') continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Same idea as h(), for inline SVG icons (no innerHTML, so it is safe on any page). */
export function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs ?? {})) el.setAttribute(key, String(value));
  el.append(...children.flat());
  return el;
}

/** The thin × used on close buttons. */
export const crossIcon = (size = 10) =>
  svg(
    'svg',
    { viewBox: '0 0 12 12', width: size, height: size, 'aria-hidden': 'true' },
    svg('path', { d: 'M1.5 1.5l9 9m0-9l-9 9', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }),
  );
