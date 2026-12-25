const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../docs/calc.js");
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test("Wiki-Beispiele: 16 y, 0,4 m bergauf = 59 %, bergab = 47 %", () => {
  near(C.putt({ putter: "auen", distance: 16, height: 0.4 }).power, 59);
  near(C.putt({ putter: "auen", distance: 16, height: -0.4 }).power, 47);
});
test("Putter-Tabellen enden wie im Wiki", () => {
  near(C.chartPower("gridabor", 28), 105);
  near(C.chartPower("werdandi", 36), 110);
  near(C.chartPower("tornado", 38), 110);
  near(C.chartPower("auen", 38), 110);
  near(C.chartPower("auen", 34), 100);
});
test("Tabellen steigen und lassen sich umkehren", () => {
  for (const id of Object.keys(C.PUTTERS)) {
    const p = C.PUTTERS[id].power;
    p.forEach((v, i) => i && assert.ok(v > p[i - 1], id));
    for (let y = 1; y < 40; y += 0.7) near(C.chartYards(id, C.chartPower(id, y)), y);
  }
});
test("Quergefälle nach rechts heißt links zielen", () => {
  assert.ok(C.putt({ putter: "auen", distance: 10, sideSlope: 1 }).aim < 0);
});
test("Schlag: flach und windstill ist reines Verhältnis", () => {
  near(C.shot({ distance: 150, clubMax: 200 }).power, 75);
});
test("Gegenwind und bergauf brauchen mehr, Rückenwind und bergab weniger", () => {
  const p = o => C.shot({ distance: 150, clubMax: 200, ...o }).power;
  assert.ok(p({ windSpeed: 5, windDir: 180 }) > 75 && p({ height: 5 }) > 75);
  assert.ok(p({ windSpeed: 5, windDir: 0 }) < 75 && p({ height: -5 }) < 75);
});
test("Wind nach rechts heißt links zielen", () => {
  near(C.shot({ distance: 100, clubMax: 200, windSpeed: 5, windDir: 90 }).aim, -5);
});
test("Schlag und Umkehrung passen zusammen", () => {
  const o = { distance: 150, height: 3, clubMax: 210, lie: 90, windSpeed: 4, windDir: 130, correction: 1.05 };
  near(C.shotDistance({ ...o, power: C.shot(o).power }), 150);
});
test("Zu weit: 100 % und Restweite", () => {
  const r = C.shot({ distance: 300, clubMax: 250 });
  near(r.power, 100); near(r.short, 50);
});
test("Schlägerwahl", () => {
  const clubs = [{ id: "1W", max: 250 }, { id: "7I", max: 150 }, { id: "PW", max: 110 }, { id: "SW", max: 0 }];
  assert.equal(C.pickClub({ distance: 140 }, clubs).club, "7I");
  assert.equal(C.pickClub({ distance: 400 }, clubs).club, "1W");
  assert.equal(C.pickClub({ distance: 100 }, [{ id: "1W", max: 0 }]), null);
});
test("Lernen: gemessene Abweichung wird beim nächsten Mal ausgeglichen", () => {
  const o = { distance: 100, height: 2, clubMax: 200, windSpeed: 3, windDir: 180 };
  const power = C.shot(o).power;
  const world = { ...o, correction: 0.9 };               // Ball fliegt in Wahrheit 10 % kürzer
  const k = C.shotRatio({ ...o, power }, C.shotDistance({ ...world, power }));
  near(k, 0.9);
  near(C.shotDistance({ ...world, power: C.shot({ ...o, correction: k }).power }), 100);
  const pk = C.puttRatio({ putter: "auen", power: 50 }, 12.6);   // Tabelle sagt 14 y
  near(pk, 0.9);
  near(C.putt({ putter: "auen", distance: 12.6, correction: pk }).power, 50);
});
test("Klicks nur mit Kalibrierung", () => {
  const deg = C.degPerClick({ clicks: 10, distance: 200, offset: 20 });
  assert.equal(C.aimClicks(-20, 200, deg), 10);
  assert.equal(C.aimClicks(-20, 200, null), null);
});
test("Spin: Backspin braucht mehr Kraft, Topspin weniger, Seitenspin verschiebt das Ziel", () => {
  const o = { distance: 150, clubMax: 200 };
  assert.ok(C.shot({ ...o, spinV: -5 }).power > 75 && C.shot({ ...o, spinV: 5 }).power < 75);
  near(C.shot({ ...o, spinH: 4 }).aim, -6);
  const s = { ...o, spinV: -6, spinH: 2, windSpeed: 3, windDir: 40 };
  near(C.shotDistance({ ...s, power: C.shot(s).power }), 150);
});
test("Abschlagbahn: Testschläge ergeben genau die Faktoren, mit denen der Ball flog", () => {
  const f = { ...C.DEFAULT_FACTORS, windHead: 2.4, windTail: 1.2, windCross: 0.8, spinLength: 1.5, spinSide: 0.6 };
  const hit = o => C.shotDistance({ clubMax: 280, power: 100, factors: f, ...o });
  near(C.measure("less", hit({ windSpeed: 5, windDir: 180 }), 280, 5), 2.4);
  near(C.measure("more", hit({ windSpeed: 5, windDir: 0 }), 280, 5), 1.2);
  near(C.measure("side", 280 * 0.8 * 5 / 100, 280, 5), 0.8);
  near(C.measure("less", hit({ spinV: -5 }), 280, 5), 1.5);
  assert.equal(C.measure("less", 300, 280, 5), null);
  assert.equal(C.measure("less", 200, 0, 5), null);
});
test("Ein einzelner Ausreißer ändert nichts, drei Schläge schon", () => {
  assert.equal(C.learned([0.7]), 1);
  assert.equal(C.learned([0.7, 0.72]), 1);
  assert.equal(C.learned([0.7, 1.02, 0.98]), 0.98);
  assert.equal(C.learned(undefined), 1);
});
