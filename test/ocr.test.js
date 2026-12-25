const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {}; global.document = { baseURI: "http://localhost/" };
require("../docs/ocr.js");
const { parse } = window.HudOcr;

test("liest typische Erkennungstexte der Spielanzeige", () => {
  assert.deepEqual(parse("26 C 0.3 ms 98% 1 00%").windSpeed, 0.3);
  assert.deepEqual(parse("26 °C 12.4 m/s 75%~100%"), { windSpeed: 12.4, lieMin: 75, lieMax: 100 });
  assert.deepEqual(parse("pan 4 Je] 219y -"), { distance: 219 });
  assert.deepEqual(parse(": -0.8m"), { height: -0.8 });
  assert.deepEqual(parse(". .0.8m | oo"), { height: -0.8 });
  assert.deepEqual(parse("- 0.8m"), { height: -0.8 });
  assert.deepEqual(parse("08m"), { height: 0.8 });
  assert.deepEqual(parse("15.3Y 12.5m"), { distance: 15.3, height: 12.5 });
});
test("erfindet keine Werte", () => {
  assert.deepEqual(parse("26 C EXP 3 % 0:3543 70,391,810 NG"), {});
});
