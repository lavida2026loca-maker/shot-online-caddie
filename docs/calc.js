/* Rechenkern. Läuft im Browser (window.Calc) und in Node (Tests). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Putter-Tabellen: Kraft in % je Yard, Quelle: sopedia.mywikis.eu/wiki/Putter_Charts
  const PUTTERS = {
    gridabor: {
      name: "Gridabor / Urd / Royal / Beginner",
      from: 1,
      power: [11,15,20,24,28,33,36,40,44,48,52,56,59,61,65,69,72,75,78,81,84,87,90,93,96,99,102,105],
    },
    werdandi: {
      name: "Werdandi / Blue Jade / Hesper / EXP langsamer Pegel",
      from: 1,
      power: [10,16,18,21,25,28,32,35,39,41,44,46,48,50,53,56,60,63,65,68,71,73,76,79,81,84,86,89,91,94,96,98,100,103,106,110],
    },
    tornado: {
      name: "Tornado / Epimetheus / Prometheus",
      from: 5,
      power: [29,32,35,38,41,44,46,48,51,53,55,57,61,63,66,69,72,74,76,79,82,84,87,90,92,94,96,98,100,102,104,106,108,110],
    },
    auen: {
      name: "Auenputter / Blitz / Nidhogg / EXP normaler Pegel",
      from: 4,
      power: [19,23,27,30,35,38,40,43,45,48,50,53,55,58,60,63,65,68,70,73,75,78,80,83,85,88,90,93,95,98,100,103,105,108,110],
    },
  };

  // Startwerte. Alles hier ist geschätzt und in der App änderbar.
  const DEFAULT_FACTORS = {
    heightUp: 1.0,    // zusätzliche Yards je Meter bergauf
    heightDown: 1.0,  // weniger Yards je Meter bergab
    windHead: 2.0,    // % Weitenverlust je m/s Gegenwind
    windTail: 1.0,    // % Weitengewinn je m/s Rückenwind
    windCross: 1.0,   // % seitliche Abdrift je m/s Seitenwind
    spinLength: 1.0,  // % Weite je Spin-Klick: Topspin weiter, Backspin kürzer
    spinSide: 1.0,    // % seitliche Kurve je Spin-Klick
    breakFactor: 6.4, // seitliche Abweichung = Faktor * Quergefälle * Länge
  };

  // Verhältnis zur Driver-Weite, nur zum Vorbelegen
  const CLUBS = [
    ["1W", 1], ["3W", 0.92], ["5W", 0.86],
    ["3I", 0.8], ["4I", 0.76], ["5I", 0.72], ["6I", 0.68], ["7I", 0.63], ["8I", 0.58], ["9I", 0.53],
    ["PW", 0.46], ["AW", 0.4], ["SW", 0.33],
  ];
  const CHIP_CLUBS = ["PW", "AW", "SW"];

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // Stückweise linear, an beiden Enden mit der letzten Steigung verlängert
  function chartPower(putter, yards) {
    const { from, power } = PUTTERS[putter];
    const i = clamp(Math.floor(yards - from), 0, power.length - 2);
    return power[i] + (yards - from - i) * (power[i + 1] - power[i]);
  }
  function chartYards(putter, pct) {
    const { from, power } = PUTTERS[putter];
    let i = 0;
    while (i < power.length - 2 && pct > power[i + 1]) i++;
    return from + i + (pct - power[i]) / (power[i + 1] - power[i]);
  }

  // Wiki-Regel: bergauf +1 % je 0,1 m, bergab -2 % je 0,1 m
  function puttSlope(height) { return height >= 0 ? height * 10 : height * 20; }

  function putt({ putter, distance, height = 0, sideSlope = 0, correction = 1, factors = DEFAULT_FACTORS }) {
    const { from, power } = PUTTERS[putter];
    const base = chartPower(putter, distance / correction);
    const slope = puttSlope(height);
    const raw = base + slope;
    const notes = [];
    if (distance < from) notes.push(`Unter ${from} y gibt es für diesen Putter keine Tabellenwerte. Die Kraft ist hochgerechnet.`);
    if (distance > from + power.length - 1) notes.push("Der Putt ist länger als die Tabelle. Die Kraft ist hochgerechnet.");
    if (raw > 110) notes.push("Mehr als 110 % geht nicht. Der Ball bleibt voraussichtlich kurz.");
    if (raw < 5) notes.push("Sehr steil bergab: nur antippen.");
    // sideSlope > 0: Grün fällt nach rechts, also links zielen
    return { power: clamp(raw, 5, 110), base, slope, aim: -factors.breakFactor * (sideSlope / 100) * distance, notes };
  }
  function puttDistance({ putter, power, height = 0 }) {
    return Math.max(0, chartYards(putter, power - puttSlope(height)));
  }

  // windDir: Richtung, in die der Wind weht. 0 = Richtung Ziel, 90 = nach rechts, 180 = entgegen
  // spinV > 0 = Topspin, < 0 = Backspin; spinH > 0 = nach rechts, < 0 = nach links
  function wind({ windSpeed = 0, windDir = 0, spinV = 0, spinH = 0, factors }) {
    const a = windDir * Math.PI / 180;
    const along = windSpeed * Math.cos(a);
    const cross = windSpeed * Math.sin(a);
    const gain = along >= 0 ? along * factors.windTail : along * factors.windHead;
    return {
      scale: clamp((1 + gain / 100) * (1 + spinV * factors.spinLength / 100), 0.3, 2),
      drift: (cross * factors.windCross + spinH * factors.spinSide) / 100,
    };
  }
  function heightYards(height, factors) {
    return height * (height >= 0 ? factors.heightUp : factors.heightDown);
  }

  function shot(input) {
    const { distance, height = 0, clubMax, lie = 100, correction = 1, factors = DEFAULT_FACTORS } = input;
    const w = wind({ ...input, factors });
    const playsLike = Math.max(0, distance + heightYards(height, factors)) / w.scale;
    const reach = clubMax * (lie / 100) * correction;
    const raw = 100 * playsLike / reach;
    const power = clamp(raw, 0, 100);
    const carried = shotDistance({ ...input, power }) ;
    return { power, raw, playsLike, aim: -w.drift * Math.min(distance, carried), carried, short: Math.max(0, distance - carried) };
  }
  // Umkehrung: Weite, die mit dieser Kraft erreicht wird
  function shotDistance(input) {
    const { height = 0, clubMax, lie = 100, correction = 1, factors = DEFAULT_FACTORS, power } = input;
    const w = wind({ ...input, factors });
    return Math.max(0, clubMax * (lie / 100) * correction * (power / 100) * w.scale - heightYards(height, factors));
  }

  // Kürzester Schläger, der mit höchstens 100 % reicht, sonst der längste
  function pickClub(input, clubs, corrections = {}) {
    const known = clubs.filter(c => c.max > 0).sort((a, b) => a.max - b.max);
    if (!known.length) return null;
    const run = c => ({ club: c.id, ...shot({ ...input, clubMax: c.max, correction: corrections[c.id] || 1 }) });
    const all = known.map(run);
    return all.find(r => r.raw <= 100) || all.reduce((a, b) => (b.carried > a.carried ? b : a));
  }

  // Lernfaktor: wie viel weiter/kürzer der Ball wirklich ging als ohne Korrektur berechnet
  function puttRatio(input, actual) {
    const predicted = puttDistance(input);
    return predicted > 0 && actual > 0 ? actual / predicted : null;
  }
  function shotRatio(input, actual) {
    const f = input.factors || DEFAULT_FACTORS;
    const scale = wind({ ...input, factors: f }).scale;
    const flat = (actual + heightYards(input.height || 0, f)) / scale;
    const predicted = input.clubMax * ((input.lie || 100) / 100) * (input.power / 100);
    return predicted > 0 && flat > 0 ? flat / predicted : null;
  }
  function median(list) {
    if (!list || !list.length) return 1;
    const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // Erst ab drei Schlägen anpassen, sonst verzerrt ein einzelner Ausreißer alles
  const LEARN_MIN = 3;
  function learned(list) { return list && list.length >= LEARN_MIN ? median(list) : 1; }

  // Abschlagbahn: aus einem Testschlag bei 100 % den Einfluss je m/s oder je Spin-Klick bestimmen.
  // less/more: gemessene Weite, side: seitliche Abweichung in Yards
  function measure(kind, value, max, steps) {
    if (!(max > 0 && steps > 0 && value >= 0)) return null;
    const share = kind === "less" ? 1 - value / max : kind === "more" ? value / max - 1 : value / max;
    const k = Math.round(1000 * share / steps) / 10;
    return k >= 0 && k <= 30 ? k : null;
  }

  // Ziel-Klicks: Kalibrierung sagt, wie viele Grad ein Klick dreht
  function degPerClick({ clicks, distance, offset }) {
    return clicks > 0 && distance > 0 && offset > 0 ? Math.atan2(offset, distance) * 180 / Math.PI / clicks : null;
  }
  function aimClicks(aim, distance, deg) {
    return deg > 0 && distance > 0 ? Math.round(Math.atan2(Math.abs(aim), distance) * 180 / Math.PI / deg) : null;
  }

  return { PUTTERS, DEFAULT_FACTORS, CLUBS, CHIP_CLUBS, chartPower, chartYards, putt, puttDistance, shot, shotDistance, pickClub, puttRatio, shotRatio, median, learned, LEARN_MIN, measure, degPerClick, aimClicks };
});
