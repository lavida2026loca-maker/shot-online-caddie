(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const KEY = "shot-online-caddie";
  const DEFAULTS = {
    tab: "putt", putter: "auen", club: { full: "auto", chip: "auto" },
    v: {
      full: { distance: 150, height: 0, windSpeed: 0, windDir: 0, lieMin: 98, lieMax: 100 },
      chip: { distance: 40, height: 0, windSpeed: 0, windDir: 0, lieMin: 90, lieMax: 100 },
      putt: { distance: 10, height: 0, sideSlope: 0 },
    },
    clubs: {}, factors: { ...Calc.DEFAULT_FACTORS }, cal: { clicks: 0, distance: 0, offset: 0 }, learn: {},
  };
  let S = load();
  let check = new Set();           // aus dem Foto übernommen, noch zu prüfen
  let last = null;                 // letzte Empfehlung, Grundlage fürs Lernen

  function load() {
    const d = structuredClone(DEFAULTS);
    try {
      const o = JSON.parse(localStorage.getItem(KEY)) || {};
      for (const k of ["clubs", "factors", "cal", "learn", "club"]) Object.assign(d[k], o[k]);
      for (const k of ["full", "chip", "putt"]) Object.assign(d.v[k], (o.v || {})[k]);
      if (["full", "chip", "putt", "setup"].includes(o.tab)) d.tab = o.tab;
      if (Calc.PUTTERS[o.putter]) d.putter = o.putter;
    } catch { /* kaputter Speicher: Startwerte */ }
    return d;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* privat: ohne Speichern weiter */ } }

  const de = (n, d = 1) => n.toLocaleString("de-DE", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const parseNum = t => /^-?\d+([.,]\d+)?$/.test(t.trim()) ? parseFloat(t.replace(",", ".")) : NaN;
  const calcTab = () => (S.tab === "setup" ? null : S.tab);
  const learnKey = (tab, id) => `${tab}:${id}`;
  const correction = key => Calc.median(S.learn[key]);

  /* ---------- Eingabefelder ---------- */
  const F = {
    distance: ["Entfernung (y)", 1, 0.1, 700], height: ["Höhe zur Fahne (m)", 0.1, -99, 99],
    windSpeed: ["Wind (m/s)", 0.1, 0, 30], lieMin: ["Untergrund von (%)", 1, 1, 100], lieMax: ["bis (%)", 1, 1, 100],
  };
  function field(name, value, [label, step, min, max], attr = "data-in") {
    const id = "i-" + name;
    return `<div class="f"><label for="${id}">${label}</label><div class="num${check.has(name) ? " check" : ""}">
      <button data-step="-1" tabindex="-1" aria-label="${label} verringern">−</button>
      <input id="${id}" ${attr}="${name}" inputmode="text" autocomplete="off" value="${value === 0 && attr !== "data-in" ? "" : de(value, 2)}" data-s="${step}" data-min="${min}" data-max="${max}">
      <button data-step="1" tabindex="-1" aria-label="${label} erhöhen">+</button>${name === "height" ? `<button data-flip aria-label="Vorzeichen wechseln">±</button>` : ""}</div></div>`;
  }
  function dial(dir) {
    return `<div class="f"><span class="lab">Windpfeil: wohin weht er?</span><div class="weather">
      <svg class="dial" id="dial" viewBox="0 0 150 150" role="slider" tabindex="0" aria-label="Windrichtung" aria-valuemin="0" aria-valuemax="359" aria-valuenow="${dir}">
      <circle cx="75" cy="75" r="56" fill="#24301f" stroke="#7d8a78"/>
      <text x="75" y="13" text-anchor="middle" fill="#fff" font-size="12">zur Fahne</text>
      <text x="75" y="147" text-anchor="middle" fill="#fff" font-size="12">zu dir</text>
      <g id="needle" transform="rotate(${dir} 75 75)"><path d="M75 26 L90 58 L80 56 L80 118 L70 118 L70 56 L60 58Z" fill="#6fb0ff" stroke="#fff" stroke-width="2"/></g></svg></div></div>`;
  }

  function renderInputs() {
    const t = calcTab(); if (!t) return;
    const v = S.v[t];
    let h = `<h2>Werte aus dem Spiel</h2><div class="grid">`;
    h += field("distance", v.distance, F.distance) + field("height", v.height, F.height);
    if (t === "putt") {
      const opts = Object.entries(Calc.PUTTERS).map(([id, p]) => `<option value="${id}"${id === S.putter ? " selected" : ""}>${p.name}</option>`).join("");
      h += `<div class="f" style="grid-column:1/-1"><label for="putter">Putter</label><select id="putter">${opts}</select></div>`;
      const side = [[-3, "stark links"], [-1.5, "links"], [0, "gerade"], [1.5, "rechts"], [3, "stark rechts"]];
      h += `<div class="f" style="grid-column:1/-1"><span class="lab">Grün fällt nach (Raster mit Alt+G)</span><div class="seg">${side.map(([n, l]) => `<button data-side="${n}" aria-pressed="${n === v.sideSlope}">${l}</button>`).join("")}</div></div>`;
    } else {
      h += field("windSpeed", v.windSpeed, F.windSpeed) + dial(v.windDir) + field("lieMin", v.lieMin, F.lieMin) + field("lieMax", v.lieMax, F.lieMax);
      const list = t === "chip" ? Calc.CHIP_CLUBS : Calc.CLUBS.map(c => c[0]);
      h += `<div class="f"><label for="club">Schläger</label><select id="club"><option value="auto">Automatisch wählen</option>${list.map(c => `<option${S.club[t] === c ? " selected" : ""}>${c}</option>`).join("")}</select></div>`;
    }
    $("#inputs").innerHTML = h + `</div><p class="hint">Minus bei der Höhe heißt bergab, so wie im Spiel.</p>`;
  }

  /* ---------- Ergebnis ---------- */
  function meter(p) {
    const x = n => 40 + n * 3.4;          // Balken wie im Spiel, 0 % bis 110 %
    return `<div class="meter"><svg viewBox="0 0 440 70" role="img" aria-label="Schlagbalken, Stopp bei ${Math.round(p)} Prozent">
      <g font-size="13" font-weight="700" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${[0, 50, 100].map(n => `<text x="${x(n)}" y="13">${n}%</text>`).join("")}</g>
      <rect x="2" y="18" width="436" height="32" fill="#141714" stroke="#6b706b" stroke-width="2"/>
      <rect x="${x(0)}" y="20" width="${x(p) - x(0)}" height="22" fill="#4d5a44"/>
      <path d="M${x(0) - 34} 42h24v6h-24zM${x(0) + 10} 42h18v6h-18zM${x(100) + 14} 42h20v6h-20z" fill="#d8261c"/>
      <path d="M${x(0) - 10} 42h20v6h-20zM${x(100) - 2} 42h16v6h-16z" fill="#ffd21a"/>
      ${[10, 20, 30, 40, 60, 70, 80, 90].map(n => `<path d="M${x(n)} 20v5M${x(n)} 43v5" stroke="#8c938c"/>`).join("")}
      ${[0, 50, 100].map(n => `<path d="M${x(n)} 19V49" stroke="#000" stroke-width="3"/><path d="M${x(n)} 19V49" stroke="#aeb4ae"/>`).join("")}
      <path d="M${x(p)} 16V52" stroke="#ffe11a" stroke-width="4"/><path d="M${x(p)} 52l7 14h-14z" fill="#ffe11a" stroke="#000"/></svg></div>`;
  }

  // Blick auf den Platz: Fahne in der Mitte, Zielkreis dort, wohin gezielt werden soll
  function scene(t, v, aim) {
    const deg = Math.atan2(aim, v.distance) * 180 / Math.PI;
    const off = Math.abs(aim) < 0.05 ? 0 : Math.sign(deg) * Math.min(170, Math.max(16, Math.abs(deg) * 12));
    const X = 230 + off, up = v.height > 0;
    const trees = Array.from({ length: 24 }, (_, i) => `<circle cx="${i * 20}" cy="${50 - (i * 7) % 11}" r="${13 + (i * 5) % 6}"/>`).join("");
    const grid = t !== "putt" ? "" : `<g stroke="#d9ffc4" stroke-opacity=".35">${[78, 90, 106, 128, 156].map(y => `<path d="M0 ${y}H460"/>`).join("")}${[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(n => `<path d="M${230 + n * 34} 70L${230 + n * 100} 180"/>`).join("")}</g>`;
    return `<div class="scene"><svg viewBox="0 0 460 180" role="img" aria-label="Zielkreis ${off ? (off < 0 ? "links neben" : "rechts neben") : "auf"} der Fahne">
      <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#6db4ea"/><stop offset="1" stop-color="#d8eefa"/></linearGradient><linearGradient id="gr" x2="0" y2="1"><stop stop-color="#57ad3c"/><stop offset="1" stop-color="#2f7f22"/></linearGradient></defs>
      <rect width="460" height="60" fill="url(#sky)"/><g fill="#1f5420">${trees}</g><rect y="56" width="460" height="124" fill="url(#gr)"/>
      ${t === "putt" ? "" : `<path d="M185 66h90L390 180H70Z" fill="#6cc24d" opacity=".55"/><ellipse cx="230" cy="80" rx="82" ry="12" fill="#86d968"/>`}${grid}
      <path d="M230 172L${X} 82" stroke="#fff" stroke-width="2" stroke-dasharray="5 5"/>
      <ellipse cx="230" cy="81" rx="5" ry="2" fill="#102010"/><path d="M230 81V38" stroke="#fff" stroke-width="2.5"/><path d="M231 38h22v13h-22z" fill="#ffe11a" stroke="#8a7a00"/>
      <ellipse cx="${X}" cy="82" rx="17" ry="6" fill="none" stroke="#000" stroke-width="5" opacity=".5"/><ellipse cx="${X}" cy="82" rx="17" ry="6" fill="none" stroke="#ff3b2f" stroke-width="3"/>
      <circle cx="230" cy="171" r="6" fill="#fff" stroke="#777"/>
      <g font-weight="700" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke" text-anchor="middle"><text x="230" y="17" font-size="17">${de(v.distance)}Y</text>
      <text x="230" y="30" font-size="12">${v.height ? `<tspan fill="${up ? "#ff7a6b" : "#7cc8ff"}">${up ? "▲" : "▼"}</tspan> ` : ""}${de(v.height)}m</text>
      ${off ? `<text x="${Math.min(410, Math.max(50, X + Math.sign(off) * 14))}" y="108" font-size="14" fill="#ffe11a">${off < 0 ? "◄ " : ""}${de(Math.abs(aim), 1)}y${off > 0 ? " ►" : ""}</text>` : ""}</g></svg></div>`;
  }
  function hud(t, v, r, club) {
    const weather = t === "putt" ? "" : `<div class="box"><small>WEATHER</small><svg viewBox="0 0 150 150" aria-hidden="true"><g transform="rotate(${v.windDir} 75 75)"><path d="M75 8L128 74H98V140H52V74H22Z" fill="#6fb0ff" stroke="#fff" stroke-width="5"/></g></svg>${de(v.windSpeed)} m/s</div>`;
    const lie = t === "putt" ? `<div class="box"><small>GREEN</small>${ball}${v.sideSlope ? (v.sideSlope < 0 ? "◄ fällt" : "fällt ►") : "gerade"}</div>` : `<div class="box"><small>UNTERGRUND</small>${ball}${v.lieMin}%~${v.lieMax}%</div>`;
    return `<h2>Caddie-Empfehlung</h2>${scene(t, v, r.aim)}<div class="hud"><div class="box shotbox"><strong>${Math.round(r.power)}%</strong>${badge(club)}</div>${weather}${lie}${meter(r.power)}</div>`;
  }
  const ball = `<svg viewBox="0 0 40 40" aria-hidden="true"><defs><radialGradient id="bl" cx=".35" cy=".3"><stop stop-color="#fff"/><stop offset="1" stop-color="#9ea5a8"/></radialGradient></defs><circle cx="20" cy="20" r="18" fill="url(#bl)"/><circle cx="20" cy="20" r="3" fill="#e0261c"/></svg>`;
  const badge = c => `<svg viewBox="0 0 48 48" style="height:46px" role="img" aria-label="Schläger ${c}"><circle cx="24" cy="24" r="21" fill="#2a7cca" stroke="#e8d24a" stroke-width="4"/><text x="24" y="30" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">${c}</text></svg>`;
  function aimText(aim, distance) {
    const deg = Calc.degPerClick(S.cal);
    const n = Calc.aimClicks(aim, distance, deg);
    if (Math.abs(aim) < 0.05) return "Gerade auf die Fahne zielen, 0 Klicks.";
    const side = aim < 0 ? "links" : "rechts";
    const yards = `${de(Math.abs(aim), Math.abs(aim) < 3 ? 2 : 1)} y ${side} neben die Fahne`;
    if (n === null) return `${yards} zielen. Für die Anzahl der Klicks fehlt noch die Messung unter „Meine Werte“.`;
    return `<b>${n} ${n === 1 ? "Klick" : "Klicks"} nach ${side}</b> zielen (${yards}).`;
  }
  const strike = p => `Leertaste: Schlag starten. Leertaste bei <b>${Math.round(p)}&nbsp;%</b>. Leertaste genau bei <b>0&nbsp;%</b>.`;

  function renderResult() {
    const t = calcTab(); if (!t) return;
    const v = S.v[t], el = $("#result");
    last = null;
    let h;
    if (t === "putt") {
      const key = learnKey("putt", S.putter), corr = correction(key);
      const r = Calc.putt({ ...v, putter: S.putter, correction: corr, factors: S.factors });
      last = { key, power: Math.round(r.power), ratio: (p, a) => Calc.puttRatio({ putter: S.putter, power: p, height: v.height }, a) };
      h = `${hud(t, v, r, "PT")}<div class="pad"><div class="card"><ol class="steps"><li>${aimText(r.aim, v.distance)}</li><li>${strike(r.power)}</li></ol></div>`;
      h += r.notes.map(n => `<p class="note warn">${n}</p>`).join("");
      h += `<p class="note">Tabelle: ${de(r.base)} %${r.slope ? `, Höhe: ${r.slope > 0 ? "+" : "−"}${de(Math.abs(r.slope))} %` : ""}.${v.sideSlope ? " Die Zielkorrektur für das Quergefälle ist geschätzt." : ""}${learned(key)}</p>`;
    } else {
      const ids = t === "chip" ? Calc.CHIP_CLUBS : Calc.CLUBS.map(c => c[0]);
      const pick = S.club[t] === "auto" ? ids : [S.club[t]];
      const clubs = pick.map(id => ({ id, max: S.clubs[id] || 0 }));
      const input = { ...v, lie: (v.lieMin + v.lieMax) / 2, factors: S.factors };
      const corr = Object.fromEntries(ids.map(id => [id, correction(learnKey(t, id))]));
      const r = Calc.pickClub(input, clubs, corr);
      if (!r) {
        el.innerHTML = `<h2>Noch keine Schlägerweite</h2><div class="pad"><p style="margin-top:0">Trag unter „Meine Werte“ ein, wie weit ${pick.length > 1 ? "deine Schläger" : "dein " + pick[0]} bei 100 % ${pick.length > 1 ? "gehen" : "geht"}. Danach rechnet die App.</p><button class="btn" data-go="setup">Weiten eintragen</button></div>`;
        renderFeedback(); return;
      }
      const key = learnKey(t, r.club), max = S.clubs[r.club];
      last = { key, power: Math.round(r.power), ratio: (p, a) => Calc.shotRatio({ ...input, clubMax: max, power: p }, a) };
      h = `${hud(t, v, r, r.club)}<div class="pad"><div class="card"><ol class="steps"><li>Schläger <b>${r.club}</b> wählen (Bild↑ / Bild↓), Spin in der Mitte lassen.</li>
        <li>${aimText(r.aim, Math.min(v.distance, r.carried || v.distance))}</li><li>${strike(r.power)}</li></ol></div>`;
      if (r.short > 0.5) h += `<p class="note warn">Die Fahne ist zu weit weg. Bei 100 % bleiben etwa ${Math.round(r.short)} y übrig.</p>`;
      const spread = r.carried * (v.lieMax - v.lieMin) / (v.lieMax + v.lieMin);
      h += `<p class="note">Spielt sich wie ${de(r.playsLike, 0)} y. Der Untergrund streut um etwa ±${de(spread, 0)} y.${v.height || v.windSpeed ? " Einfluss von Höhe und Wind ist geschätzt, bis du ihn unter „Meine Werte“ anpasst." : ""}${learned(key)}</p>`;
    }
    el.innerHTML = h + "</div>";
    renderFeedback();
  }
  function learned(key) {
    const n = (S.learn[key] || []).length;
    if (!n) return "";
    const d = Math.round((correction(key) - 1) * 100);
    return ` Aus ${n} ${n === 1 ? "Schlag" : "Schlägen"} gelernt: ${d === 0 ? "keine Abweichung" : `Ball geht ${Math.abs(d)} % ${d > 0 ? "weiter" : "kürzer"}`}.`;
  }

  function renderFeedback(msg = "") {
    const el = $("#feedback");
    el.hidden = !last; if (!last) return;
    el.innerHTML = `<h2>Wie weit ging der Ball?</h2><p class="hint">Damit passt sich die Rechnung an deinen Schläger an. Bei eingelochten Bällen überspringen.</p>
      <div class="grid">${field("played", last.power, ["Gespielte Kraft (%)", 1, 1, 110], "data-fb")}${field("actual", 0, ["Tatsächliche Weite (y)", 1, 0.1, 700], "data-fb")}</div>
      <div class="row" style="margin-top:12px"><button class="btn quiet" id="learn">Schlag merken</button><span role="status">${msg}</span></div>`;
  }

  /* ---------- Meine Werte ---------- */
  function renderSetup() {
    const fac = [
      ["heightUp", "Bergauf: + y je Meter"], ["heightDown", "Bergab: − y je Meter"],
      ["windHead", "Gegenwind: − % je m/s"], ["windTail", "Rückenwind: + % je m/s"],
      ["windCross", "Seitenwind: % Abdrift je m/s"], ["breakFactor", "Putt: Stärke Quergefälle"],
    ];
    $("#setup").innerHTML = `
      <div class="panel"><h2>Weite bei 100 %</h2>
        <p class="hint">Diese Weiten hängen von deinem Level, deinen Stats und Schlägern ab. Du findest sie auf der Abschlagbahn bei Ceridwen: ohne Wind, vom Tee, genau 100 % und 0 %.</p>
        <div class="clubs">${Calc.CLUBS.map(([id]) => `<div class="f"><label for="c-${id}">${id} (y)</label><input class="plain" id="c-${id}" data-club="${id}" inputmode="decimal" autocomplete="off" value="${S.clubs[id] ? de(S.clubs[id]) : ""}"></div>`).join("")}</div>
        <div class="row" style="margin-top:12px"><button class="btn quiet" id="guess">Leere Felder aus 1W schätzen</button><span id="guessMsg" role="status"></span></div></div>
      <div class="panel"><h2>Ziel-Klicks messen</h2>
        <p class="hint">Einmal messen, dann nennt die App die Klicks. Ziel auf die Fahne, drück z. B. 10-mal nach rechts und schätze am Raster (F12), wie viele Yards der Zielkreis gewandert ist.</p>
        <div class="grid">${field("clicks", S.cal.clicks, ["Anzahl Klicks", 1, 0, 500], "data-cal")}${field("distance", S.cal.distance, ["Entfernung Zielkreis (y)", 1, 0, 700], "data-cal")}${field("offset", S.cal.offset, ["Zielkreis gewandert (y)", 1, 0, 300], "data-cal")}</div></div>
      <div class="panel"><h2>Wind, Höhe und Gefälle</h2>
        <p class="hint">Dafür gibt es keine offiziellen Zahlen. Die Startwerte sind geschätzt. Stell sie nach, wenn deine Schläge regelmäßig abweichen.</p>
        <div class="grid">${fac.map(([k, l]) => field(k, S.factors[k], [l, 0.1, 0, 30], "data-fac")).join("")}</div>
        <div class="row" style="margin-top:12px"><button class="btn quiet" id="resetFac">Startwerte wiederherstellen</button><button class="btn quiet" id="resetLearn">Gemerkte Schläge löschen</button><span id="resetMsg" role="status"></span></div></div>
      <div class="panel"><h2>Quellen</h2><p class="hint">Putter-Tabellen und Höhenregel beim Putten: <a href="https://sopedia.mywikis.eu/wiki/Putter_Charts" target="_blank" rel="noopener">SOPedia, Putter Charts</a>. Fotos und Werte bleiben auf deinem Gerät. Inoffizielles Fanprojekt.</p></div>`;
  }

  function render() {
    document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === S.tab));
    const setup = S.tab === "setup";
    $("#setup").hidden = !setup;
    $("#result").hidden = $("#inputs").hidden = setup;
    if (setup) { $("#feedback").hidden = true; renderSetup(); } else { renderInputs(); renderResult(); }
  }
  function go(tab) { S.tab = tab; check.clear(); save(); render(); }

  /* ---------- Bedienung ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const d = b.dataset;
    if (d.tab) go(d.tab);
    else if (d.go) go(d.go);
    else if (d.step) {
      const i = b.parentNode.querySelector("input"), s = +i.dataset.s;
      const n = Math.min(+i.dataset.max, Math.max(+i.dataset.min, (parseNum(i.value) || 0) + s * d.step));
      i.value = de(Math.round(n * 100) / 100, 2);
      i.dispatchEvent(new Event("input", { bubbles: true }));
    } else if ("flip" in d) {
      const i = b.parentNode.querySelector("input"); i.value = de(-(parseNum(i.value) || 0), 2).replace(/^-0$/, "0");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    } else if (d.side) { S.v.putt.sideSlope = +d.side; save(); renderInputs(); renderResult(); }
    else if (d.pick) { pick = d.pick; markPick(); }
    else if (b.id === "learn") {
      const p = parseNum($("#i-played").value), a = parseNum($("#i-actual").value);
      const k = p > 0 && a > 0 ? last.ratio(p, a) : null;
      if (!k || k < 0.4 || k > 2) { renderFeedback(k ? "Der Wert weicht zu stark ab. Bitte prüfen." : "Bitte Kraft und Weite eintragen."); return; }
      S.learn[last.key] = [...(S.learn[last.key] || []), k].slice(-9);
      save(); renderResult(); renderFeedback("Gemerkt.");
    } else if (b.id === "guess") {
      const w = S.clubs["1W"];
      if (!w) { $("#guessMsg").textContent = "Bitte zuerst die Weite für 1W eintragen."; return; }
      for (const [id, r] of Calc.CLUBS) if (!S.clubs[id]) S.clubs[id] = Math.round(w * r);
      save(); renderSetup(); $("#guessMsg").textContent = "Geschätzt. Bitte nach und nach durch echte Weiten ersetzen.";
    } else if (b.id === "resetFac") { S.factors = { ...Calc.DEFAULT_FACTORS }; save(); renderSetup(); $("#resetMsg").textContent = "Startwerte sind wieder da."; }
    else if (b.id === "resetLearn") { S.learn = {}; save(); $("#resetMsg").textContent = "Gemerkte Schläge gelöscht."; }
    else if (b.id === "photoBtn") $("#file").click();
    else if (b.id === "photoClose") { $("#photo").hidden = true; }
  });

  document.addEventListener("input", e => {
    const i = e.target, d = i.dataset;
    if (d.club) {
      const n = parseNum(i.value);
      if (n > 0) S.clubs[d.club] = n; else delete S.clubs[d.club];
      return save();
    }
    if (!(d.in || d.cal || d.fac || d.fb)) return;
    const n = i.value.trim() === "" && d.cal ? 0 : parseNum(i.value);
    const ok = Number.isFinite(n) && n >= +d.min && n <= +d.max;
    i.parentNode.classList.toggle("bad", !ok);
    i.setAttribute("aria-invalid", !ok);
    if (!ok || d.fb) return;
    if (d.in) {
      const v = S.v[S.tab]; v[d.in] = n;
      if (d.in === "lieMin" && v.lieMax < n) { v.lieMax = n; $("#i-lieMax").value = de(n); }
      if (d.in === "lieMax" && v.lieMin > n) { v.lieMin = n; $("#i-lieMin").value = de(n); }
      check.delete(d.in); i.parentNode.classList.remove("check"); renderResult();
    } else if (d.cal) S.cal[d.cal] = n;
    else S.factors[d.fac] = n;
    save();
  });
  document.addEventListener("change", e => {
    if (e.target.id === "putter") S.putter = e.target.value;
    else if (e.target.id === "club") S.club[S.tab] = e.target.value;
    else if (e.target.id === "file") { const f = e.target.files[0]; e.target.value = ""; if (f) openPhoto(f); return; }
    else return;
    save(); renderResult();
  });
  document.addEventListener("focusin", e => { if (e.target.matches(".num input,.plain")) e.target.select(); });

  function setDir(deg) {
    deg = ((Math.round(deg / 5) * 5) % 360 + 360) % 360;
    S.v[S.tab].windDir = deg; $("#needle").setAttribute("transform", `rotate(${deg} 75 75)`);
    $("#dial").setAttribute("aria-valuenow", deg); save(); renderResult();
  }
  function dialAt(e) {
    const r = $("#dial").getBoundingClientRect();
    setDir(Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) * 180 / Math.PI);
  }
  let turning = false;
  document.addEventListener("pointerdown", e => { if (e.target.closest("#dial")) { turning = true; dialAt(e); } });
  document.addEventListener("pointermove", e => { if (turning) dialAt(e); });
  document.addEventListener("pointerup", () => { turning = false; });
  document.addEventListener("pointercancel", () => { turning = false; });
  document.addEventListener("keydown", e => {
    if (e.target.id !== "dial") return;
    const s = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
    if (s) { e.preventDefault(); setDir(S.v[S.tab].windDir + s); }
  });

  /* ---------- Foto ---------- */
  let img = null, pick = "distance", box = null, scanId = 0;
  const NAMES = { distance: "Entfernung", height: "Höhe", windSpeed: "Wind", lieMin: "Untergrund" };
  const status = t => { $("#photoStatus").textContent = t; };
  function markPick() { document.querySelectorAll("[data-pick]").forEach(b => b.setAttribute("aria-pressed", b.dataset.pick === pick)); }
  function draw() {
    const c = $("#shot"), g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    if (box) { g.strokeStyle = "#ffe11a"; g.lineWidth = Math.max(2, c.width / 400); g.strokeRect(box.x, box.y, box.w, box.h); }
  }
  function apply(found) {
    if (!calcTab()) S.tab = "full";
    const v = S.v[S.tab];
    check.clear();
    for (const [k, n] of Object.entries(found)) if (k in v && n >= F[k][2] && n <= F[k][3]) { v[k] = n; check.add(k); }
    save(); render();
    return [...check].filter(k => NAMES[k]);
  }
  async function openPhoto(file) {
    const id = ++scanId;
    $("#photo").hidden = false; $("#photoMore").open = false; status("Foto wird gelesen …"); box = null; markPick();
    try { img = await createImageBitmap(file); }
    catch { status("Diese Datei ist kein lesbares Bild. Bitte PNG oder JPG wählen."); return; }
    const c = $("#shot"); c.width = img.width; c.height = img.height; draw();
    $("#photo").scrollIntoView({ block: "start" });
    try {
      const { found, raw } = await HudOcr.scan(img, p => id === scanId && status(`Foto wird gelesen … ${Math.round(p * 100)} %`));
      if (id !== scanId) return;
      console.debug("OCR", raw);
      const got = apply(found);
      const want = S.tab === "putt" ? ["distance", "height"] : Object.keys(NAMES);
      const miss = want.filter(k => !got.includes(k)).map(k => NAMES[k]);
      let t = got.length ? `Übernommen: ${got.map(k => NAMES[k]).join(", ")}. Bitte die gelb umrandeten Felder prüfen.` : "Keine Werte erkannt.";
      if (miss.length) t += ` Nicht gefunden: ${miss.join(", ")}.`;
      if (got.includes("height")) t += " Achte bei der Höhe auf das Minus, es wird leicht übersehen.";
      if (S.tab !== "putt") t += " Den Windpfeil bitte selbst einstellen.";
      status(t); $("#photoMore").open = miss.length > 0;
    } catch (e) { if (id === scanId) { console.error(e); status("Die Texterkennung konnte nicht starten. Du kannst die Werte von Hand eingeben."); } }
  }
  const pos = e => { const c = $("#shot"), r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  let from = null;
  $("#shot").addEventListener("pointerdown", e => { from = pos(e); e.target.setPointerCapture(e.pointerId); });
  $("#shot").addEventListener("pointermove", e => {
    if (!from) return;
    const c = $("#shot"), [px, py] = pos(e), x = Math.max(0, Math.min(c.width, px)), y = Math.max(0, Math.min(c.height, py));
    box = { x: Math.min(x, from[0]), y: Math.min(y, from[1]), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) }; draw();
  });
  $("#shot").addEventListener("pointercancel", () => { from = null; });
  $("#shot").addEventListener("pointerup", async () => {
    from = null;
    if (!img || !box || box.w < 6 || box.h < 6) return;
    const what = pick, id = ++scanId; status("Markierung wird gelesen …");
    try {
      const found = await HudOcr.readBox(img, box, what);
      if (id !== scanId) return;
      if (!found) return status("Darin war keine Zahl lesbar. Rahmen etwas größer ziehen oder den Wert eintippen.");
      const got = apply(found), text = Object.values(found).map(x => de(x, 2)).join(" bis ");
      status(got.length ? `Gelesen: ${text}. Bitte prüfen.` : `„${text}“ passt nicht zu diesem Feld.`);
    } catch (e) { console.error(e); status("Die Texterkennung konnte nicht starten. Bitte den Wert eintippen."); }
  });
  document.addEventListener("paste", e => {
    const f = [...e.clipboardData.files].find(f => f.type.startsWith("image/"));
    if (f) { e.preventDefault(); openPhoto(f); }
  });
  document.addEventListener("dragover", e => { e.preventDefault(); $("#drop").hidden = false; });
  document.addEventListener("dragleave", e => { if (!e.relatedTarget) $("#drop").hidden = true; });
  document.addEventListener("drop", e => { e.preventDefault(); $("#drop").hidden = true; const f = e.dataTransfer.files[0]; if (f) openPhoto(f); });

  render();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
