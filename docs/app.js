(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const KEY = "shot-online-caddie";
  const DEFAULTS = {
    tab: "putt", putter: "auen", club: { full: "auto", chip: "auto" },
    v: {
      full: { distance: 150, height: 0, windSpeed: 0, windDir: 0, spinV: 0, spinH: 0, lieMin: 98, lieMax: 100 },
      chip: { distance: 40, height: 0, windSpeed: 0, windDir: 0, spinV: 0, spinH: 0, lieMin: 90, lieMax: 100 },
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

  let weatherPic = "";             // Windanzeige aus dem Foto, als Vorlage neben dem Drehpfeil

  const de = (n, d = 1) => n.toLocaleString("de-DE", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const parseNum = t => /^-?\d+([.,]\d+)?$/.test(t.trim()) ? parseFloat(t.replace(",", ".")) : NaN;
  const calcTab = () => (S.tab === "setup" ? null : S.tab);
  const learnKey = (tab, id) => `${tab}:${id}`;
  const correction = key => Calc.learned(S.learn[key]);

  /* ---------- Eingabefelder ---------- */
  const F = {
    distance: ["Entfernung (y)", 1, 0.1, 700, "Zahl über der Fahne"], height: ["Höhe (m)", 0.1, -99, 99, "▲▼ über der Fahne, Minus = bergab"],
    spinV: ["⇕ Top+ Back−", 1, -30, 30], spinH: ["⇔ Rechts+ Links−", 1, -30, 30],
    windSpeed: ["Wind (m/s)", 0.1, 0, 30, ""], lieMin: ["Untergrund (%)", 1, 1, 100, "erste Zahl unter dem Ball"], lieMax: ["Untergrund bis (%)", 1, 1, 100, "zweite Zahl unter dem Ball"],
  };
  function field(name, value, [label, step, min, max, where], attr = "data-in") {
    const id = "i-" + name;
    return `<div class="f"><label for="${id}">${label}</label><div class="num${check.has(name) ? " check" : ""}">
      <button data-step="-1" tabindex="-1" aria-label="${label} verringern">−</button>
      <input id="${id}" ${attr}="${name}" inputmode="text" autocomplete="off" value="${value === 0 && attr !== "data-in" ? "" : de(value, 2)}" data-s="${step}" data-min="${min}" data-max="${max}">
      <button data-step="1" tabindex="-1" aria-label="${label} erhöhen">+</button>${name === "height" ? `<button data-flip aria-label="Vorzeichen wechseln">±</button>` : ""}</div>${where ? `<small>${where}</small>` : ""}</div>`;
  }
  // Räumlicher Pfeil wie im Spiel: flach gedreht, dann nach hinten gekippt, mit dunkler Unterkante
  const TILT = 0.62;
  function arrow(dir) {
    const shape = "M0 -52L38 -6H17V44H-17V-6H-38Z", turn = `scale(1 ${TILT}) rotate(${dir})`;
    return `<g class="arrow"><g transform="translate(0 9)"><path d="${shape}" transform="${turn}" fill="#1d4f94"/></g><g transform="translate(0 5)"><path d="${shape}" transform="${turn}" fill="#2f6fbe"/></g><path d="${shape}" transform="${turn}" fill="#74b4ff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></g>`;
  }
  function weather(v) {
    return `<div class="weather"><div class="wt">WEATHER</div>
      <div>${weatherPic ? `<img src="${weatherPic}" alt="Windanzeige aus deinem Foto">` : "<p>Pfeil drehen wie im Spiel</p>"}</div>
      <svg class="dial" id="dial" viewBox="-75 -62 150 124" role="slider" tabindex="0" aria-label="Windpfeil" aria-valuemin="0" aria-valuemax="359" aria-valuenow="${v.windDir}">
        <ellipse rx="68" ry="${68 * TILT}" cy="6" fill="#24301f" stroke="#7d8a78"/><path d="M0 -40V-58M1 -58h13v8h-13z" fill="#ffe11a" stroke="#fff"/><circle cy="54" r="4.5" fill="#fff"/>
        <g id="needle">${arrow(v.windDir)}</g></svg>${field("windSpeed", v.windSpeed, F.windSpeed)}</div>`;
  }

  const spinDot = v => `cx="${Math.max(-10, Math.min(10, v.spinH)) * 3.2}" cy="${-Math.max(-10, Math.min(10, v.spinV)) * 3.2}"`;
  function spinText(v) {
    const p = [];
    if (v.spinV) p.push(`${Math.abs(v.spinV)} ${v.spinV > 0 ? "Top" : "Back"}`);
    if (v.spinH) p.push(`${Math.abs(v.spinH)} ${v.spinH > 0 ? "rechts" : "links"}`);
    return p.join(", ") || "Mitte";
  }
  const BALL = '<defs><radialGradient id="sb" cx=".36" cy=".3"><stop stop-color="#fff"/><stop offset=".7" stop-color="#d3d8da"/><stop offset="1" stop-color="#8f979a"/></radialGradient><pattern id="dimple" width="11" height="11" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2" fill="#0002"/><circle cx="8.5" cy="8.5" r="2" fill="#0002"/></pattern></defs><circle r="48" fill="url(#sb)"/><circle r="47" fill="url(#dimple)"/>';
  function spin(v) {
    return `<div class="weather spin"><div class="wt">SPIN</div>
      <svg class="dial" id="ball" viewBox="-66 -62 132 124" role="img" aria-label="Golfball mit Spinpunkt">${BALL}
        <path d="M-40 0H40M0 -40V40" stroke="#0003"/><g font-size="11" fill="#fff" text-anchor="middle"><text y="-52">Top</text><text y="60">Back</text></g><circle id="dot" ${spinDot(v)} r="7" fill="#e0261c" stroke="#fff" stroke-width="2"/></svg>
      <div>${field("spinV", v.spinV, F.spinV)}${field("spinH", v.spinH, F.spinH)}</div></div>`;
  }

  function renderInputs() {
    const t = calcTab(); if (!t) return;
    const v = S.v[t];
    let h = `<h2><i>1</i>Werte aus dem Spiel eingeben</h2><div class="grid">`;
    h += field("distance", v.distance, F.distance) + field("height", v.height, F.height);
    if (t === "putt") {
      const opts = Object.entries(Calc.PUTTERS).map(([id, p]) => `<option value="${id}"${id === S.putter ? " selected" : ""}>${p.name}</option>`).join("");
      h += `<div class="f" style="grid-column:1/-1"><label for="putter">Putter</label><select id="putter">${opts}</select></div>`;
      const side = [[-3, "stark links"], [-1.5, "links"], [0, "gerade"], [1.5, "rechts"], [3, "stark rechts"]];
      h += `<div class="f" style="grid-column:1/-1"><span class="lab">Wohin fällt das Grün ab? (Raster: Alt+G)</span><div class="seg">${side.map(([n, l]) => `<button data-side="${n}" aria-pressed="${n === v.sideSlope}">${l}</button>`).join("")}</div></div>`;
    } else {
      h += weather(v) + spin(v) + field("lieMin", v.lieMin, F.lieMin) + (v.lieMax < 100 ? field("lieMax", v.lieMax, F.lieMax) : "");
      const list = t === "chip" ? Calc.CHIP_CLUBS : Calc.CLUBS.map(c => c[0]);
      h += `<div class="f"><label for="club">Schläger</label><select id="club"><option value="auto">Caddie wählt</option>${list.map(c => `<option${S.club[t] === c ? " selected" : ""}>${c}</option>`).join("")}</select></div>`;
    }
    $("#inputs").innerHTML = h + "</div>";
  }

  /* ---------- Ergebnis ---------- */
  function meter(p) {
    const x = n => 40 + n * 3.4;          // Balken wie im Spiel, 0 % bis 110 %
    return `<div class="meter"><svg viewBox="0 0 440 70" role="img" aria-label="Schlagbalken, Stopp bei ${Math.round(p)} Prozent">
      <g font-size="13" font-weight="700" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${[0, 50, 100].map(n => `<text x="${x(n)}" y="13">${n}%</text>`).join("")}</g>
      <rect x="2" y="18" width="436" height="32" fill="#141714" stroke="#6b706b" stroke-width="2"/>
      <rect x="${x(0)}" y="20" width="${x(p) - x(0)}" height="22" fill="#9a9d9a"/>
      <path d="M${x(0) - 34} 42h24v6h-24zM${x(0) + 10} 42h18v6h-18zM${x(100) + 14} 42h20v6h-20z" fill="#d8261c"/>
      <path d="M${x(0) - 3} 42h6v6h-6z" fill="#fff"/><path d="M${x(0) - 10} 42h7v6h-7zM${x(0) + 3} 42h7v6h-7zM${x(100) - 2} 42h16v6h-16z" fill="#ffd21a"/>
      ${[10, 20, 30, 40, 60, 70, 80, 90].map(n => `<path d="M${x(n)} 20v5M${x(n)} 43v5" stroke="#8c938c"/>`).join("")}
      ${[0, 50, 100].map(n => `<path d="M${x(n)} 19V49" stroke="#000" stroke-width="3"/><path d="M${x(n)} 19V49" stroke="#aeb4ae"/>`).join("")}
      <rect x="${x(p) - 4}" y="16" width="8" height="36" rx="2" fill="#fff" stroke="#000"/><path d="M${x(p)} 52l7 14h-14z" fill="#ffe11a" stroke="#000"/></svg></div>`;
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
    const weather = t === "putt" ? "" : `<div class="box"><small>WEATHER</small><svg viewBox="-60 -44 120 92" aria-hidden="true">${arrow(v.windDir)}</svg>${de(v.windSpeed)} m/s</div>`;
    const lie = t === "putt" ? `<div class="box"><small>GREEN</small>${ball}${v.sideSlope ? (v.sideSlope < 0 ? "◄ fällt" : "fällt ►") : "gerade"}</div>` : `<div class="box"><small>UNTERGRUND</small><svg viewBox="-50 -50 100 100" aria-hidden="true">${BALL}<circle ${spinDot(v)} r="8" fill="#e0261c"/></svg>${v.lieMin}%~${v.lieMax}%</div>`;
    return `<h2><i>2</i>So schlägst du</h2>${scene(t, v, r.aim)}<div class="hud"><div class="box shotbox"><strong>${Math.round(r.power)}%</strong>${badge(club)}</div>${weather}${lie}${meter(r.power)}</div>`;
  }
  const ball = `<svg viewBox="0 0 40 40" aria-hidden="true"><defs><radialGradient id="bl" cx=".35" cy=".3"><stop stop-color="#fff"/><stop offset="1" stop-color="#9ea5a8"/></radialGradient></defs><circle cx="20" cy="20" r="18" fill="url(#bl)"/><circle cx="20" cy="20" r="3" fill="#e0261c"/></svg>`;
  const badge = c => `<svg viewBox="0 0 48 48" style="height:46px" role="img" aria-label="Schläger ${c}"><circle cx="24" cy="24" r="21" fill="#2a7cca" stroke="#e8d24a" stroke-width="4"/><text x="24" y="30" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">${c}</text></svg>`;
  function aimText(aim, distance) {
    const li = (big, small) => `<li class="aim"><span>Zielen</span><b>${big}</b><em>${small}</em></li>`;
    if (Math.abs(aim) < 0.05) return li("Gerade", "direkt auf die Fahne, 0 Klicks");
    const n = Calc.aimClicks(aim, distance, Calc.degPerClick(S.cal)), left = aim < 0;
    const side = left ? "links" : "rechts", yards = `${de(Math.abs(aim), Math.abs(aim) < 3 ? 2 : 1)} y`;
    if (n === null) return li(`${left ? "◄ " : ""}${yards} ${side}${left ? "" : " ►"}`, "neben die Fahne. Klicks nennt die App nach der Messung unter „Meine Werte“");
    return li(`${left ? "◄ " : ""}${n}× ${side}${left ? "" : " ►"}`, `${n} ${n === 1 ? "Klick" : "Klicks"} nach ${side}, das sind ${yards} neben die Fahne`);
  }
  const strike = p => `<li><span>Schlag</span><b>${Math.round(p)}&nbsp;%</b><em>Leertaste zum Starten, bei ${Math.round(p)}&nbsp;% und wieder bei 0&nbsp;%</em></li>`;
  const spinStep = v => `<li><span>Spin</span><b>${spinText(v)}</b><em>${v.spinV || v.spinH ? "mit Umschalt + Pfeiltasten einstellen" : "roten Punkt in der Ballmitte lassen"}</em></li>`;

  function renderResult() {
    const t = calcTab(); if (!t) return;
    const v = S.v[t], el = $("#result");
    last = null; delete $("#mini").dataset.ready;
    let h;
    if (t === "putt") {
      const key = learnKey("putt", S.putter), corr = correction(key);
      const r = Calc.putt({ ...v, putter: S.putter, correction: corr, factors: S.factors });
      last = { key, power: Math.round(r.power), ratio: (p, a) => Calc.puttRatio({ putter: S.putter, power: p, height: v.height }, a) };
      h = `${hud(t, v, r, "PT")}<div class="pad"><div class="card"><ol class="steps">${aimText(r.aim, v.distance)}${strike(r.power)}</ol></div>`;
      h += r.notes.map(n => `<p class="note warn">${n}</p>`).join("");
      h += `<p class="note">${corr === 1 ? "Tabelle" : "Tabelle mit deiner Anpassung"}: ${de(r.base)} %${r.slope ? `, Höhe: ${r.slope > 0 ? "+" : "−"}${de(Math.abs(r.slope))} %` : ""}.${v.sideSlope ? " Die Zielkorrektur für das Quergefälle ist geschätzt." : ""}${learned(key)}</p>`;
    } else {
      const ids = t === "chip" ? Calc.CHIP_CLUBS : Calc.CLUBS.map(c => c[0]);
      const pick = S.club[t] === "auto" ? ids : [S.club[t]];
      const clubs = pick.map(id => ({ id, max: S.clubs[id] || 0 }));
      const input = { ...v, lie: (v.lieMin + v.lieMax) / 2, factors: S.factors };
      const corr = Object.fromEntries(ids.map(id => [id, correction(learnKey(t, id))]));
      const r = Calc.pickClub(input, clubs, corr);
      if (!r) {
        el.innerHTML = S.clubs["1W"] || pick.length === 1
          ? `<h2>Es fehlt noch eine Schlägerweite</h2><div class="pad"><p style="margin-top:0">Wie weit ${pick.length > 1 ? "gehen deine Schläger" : "geht dein " + pick[0]} bei 100 %?</p><button class="btn" data-go="setup">Weiten eintragen</button></div>`
          : `<h2>Eine Zahl fehlt noch</h2><div class="pad"><label class="ask" for="first">Wie viele Yards schlägst du mit dem <b>Driver (1W)</b> bei 100 %?</label><div class="row"><input class="plain" id="first" inputmode="decimal" autocomplete="off" placeholder="z. B. 280"><button class="btn" id="firstGo">Los geht's</button></div><button class="more" data-guide>Weiß ich nicht, zeig mir, wie ich das messe</button><p class="note" id="firstMsg">Die anderen Schläger schätzt die App daraus. Genaue Weiten kannst du später unter „Meine Werte“ eintragen.</p></div>`;
        renderFeedback(); return;
      }
      const key = learnKey(t, r.club), max = S.clubs[r.club];
      last = { key, power: Math.round(r.power), ratio: (p, a) => Calc.shotRatio({ ...input, clubMax: max, power: p }, a) };
      h = `${hud(t, v, r, r.club)}<div class="pad"><div class="card"><ol class="steps"><li><span>Schläger</span><b>${r.club}</b><em>mit Bild↑ und Bild↓ wechseln</em></li>
        ${aimText(r.aim, Math.min(v.distance, r.carried || v.distance))}${spinStep(v)}${strike(r.power)}</ol></div>`;
      if (r.short > 0.5) h += `<p class="note warn">Die Fahne ist zu weit weg. Bei 100 % bleiben etwa ${Math.round(r.short)} y übrig.</p>`;
      const spread = r.carried * (v.lieMax - v.lieMin) / (v.lieMax + v.lieMin);
      h += `<p class="note">Spielt sich wie ${de(r.playsLike, 0)} y. Der Untergrund streut um etwa ±${de(spread, 0)} y.${guessed(v)}${learned(key)}</p>`;
    }
    el.innerHTML = h + "</div>";
    const mini = $("#mini");
    mini.innerHTML = `<b>${t === "putt" ? "PT" : el.querySelector(".steps b").textContent}</b><strong>${last.power}%</strong><span>${el.querySelector(".steps .aim b").textContent}</span>`;
    mini.dataset.ready = "1";
    renderFeedback();
  }
  // Nennt nur Einflüsse, die gerade wirken und noch auf dem geschätzten Startwert stehen
  function guessed(v) {
    const same = k => S.factors[k] === Calc.DEFAULT_FACTORS[k], a = v.windDir * Math.PI / 180, along = v.windSpeed * Math.cos(a), out = [];
    if (v.height && same(v.height > 0 ? "heightUp" : "heightDown")) out.push("Höhe");
    if ((Math.abs(along) > 0.05 && same(along > 0 ? "windTail" : "windHead")) || (Math.abs(v.windSpeed * Math.sin(a)) > 0.05 && same("windCross"))) out.push("Wind");
    if ((v.spinV && same("spinLength")) || (v.spinH && same("spinSide"))) out.push("Spin");
    return out.length ? ` Noch geschätzt: ${out.join(", ")}. Messen kannst du das mit der Einführung unter „Meine Werte“.` : "";
  }
  function learned(key) {
    const n = (S.learn[key] || []).length;
    if (!n) return "";
    if (n < Calc.LEARN_MIN) return ` ${n} von ${Calc.LEARN_MIN} Schlägen gemerkt, danach passt sich die Rechnung an.`;
    const d = Math.round((correction(key) - 1) * 100);
    return ` Aus ${n} Schlägen gelernt: ${d === 0 ? "keine Abweichung" : `Ball geht ${Math.abs(d)} % ${d > 0 ? "weiter" : "kürzer"}`}.`;
  }

  function renderFeedback(msg = "") {
    const el = $("#feedback");
    el.hidden = !last; if (!last) return;
    el.innerHTML = `<h2>Ball zu kurz oder zu weit?</h2><details${msg ? " open" : ""}><summary>Echte Weite eintragen, ab 3 Schlägen passt sich die App an</summary><p class="hint">Damit passt sich die Rechnung an deinen Schläger an. Bei eingelochten Bällen überspringen.</p>
      <div class="grid">${field("played", last.power, ["Gespielte Kraft (%)", 1, 1, 110], "data-fb")}${field("actual", 0, ["Tatsächliche Weite (y)", 1, 0.1, 700], "data-fb")}</div>
      <div class="row" style="margin-top:12px"><button class="btn quiet" id="learn">Schlag merken</button>${(S.learn[last.key] || []).length ? `<button class="btn quiet" id="unlearn">Letzten löschen</button>` : ""}<span role="status">${msg}</span></div></details>`;
  }

  /* ---------- Meine Werte ---------- */
  function renderSetup() {
    const fac = [
      ["heightUp", "Bergauf: + y je Meter"], ["heightDown", "Bergab: − y je Meter"],
      ["windHead", "Gegenwind: − % je m/s"], ["windTail", "Rückenwind: + % je m/s"],
      ["windCross", "Seitenwind: % Abdrift je m/s"], ["spinLength", "Top/Back: % Weite je Klick"], ["spinSide", "Seitenspin: % Kurve je Klick"], ["breakFactor", "Putt: Stärke Quergefälle"],
    ];
    $("#setup").innerHTML = `
      <div class="panel intro"><h2>Einführung</h2><div class="row"><p>Miss deine Werte auf der Abschlagbahn, Schritt für Schritt mit Bildern.</p><button class="btn" data-guide>Einführung starten</button></div></div>
      <div class="panel"><h2>Weite bei 100 %</h2>
        <p class="hint">Diese Weiten hängen von deinem Level, deinen Stats und Schlägern ab. Du findest sie auf der Abschlagbahn bei Ceridwen: ohne Wind, vom Tee, genau 100 % und 0 %.</p>
        <div class="clubs">${Calc.CLUBS.map(([id]) => `<div class="f"><label for="c-${id}">${id} (y)</label><input class="plain" id="c-${id}" data-club="${id}" inputmode="decimal" autocomplete="off" value="${S.clubs[id] ? de(S.clubs[id]) : ""}"></div>`).join("")}</div>
        <div class="row" style="margin-top:12px"><button class="btn quiet" id="guess">Rest aus 1W schätzen</button><span id="guessMsg" role="status"></span></div></div>
      <div class="panel"><h2>Ziel-Klicks messen</h2><details><summary>Einmal messen, dann zeigt die App Klicks statt Yards</summary>
        <p class="hint">Ziel auf die Fahne, drück z. B. 10-mal nach rechts und schätze am Raster (F12), wie viele Yards der Zielkreis gewandert ist.</p>
        <div class="grid">${field("clicks", S.cal.clicks, ["Anzahl Klicks", 1, 0, 500], "data-cal")}${field("distance", S.cal.distance, ["Entfernung Zielkreis (y)", 1, 0, 700], "data-cal")}${field("offset", S.cal.offset, ["Zielkreis gewandert (y)", 1, 0, 300], "data-cal")}</div></details></div>
      <div class="panel"><h2>Wind, Höhe, Spin und Gefälle</h2><details><summary>Nur ändern, wenn Schläge regelmäßig abweichen</summary>
        <p class="hint">Dafür gibt es keine offiziellen Zahlen. Die Startwerte sind geschätzt. Stell sie nach, wenn deine Schläge regelmäßig abweichen.</p>
        <div class="grid">${fac.map(([k, l]) => field(k, S.factors[k], [l, 0.1, 0, 30], "data-fac")).join("")}</div>
        <div class="row" style="margin-top:12px"><button class="btn quiet" id="resetFac">Startwerte wiederherstellen</button><button class="btn quiet" id="resetLearn">Gemerkte Schläge löschen</button><span id="resetMsg" role="status"></span></div></details></div>
      <div class="panel"><h2>Quellen</h2><p class="hint">Putter-Tabellen und Höhenregel beim Putten: <a href="https://sopedia.mywikis.eu/wiki/Putter_Charts" target="_blank" rel="noopener">SOPedia, Putter Charts</a>. Fotos und Werte bleiben auf deinem Gerät. Inoffizielles Fanprojekt.</p></div>`;
  }

  /* ---------- Einführung Abschlagbahn ---------- */
  const M = { wind: 5, spin: 5 };   // Einstellungen der Testschläge
  let step = 0;
  const inp = (label, attr, key, val, min, max) => `<label class="f"><span class="lab">${label}</span><span class="num"><input data-${attr}="${key}" data-min="${min}" data-max="${max}" inputmode="decimal" autocomplete="off" value="${val ? de(val, 2) : ""}"></span></label>`;
  const pic = (inner, box = "0 0 460 170") => `<svg class="pic" viewBox="${box}" aria-hidden="true">${inner}</svg>`;
  const T = (x, y, t, size = 14, fill = "#fff") => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="700" fill="${fill}" stroke="#000" stroke-width="3" paint-order="stroke">${t}</text>`;
  const range = (inner, far = [100, 200, 300]) => `<rect width="460" height="170" fill="#4f9f3a"/><rect width="460" height="44" fill="#8cc8f0"/><path d="M0 44q60 -16 120 0t120 0t120 0t120 0v8H0z" fill="#1f5420"/><path d="M190 48h80L400 170H60z" fill="#6cc24d"/>${far.map((y, i) => { const v = 138 - i * 34, h = 92 - i * 22; return `<path d="M${230 - h - 14} ${v}H${230 + h + 14}" stroke="#fff" stroke-dasharray="4 5" opacity=".8"/>${T(230 + h + 34, v + 5, y + "y", 13)}`; }).join("")}${inner}`;
  const golfer = (x, y) => `<g transform="translate(${x} ${y})"><circle cy="-46" r="8" fill="#f0c9a0"/><path d="M-9 -48q9 -14 18 0z" fill="#d8261c"/><path d="M-9 -37h18l3 22h-24z" fill="#2a7cca"/><path d="M-8 -15h7V6h-7zM1 -15h7V6H1z" fill="#333"/><path d="M4 -30L22 -10L32 5" stroke="#ddd" stroke-width="3" fill="none"/></g>`;
  const key = (x, y, w, t) => `<rect x="${x - w / 2}" y="${y - 15}" width="${w}" height="30" rx="5" fill="#e9ecee" stroke="#555" stroke-width="2"/><rect x="${x - w / 2 + 3}" y="${y - 13}" width="${w - 6}" height="22" rx="4" fill="#fff"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="13" font-weight="700" fill="#222">${t}</text>`;
  const need = '<p class="warn">Trag zuerst in Schritt 4 die Weite für 1W ein.</p>';

  const GUIDE = [
    { title: "Zur Abschlagbahn gehen", pic: () => pic(`<rect width="460" height="170" fill="#6cae4d"/><path d="M0 120Q150 90 250 110T460 80V170H0z" fill="#d9cda5"/><rect x="300" y="26" width="120" height="66" rx="4" fill="#efe9da" stroke="#7b6a48" stroke-width="3"/><path d="M288 30L360 4L432 30z" fill="#a33a2b"/>${T(360, 60, "Training", 16)}<path d="M205 104h80" stroke="#ffe11a" stroke-width="5" stroke-dasharray="9 6"/><path d="M285 94l18 10l-18 10z" fill="#ffe11a"/>${golfer(90, 130)}<g transform="translate(180 122)"><circle cy="-46" r="9" fill="#f0c9a0"/><path d="M-11 -46q11 -20 22 0v14h-4v-12h-14v12h-4z" fill="#7a4a22"/><path d="M-9 -36h18l8 40h-34z" fill="#c43c8a"/></g>${T(180, 58, "Ceridwen", 15, "#ffe11a")}`),
      body: () => "<p>Sprich auf dem Platz mit <b>Ceridwen</b> und wähle die <b>Abschlagbahn</b>. Dort kannst du ohne Runde und ohne Zeitdruck üben.</p>" },
    { title: "Wetter auf neutral stellen", pic: () => pic(`<rect width="460" height="170" fill="#24601a"/><rect x="60" y="22" width="340" height="126" rx="9" fill="#10180f" stroke="#e4e7e8" stroke-width="3"/>${T(230, 46, "WEATHER", 15)}<circle cx="145" cy="86" r="17" fill="#ffc928"/><g stroke="#ffc928" stroke-width="4">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M145 62V55" transform="rotate(${a} 145 86)"/>`).join("")}</g>${T(145, 134, "Sonne", 16)}${T(305, 100, "0", 40, "#ffa726")}${T(305, 134, "m/s Wind", 16)}`),
      body: () => "<p>Stell an der Abschlagbahn <b>Sonne</b> und <b>Windstärke 0</b> ein. So misst du nur deinen Schläger und nicht das Wetter.</p>" },
    { title: "So schlägst du sauber", pic: () => `<div class="hud">${meter(100)}</div>` + pic(`<rect width="460" height="76" fill="#24601a"/>${key(90, 26, 120, "Leertaste")}${key(230, 26, 120, "Leertaste")}${key(370, 26, 120, "Leertaste")}${T(90, 64, "1. Start")}${T(230, 64, "2. bei 100 %", 14, "#ffe11a")}${T(370, 64, "3. bei 0 %", 14, "#ffe11a")}`, "0 0 460 76"),
      body: () => "<p>Lass den roten Spin-Punkt in der Ballmitte. Drück dreimal die Leertaste: <b>Start</b>, genau bei <b>100 %</b>, genau bei <b>0 %</b>.</p><p>Hast du die 100 oder die 0 verfehlt? Dann zählt der Schlag nicht, einfach noch einmal.</p>" },
    { title: "Weiten messen und eintragen", pic: () => pic(range(`<path d="M230 160Q205 20 238 66" stroke="#fff" stroke-width="3" fill="none" stroke-dasharray="7 5"/><circle cx="238" cy="68" r="6" fill="#fff" stroke="#555"/>${T(150, 72, "280y", 24, "#ffa726")}${golfer(200, 162)}`)),
      body: () => `<p>Schlag jeden Schläger <b>dreimal</b> und trag die mittlere Weite ein. Wenn du wenig Zeit hast, reicht erst mal <b>1W</b>.</p><div class="clubs">${Calc.CLUBS.map(([id]) => `<label class="f"><span class="lab">${id} (y)</span><input class="plain" data-club="${id}" inputmode="decimal" autocomplete="off" value="${S.clubs[id] ? de(S.clubs[id]) : ""}"></label>`).join("")}</div><div class="row" style="margin-top:12px"><button class="btn quiet" id="guessG">Rest aus 1W schätzen</button></div>` },
    { title: "Ziel-Klicks messen", pic: () => pic(range(`<path d="M230 158L230 72" stroke="#fff" stroke-dasharray="5 5" stroke-width="2"/><path d="M230 158L290 72" stroke="#ffe11a" stroke-dasharray="5 5" stroke-width="2.5"/><ellipse cx="230" cy="72" rx="15" ry="6" fill="none" stroke="#fff" stroke-width="2"/><ellipse cx="290" cy="72" rx="15" ry="6" fill="none" stroke="#ff3b2f" stroke-width="4"/>${T(262, 58, "20y ►", 14, "#ffe11a")}${key(90, 90, 44, "►")}${T(90, 126, "10× drücken")}`, [])),
      body: () => `<p>Richte den Zielkreis geradeaus. Drück <b>10-mal nach rechts</b> und schätze am Raster (F12), wie viele Yards er gewandert ist. Danach zeigt die App dir Klicks statt Yards.</p><div class="grid">${inp("Anzahl Klicks", "cal", "clicks", S.cal.clicks || (S.cal.clicks = 10), 0, 500)}${inp("Entfernung Zielkreis (y)", "cal", "distance", S.cal.distance, 0, 700)}${inp("Gewandert (y)", "cal", "offset", S.cal.offset, 0, 300)}</div>` },
    { title: "Wind messen", pic: () => pic(`<rect width="460" height="170" fill="#24601a"/>${[[180, "Gegenwind", 85], [0, "Rückenwind", 230], [90, "Seitenwind", 375]].map(([d, t, x]) => `<ellipse cx="${x}" cy="76" rx="62" ry="42" fill="#10180f" stroke="#7d8a78"/><g transform="translate(${x} 74)">${arrow(d)}</g>${T(x, 150, t, 15)}`).join("")}`),
      body: () => (S.clubs["1W"] ? "" : need) + `<p>Stell Wind ein und schlag wieder mit dem <b>1W</b> bei 100 %. Beim Seitenwind zählt, wie weit der Ball neben der Linie liegt.</p><div class="grid">${inp("Eingestellter Wind (m/s)", "m", "wind", M.wind, 1, 30)}${inp("Weite bei Gegenwind (y)", "m", "windHead", M.windHead, 1, 700)}${inp("Weite bei Rückenwind (y)", "m", "windTail", M.windTail, 1, 700)}${inp("Seitenwind: daneben (y)", "m", "windCross", M.windCross, 0, 300)}</div><p class="note" id="mOut" role="status"></p>` },
    { title: "Spin messen", pic: () => pic(`<rect width="460" height="170" fill="#24601a"/>${[[0, 22, "5× Back", 130], [22, 0, "5× rechts", 330]].map(([x, y, t, cx]) => `<g transform="translate(${cx} 68)">${BALL}<path d="M0 0L${x} ${y}" stroke="#e0261c" stroke-width="3" stroke-dasharray="3 3"/><circle cx="${x}" cy="${y}" r="8" fill="#e0261c" stroke="#fff" stroke-width="2"/></g>${T(cx, 150, t, 16)}`).join("")}`),
      body: () => (S.clubs["1W"] ? "" : need) + `<p>Stell den Wind zurück auf 0. Setz den Punkt mit <b>Umschalt + Pfeiltasten</b> und schlag mit dem <b>1W</b> bei 100 %: einmal mit Backspin, einmal mit Spin nach rechts.</p><div class="grid">${inp("Spin-Klicks", "m", "spin", M.spin, 1, 30)}${inp("Weite mit Backspin (y)", "m", "spinLength", M.spinLength, 1, 700)}${inp("Spin rechts: daneben (y)", "m", "spinSide", M.spinSide, 0, 300)}</div><p class="note" id="mOut" role="status"></p>` },
    { title: "Fertig", pic: () => pic(range(`<path d="M230 78V34" stroke="#fff" stroke-width="3"/><path d="M231 34h30v18h-30z" fill="#ffe11a"/><ellipse cx="230" cy="79" rx="6" ry="2.5" fill="#102010"/>${T(230, 126, "Viel Erfolg!", 26, "#ffa726")}`, [])),
      body: () => `<p>${S.clubs["1W"] ? "Deine Werte sind gespeichert. Der Caddie rechnet jetzt mit deinen eigenen Weiten." : "Es fehlt noch die Weite für 1W. Du kannst sie jederzeit unter „Meine Werte“ nachtragen."}</p><p>Wenn du neue Schläger hast oder im Level steigst, miss einfach noch einmal.</p>` },
  ];
  // Welche Messung welchen Faktor ergibt: Art, Einheit der Schritte, Beschreibung
  const TESTS = { windHead: ["less", "wind", "Gegenwind", "−", "m/s"], windTail: ["more", "wind", "Rückenwind", "+", "m/s"], windCross: ["side", "wind", "Seitenwind", "", "m/s"], spinLength: ["less", "spin", "Backspin", "−", "Klick"], spinSide: ["side", "spin", "Seitenspin", "", "Klick"] };
  function applyTests() {
    const out = [];
    for (const [k, [kind, unit, name, sign, per]] of Object.entries(TESTS)) {
      if (M[k] === undefined || !document.querySelector(`[data-m="${k}"]`)) continue;
      const f = Calc.measure(kind, M[k], S.clubs["1W"], M[unit]);
      if (f === null) out.push(`${name}: Der Wert passt nicht zu deiner 1W-Weite.`);
      else { S.factors[k] = f; out.push(`${name}: ${sign}${de(f)} % je ${per}, übernommen.`); }
    }
    save(); $("#mOut").textContent = out.join(" ");
  }
  function renderGuide() {
    const g = GUIDE[step], n = GUIDE.length;
    // Eigene IDs, sonst greifen die Farbverläufe auf ausgeblendete Teile der Seite zu
    const art = g.pic().replace(/id="/g, 'id="g-').replace(/url\(#/g, "url(#g-");
    $("#guide").innerHTML = `<div class="bar"><h2>Einführung Abschlagbahn</h2><button class="link" id="gClose">Schließen</button></div>
      <div class="art">${art}</div><div class="gbody"><h3 tabindex="-1"><i>${step + 1}</i>${g.title}</h3>${g.body()}</div>
      <div class="gnav"><button class="btn quiet" id="gBack"${step ? "" : " disabled"}>Zurück</button><span>${step + 1} von ${n}</span><button class="btn" id="gNext">${step === n - 1 ? "Zum Rechner" : "Weiter"}</button></div>`;
    $("#guide").scrollTop = 0; $("#guide h3").focus();
  }
  function openGuide() { step = 0; if (!$("#guide").open) $("#guide").showModal(); renderGuide(); }

  function render() {
    document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === S.tab));
    const setup = S.tab === "setup";
    $("#setup").hidden = !setup;
    $("#result").hidden = $("#inputs").hidden = setup;
    if (setup) $("#mini").hidden = true;
    if (setup) { $("#feedback").hidden = true; renderSetup(); } else { renderInputs(); renderResult(); }
  }
  function go(tab) { S.tab = tab; check.clear(); weatherPic = ""; save(); render(); }

  /* ---------- Bedienung ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const d = b.dataset;
    if (d.tab) go(d.tab);
    else if ("guide" in d) openGuide();
    else if (b.id === "gClose") $("#guide").close();
    else if (b.id === "gBack") { step--; renderGuide(); }
    else if (b.id === "gNext") { if (step < GUIDE.length - 1) { step++; renderGuide(); } else { S.tab = "full"; $("#guide").close(); } }
    else if (b.id === "guessG") { const w = S.clubs["1W"]; if (w) for (const [id, r] of Calc.CLUBS) if (!S.clubs[id]) S.clubs[id] = Math.round(w * r); save(); renderGuide(); }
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
    } else if (b.id === "unlearn") {
      S.learn[last.key] = S.learn[last.key].slice(0, -1); save(); renderResult(); renderFeedback("Letzter Schlag gelöscht.");
    } else if (b.id === "guess") {
      const w = S.clubs["1W"];
      if (!w) { $("#guessMsg").textContent = "Bitte zuerst die Weite für 1W eintragen."; return; }
      for (const [id, r] of Calc.CLUBS) if (!S.clubs[id]) S.clubs[id] = Math.round(w * r);
      save(); renderSetup(); $("#guessMsg").textContent = "Geschätzt. Bitte nach und nach durch echte Weiten ersetzen.";
    } else if (b.id === "firstGo") {
      const n = parseNum($("#first").value);
      if (!(n >= 50 && n <= 700)) { $("#firstMsg").textContent = "Bitte eine Weite zwischen 50 und 700 Yards eintragen."; return; }
      for (const [id, r] of Calc.CLUBS) if (!S.clubs[id]) S.clubs[id] = Math.round(n * r);
      save(); renderResult();
    } else if (b.id === "mini") $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
    else if (b.id === "resetFac") { S.factors = { ...Calc.DEFAULT_FACTORS }; save(); renderSetup(); $("#resetMsg").textContent = "Startwerte sind wieder da."; }
    else if (b.id === "resetLearn") { S.learn = {}; save(); $("#resetMsg").textContent = "Gemerkte Schläge gelöscht."; }
    else if (b.id === "photoBtn") {
      if (!calcTab()) go("full");
      $("#photo").hidden = false; $("#photoHelp").hidden = false; $("#photoMore").hidden = true; status("");
      $("#photo").scrollIntoView({ block: "start" });
    } else if (b.id === "choose") $("#file").click();
    else if (b.id === "photoClose") { $("#photo").hidden = true; }
  });

  document.addEventListener("input", e => {
    const i = e.target, d = i.dataset;
    if (d.club) {
      const n = parseNum(i.value);
      if (n > 0) S.clubs[d.club] = n; else delete S.clubs[d.club];
      return save();
    }
    if (!(d.in || d.cal || d.fac || d.fb || d.m)) return;
    if (d.m && i.value.trim() === "") { delete M[d.m]; i.parentNode.classList.remove("bad"); return applyTests(); }
    const n = i.value.trim() === "" && d.cal ? 0 : parseNum(i.value);
    const ok = Number.isFinite(n) && n >= +d.min && n <= +d.max;
    i.parentNode.classList.toggle("bad", !ok);
    i.setAttribute("aria-invalid", !ok);
    if (!ok || d.fb) return;
    if (d.m) { M[d.m] = n; return applyTests(); }
    if (d.in) {
      const v = S.v[S.tab]; v[d.in] = n;
      if (d.in === "lieMin" && v.lieMax < n) { v.lieMax = n; const m = $("#i-lieMax"); if (m) m.value = de(n); }
      if (d.in === "lieMax" && v.lieMin > n) { v.lieMin = n; $("#i-lieMin").value = de(n); }
      if (d.in === "spinV" || d.in === "spinH") moveDot(v);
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
    S.v[S.tab].windDir = deg; $("#needle").innerHTML = arrow(deg);
    $("#dial").setAttribute("aria-valuenow", deg); save(); renderResult();
  }
  function dialAt(e) {
    const r = $("#dial").getBoundingClientRect();
    setDir(Math.atan2(e.clientX - r.left - r.width / 2, (r.top + r.height / 2 - e.clientY) / TILT) * 180 / Math.PI);
  }
  function moveDot(v) { const d = $("#dot"); d.setAttribute("cx", Math.max(-10, Math.min(10, v.spinH)) * 3.2); d.setAttribute("cy", -Math.max(-10, Math.min(10, v.spinV)) * 3.2); }
  function ballAt(e) {
    const r = $("#ball").getBoundingClientRect(), k = 132 / r.width / 3.2, lim = n => Math.max(-10, Math.min(10, Math.round(n))) || 0;
    const v = S.v[S.tab];
    v.spinH = lim((e.clientX - r.left - r.width / 2) * k); v.spinV = lim((r.top + r.height / 2 - e.clientY) * k);
    $("#i-spinH").value = de(v.spinH); $("#i-spinV").value = de(v.spinV); moveDot(v); save(); renderResult();
  }
  let turning = false, spinning = false;
  document.addEventListener("pointerdown", e => { if (e.target.closest("#dial")) { turning = true; dialAt(e); } else if (e.target.closest("#ball")) { spinning = true; ballAt(e); } });
  document.addEventListener("pointermove", e => { if (turning) dialAt(e); else if (spinning) ballAt(e); });
  document.addEventListener("pointerup", () => { turning = spinning = false; });
  document.addEventListener("pointercancel", () => { turning = spinning = false; });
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
  function cutWeather() {
    const c = document.createElement("canvas"), w = img.width * 0.16, h = img.height * 0.09;
    c.width = 320; c.height = Math.round(320 * h / w);
    c.getContext("2d").drawImage(img, img.width * 0.18, img.height * 0.865, w, h, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  }
  async function openPhoto(file) {
    weatherPic = "";
    const id = ++scanId;
    if ($("#guide").open) $("#guide").close();
    $("#photo").hidden = false; $("#photoHelp").hidden = true; $("#photoMore").hidden = false; $("#photoMore").open = false; status("Foto wird gelesen …"); box = null; markPick();
    try { img = await createImageBitmap(file); }
    catch { status("Diese Datei ist kein lesbares Bild. Bitte PNG oder JPG wählen."); return; }
    const c = $("#shot"); c.width = img.width; c.height = img.height; draw();
    $("#photo").scrollIntoView({ block: "start" });
    try {
      const { found, raw, fromHole } = await HudOcr.scan(img, p => id === scanId && status(`Foto wird gelesen … ${Math.round(p * 100)} %`), { tee: S.tab === "full" });
      if (id !== scanId) return;
      console.debug("OCR", raw);
      weatherPic = cutWeather();
      const got = apply(found);
      const want = S.tab === "putt" ? ["distance", "height"] : Object.keys(NAMES);
      const miss = want.filter(k => !got.includes(k)).map(k => NAMES[k]);
      let t = got.length ? `Übernommen: ${got.map(k => NAMES[k]).join(", ")}. Bitte die gelb umrandeten Felder prüfen.` : "Keine Werte erkannt.";
      if (miss.length) t += ` Nicht gefunden: ${miss.join(", ")}.`;
      if (got.includes("height")) t += " Achte bei der Höhe auf das Minus, es wird leicht übersehen.";
      if (fromHole) t += " Die Entfernung ist die Lochlänge und gilt nur am Abschlag.";
      if (S.tab !== "putt") t += " Den Windpfeil bitte so drehen wie im Bild im Kasten WEATHER.";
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

  // Kurzfassung unten einblenden, solange das Ergebnis nicht zu sehen ist
  new IntersectionObserver(([x]) => { $("#mini").hidden = x.isIntersecting || !$("#mini").dataset.ready || S.tab === "setup"; }, { threshold: 0.5 }).observe($("#result"));
  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "first") $("#firstGo").click(); });

  $("#guide").addEventListener("close", () => { save(); render(); });

  render();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
