type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

export function h(tag: string, props: Props = {}, ...kids: Child[]): HTMLElement {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'html') el.innerHTML = v as string;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids.filter((x): x is Node | string => !!x || x === ''));
  return el;
}
export const button = (label: string, cls: string, on: () => void, props: Props = {}) =>
  h(`button.btn${cls ? '.' + cls : ''}`, { type: 'button', onclick: on, ...props }, label);

/** Set text only when it changed: layout is expensive on a CPU-rendered page. */
export function text(el: HTMLElement, s: string) { if (el.textContent !== s) el.textContent = s; }
export function show(el: HTMLElement, v: boolean) { if (el.hidden === v) el.hidden = !v; }
