// Spoločné pomôcky pre obrazovky (shell aj moduly). Bez dát.

export function el(tag, attrs = {}, ...deti) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e[k] = v;                       // onclick, onsubmit, oninput, onchange …
    else if (k === 'value' || k === 'checked') e[k] = v;          // vlastnosť, nie atribút (aj prázdna hodnota)
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const d of deti.flat()) if (d !== null && d !== undefined && d !== false) e.append(d);
  return e;
}
