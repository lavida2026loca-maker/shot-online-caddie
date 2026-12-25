/* Liest Werte aus einem Shot-Online-Screenshot. Alles läuft lokal im Browser. */
(function () {
  "use strict";
  let workerPromise = null;
  const base = new URL("vendor/", document.baseURI).href;

  function worker() {
    if (!workerPromise) {
      workerPromise = Tesseract.createWorker("eng", 1, {
        workerPath: base + "worker.min.js",
        corePath: base.replace(/\/$/, ""),
        langPath: base.replace(/\/$/, ""),
        workerBlobURL: false,
      }).catch(e => { workerPromise = null; throw e; });
    }
    return workerPromise;
  }

  // Ausschnitt vergrößern und die helle Spielschrift schwarz auf weiß stellen
  function prepare(img, box, mode, threshold) {
    const scale = Math.max(1, Math.min(5, 3600 / box.w, 90 / Math.min(box.h, 18)));
    const c = document.createElement("canvas");
    c.width = Math.round(box.w * scale); c.height = Math.round(box.h * scale);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    g.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const lo = Math.min(p[i], p[i + 1], p[i + 2]);
      const v = mode === "white" ? lo : mode === "blue" ? p[i + 2] : 255 - (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]);
      p[i] = p[i + 1] = p[i + 2] = v > threshold ? 0 : 255;
    }
    g.putImageData(d, 0, 0);
    // Rand hilft der Erkennung
    const o = document.createElement("canvas");
    o.width = c.width + 40; o.height = c.height + 40;
    const h = o.getContext("2d");
    h.fillStyle = "#fff"; h.fillRect(0, 0, o.width, o.height); h.drawImage(c, 20, 20);
    return o;
  }

  async function read(canvas, psm, whitelist) {
    const w = await worker();
    await w.setParameters({ tessedit_pageseg_mode: String(psm), tessedit_char_whitelist: whitelist || "" });
    return (await w.recognize(canvas)).data.text;
  }

  // Der Dezimalpunkt geht bei "0.8" gern verloren und kommt dann als "08" an
  const num = s => parseFloat(/^0\d$/.test(s) ? "0." + s[1] : s.replace(",", "."));
  function parse(text) {
    const out = {}, t = text.replace(/[—–]/g, "-");
    let m;
    if ((m = t.match(/(\d{1,2}[.,]\d|0\d)\s*m+\s*[\/\\|Il1]?\s*s/i))) out.windSpeed = num(m[1]);
    if ((m = t.match(/(\d{2,3})\s*%\s*[~\-=«»*]*\s*(\d{2,3})\s*%/)) && +m[1] <= +m[2] && +m[2] <= 100) { out.lieMin = +m[1]; out.lieMax = +m[2]; }
    if ((m = t.match(/(?:^|[^\d.,])(\d{1,3}(?:[.,]\d{1,2})?)\s*Y(?![a-z])/i)) && num(m[1]) > 0) out.distance = num(m[1]);
    // Das winzige Minus der Höhe kommt oft als Punkt direkt vor der Zahl an
    if ((m = t.match(/(-\s*|(?<!\d)[.,_~])?(?<!\d|\d[.,])(\d{1,2}[.,]\d{1,2}|0\d)\s*m(?!m*\s*[\/\\|Il1]?\s*s)/))) out.height = (m[1] ? -1 : 1) * num(m[2]);
    return out;
  }

  // Bereiche der Spielanzeige als Anteil am Bild
  const AREAS = [
    { keys: ["windSpeed", "lieMin", "lieMax"], box: [0.18, 0.9, 0.66, 0.06], passes: [["white", 150], ["white", 120], ["white", 185]] },
    { keys: ["height", "distance"], box: [0.3, 0, 0.4, 0.12], psm: 6, passes: [["white", 110], ["white", 95], ["white", 130], ["white", 160], ["white", 200]] },
    // Oben rechts steht die Lochlänge. Sie ist nur am Abschlag auch die Entfernung.
    { keys: ["distance"], hole: true, box: [0.88, 0, 0.12, 0.07], passes: [["blue", 200], ["blue", 160], ["white", 150]] },
    { keys: ["height", "distance"], box: [0.15, 0.1, 0.7, 0.35], passes: [["white", 190], ["white", 150], ["white", 120]] },
  ];

  async function scan(img, onProgress = () => {}, { tee = false } = {}) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    const found = {}, raw = [];
    let fromHole = false;
    const order = [AREAS[0], AREAS[1], AREAS[3], AREAS[2]];
    for (let i = 0; i < order.length; i++) {
      const a = order[i];
      if (a.hole && (!tee || "distance" in found || found.lieMin < 98)) continue;
      onProgress((i + 0.2) / AREAS.length);
      const box = { x: a.box[0] * W, y: a.box[1] * H, w: a.box[2] * W, h: a.box[3] * H };
      for (const [mode, th] of a.passes) {
        if (a.keys.every(k => k in found)) break;
        const text = await read(prepare(img, box, mode, th), a.psm || 11);
        raw.push(`${i}/${mode}${th}: ${text.replace(/\s+/g, " ")}`);
        const r = parse(text);
        for (const k of a.keys) if (!(k in found) && k in r) { found[k] = r[k]; if (a.hole) fromHole = true; }
      }
    }
    onProgress(1);
    return { found, raw, fromHole };
  }

  // Vom Nutzer markierter Bereich: erst mit Einheit lesen, sonst die nackte Zahl nehmen
  async function readBox(img, box, what) {
    const keys = what === "lie" ? ["lieMin", "lieMax"] : [what];
    let plain = null;
    for (const [mode, th] of [["white", 110], ["white", 130], ["white", 150], ["white", 185], ["blue", 180], ["dark", 128]]) {
      const c = prepare(img, box, mode, th);
      for (const psm of [6, 7, 11]) {
        const t = await read(c, psm), r = parse(t);
        if (keys.every(k => k in r)) return Object.fromEntries(keys.map(k => [k, r[k]]));
        const n = (t.match(/-?\d+(?:[.,]\d+)?/g) || []).map(num);
        if (!plain && what === "lie" && n.length === 2 && n.every(x => x > 0 && x <= 100)) plain = { lieMin: Math.min(...n), lieMax: Math.max(...n) };
        if (!plain && what !== "lie" && n.length === 1) plain = { [what]: n[0] };
      }
    }
    return plain;
  }

  window.HudOcr = { scan, readBox, parse, prepare, read };
})();
