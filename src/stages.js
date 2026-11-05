// Fonte unica di verità per le 8 forme: soglie, nomi, colori e immagini.
// Usato sia dalla statusline (Node) sia dal widget (browser, servito da server.js).
//
// `from` = percentuale di contesto USATO a partire dalla quale la forma è attiva.
// La forma resta attiva fino alla `from` della successiva.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GOKU_STAGES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STAGES = [
    { id: 'ultra-instinct', name: 'Ultra Instinct', from: 0,  file: 'goku-ultra-instinct.webp', rgb: [170, 215, 255], note: 'Contesto quasi vuoto, mente libera' },
    { id: 'ssj-god-blue',   name: 'Super Saiyan God Blue', from: 12, file: 'goku-ssj-god-blue.gif', rgb: [60, 170, 255],  note: 'Tanto spazio, tutto sotto controllo' },
    { id: 'ssj-god',        name: 'Super Saiyan God', from: 25, file: 'goku-ssj-god-base.jpg', rgb: [255, 90, 110],  note: 'Si lavora bene' },
    { id: 'ssj3',           name: 'Super Saiyan 3', from: 38, file: 'goku-ssj3.jpg', rgb: [255, 205, 40],  note: 'Il contesto inizia a farsi sentire' },
    { id: 'ssj2',           name: 'Super Saiyan 2', from: 52, file: 'goku-ssj2.gif', rgb: [255, 225, 70],  note: 'Metà strada, valuta se riassumere' },
    { id: 'ssj',            name: 'Super Saiyan', from: 66, file: 'goku-ssj.gif', rgb: [255, 190, 50],  note: 'Si sta stringendo' },
    { id: 'base',           name: 'Goku base', from: 78, file: 'goku-normal.gif', rgb: [255, 140, 40],  note: 'Poche risorse: considera /compact' },
    { id: 'defeated',       name: 'Sconfitto', from: 90, file: 'goku-defeated.png', rgb: [225, 70, 60],  note: 'Contesto quasi pieno: /compact o /clear' },
  ];

  function clamp(p) { return Math.max(0, Math.min(100, Number(p) || 0)); }

  // Indice della forma per una percentuale di contesto usato.
  function stageIndexFor(pct) {
    const p = clamp(pct);
    let idx = 0;
    for (let i = 0; i < STAGES.length; i++) if (p >= STAGES[i].from) idx = i;
    return idx;
  }

  // Estremo superiore (esclusivo) della forma i-esima.
  function stageEnd(i) { return i + 1 < STAGES.length ? STAGES[i + 1].from : 100; }

  return { STAGES, stageIndexFor, stageEnd, clamp };
});
