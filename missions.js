(() => {
  'use strict';
  const view = document.getElementById('view');
  const statusEl = document.getElementById('statusText');
  const headingEl = document.getElementById('headingReadout');
  const altitudeEl = document.getElementById('hudAltitude');
  const speedEl = document.getElementById('hudSpeed');
  const flightNumber = document.querySelector('.mission > span:first-child b');
  if (!view || !statusEl) return;

  const STORE_KEY = 'havik-flight-career-v2';
  const missions = [
    { id: 'patrol', name: 'PATROUILLE 274', heading: 274, altitude: 350, speed: [34, 68], evasive: false, summary: 'Vertrek vanaf baan 000°. Vlieg op 274° tot minimaal 350 ft en land daarna veilig op baan 274°.' },
    { id: 'scouts', name: 'VIJANDELIJKE VERKENNERS', heading: 0, altitude: 500, speed: [38, 64], evasive: true, summary: 'Vlieg op 000° tot 500 ft. Ontwijk de verkenners met een bocht van minstens 30° en keer terug naar 000° voor de landing.' },
    { id: 'crosswind', name: 'MOEILIJKE NAVIGATIE', heading: 274, altitude: 700, speed: [38, 60], evasive: true, summary: 'Bereik 700 ft, maak een ontwijkmanoeuvre van 30° en herstel koers 274° voor een beheerste landing.' },
    { id: 'homeward', name: 'TERUGKEER ONDER DRUK', heading: 0, altitude: 850, speed: [40, 58], evasive: true, summary: 'Klim naar 850 ft, ontwijk de vijandelijke formatie en land op baan 000° met 40–58 kt.' },
    { id: 'final', name: 'ESKORTEDOORVLUCHT', heading: 274, altitude: 1000, speed: [40, 56], evasive: true, summary: 'Vlieg tot 1.000 ft, wijk minstens 30° uit, herstel 274° en land veilig op de tankbaan.' }
  ];
  function readCareer() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || { completed: 0, medals: [] }; }
    catch { return { completed: 0, medals: [] }; }
  }
  const career = readCareer();
  let missionIndex = Math.max(0, Number(career.completed) || 0);
  let inFlight = false, startTime = 0, maxAltitude = 0, maxCourseDeviation = 0, wasEvasive = false;
  let awardPending = false, lastText = '';

  const uiStyle = document.createElement('style');
  uiStyle.textContent = `
    #missionCard{position:absolute;z-index:7;right:16px;top:66px;width:min(290px,calc(100% - 32px));padding:11px 13px;border:1px solid rgba(228,169,92,.62);border-radius:8px;background:rgba(20,27,24,.9);color:#e8e2c9;font:500 11px/1.5 'DM Mono',monospace;backdrop-filter:blur(8px);pointer-events:none}
    #missionCard strong,#missionCard span,#missionCard small{display:block}#missionCard strong{color:#e4a95c;font-size:12px;letter-spacing:.06em;margin-bottom:3px}#missionCard small{color:#c8d880;margin-top:5px}
    #enemyFormation{position:absolute;inset:0;z-index:4;overflow:hidden;pointer-events:none;display:none}
    #enemyFormation.active{display:block}
    .enemy-plane{position:absolute;width:clamp(34px,5vw,62px);height:auto;color:#392d2a;filter:drop-shadow(0 3px 4px #07100a99);transition:transform .35s ease,opacity .3s ease}
    .enemy-plane svg{display:block;width:100%;height:auto}.enemy-plane.enemy-a{top:29%;left:58%}.enemy-plane.enemy-b{top:22%;left:66%;transform:scale(.72)}.enemy-plane.enemy-c{top:35%;left:72%;transform:scale(.56)}
    #medalToast{position:absolute;z-index:12;left:50%;top:50%;transform:translate(-50%,-50%) scale(.94);width:min(360px,calc(100% - 30px));padding:18px;border:1px solid #d5bc72;border-radius:12px;background:rgba(21,29,25,.96);color:#f2e9cc;text-align:center;box-shadow:0 12px 42px #0009;opacity:0;pointer-events:none;transition:opacity .25s,transform .25s;font-family:'DM Mono',monospace}
    #medalToast.visible{opacity:1;transform:translate(-50%,-50%) scale(1)}#medalToast .medal-icon{font-size:38px;display:block;color:#e8c86d}#medalToast strong{display:block;margin:7px 0;color:#e8c86d;letter-spacing:.08em}#medalToast p{margin:0;font-size:12px;line-height:1.55}
    #medalCase{position:absolute;z-index:7;right:16px;bottom:54px;display:flex;gap:4px;max-width:42%;flex-wrap:wrap;justify-content:flex-end;pointer-events:none}
    .medal-chip{border:1px solid #b59758;border-radius:5px;padding:3px 6px;background:#25261e;color:#f0d47a;font:10px 'DM Mono',monospace}
    @media(max-width:600px){#missionCard{top:58px;right:10px;width:min(215px,calc(100% - 20px));font-size:10px}#medalCase{right:10px;bottom:42px;max-width:46%}}
  `;
  document.head.appendChild(uiStyle);

  const card = document.createElement('aside');
  card.id = 'missionCard';
  card.setAttribute('aria-live', 'polite');
  card.innerHTML = '<strong id="missionTitle"></strong><span id="missionObjective"></span><small id="missionProgress"></small>';
  view.appendChild(card);
  const medalCase = document.createElement('div'); medalCase.id = 'medalCase'; medalCase.setAttribute('aria-label', 'Behaalde onderscheidingen'); view.appendChild(medalCase);
  const toast = document.createElement('div'); toast.id = 'medalToast'; toast.setAttribute('role', 'status');
  toast.innerHTML = '<span class="medal-icon">✦</span><strong id="medalName"></strong><p id="medalText"></p>'; view.appendChild(toast);
  const enemies = document.createElement('div'); enemies.id = 'enemyFormation'; enemies.setAttribute('aria-hidden', 'true');
  const planeSvg = '<svg viewBox="0 0 100 48" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M49 1h3l4 15 34 8v5l-33-3-3 10 14 5v3l-17-2-17 2v-3l14-5-3-10-33 3v-5l34-8z"/><path fill="#d3a758" d="M46 20h10v3H46z"/></svg>';
  for (const [i, name] of ['enemy-a','enemy-b','enemy-c'].entries()) { const plane = document.createElement('div'); plane.className = `enemy-plane ${name}`; plane.innerHTML = planeSvg; enemies.appendChild(plane); }
  view.appendChild(enemies);

  function mission() { return missions[missionIndex % missions.length]; }
  function readNumber(el) { return Number((el?.textContent || '0').replace(/[,.\s]/g, '')) || 0; }
  function heading() { return Number.parseInt(headingEl?.textContent || '0', 10) || 0; }
  function signedDelta(target, current = heading()) { return ((target - current + 540) % 360) - 180; }
  function closeTo(target, tolerance = 20) { return Math.abs(signedDelta(target)) <= tolerance; }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(career)); } catch { /* medals still work for this session */ } }

  function renderMedals() {
    medalCase.replaceChildren();
    for (const medal of career.medals.slice(-6)) {
      const chip = document.createElement('span'); chip.className = 'medal-chip'; chip.title = `${medal.name} · missie ${medal.mission}`; chip.textContent = `✦ ${medal.name}`; medalCase.appendChild(chip);
    }
  }
  function panel(progress = '') {
    const current = mission();
    document.getElementById('missionTitle').textContent = `MISSIE ${String(missionIndex + 1).padStart(3, '0')} · ${current.name}`;
    document.getElementById('missionObjective').textContent = current.summary;
    document.getElementById('missionProgress').textContent = progress || `DOEL: ${current.altitude} FT · KOERS ${String(current.heading).padStart(3, '0')}°`;
    const field = document.querySelector('.mission > span:first-child b');
    if (field) field.textContent = String(missionIndex + 1).padStart(3, '0');
  }
  function startSortie() {
    inFlight = true; startTime = performance.now(); maxAltitude = 0; maxCourseDeviation = 0; wasEvasive = false;
  }
  function badgeFor(current, landingSpeed, time) {
    if (landingSpeed >= current.speed[0] && landingSpeed <= current.speed[1] && time >= 18 && (!current.evasive || wasEvasive) && Math.abs(signedDelta(current.heading)) <= 12) return { name: 'GOUD', icon: '✦', detail: 'Uitstekende missie-uitvoering en beheerste landing.' };
    if (landingSpeed >= 30 && landingSpeed <= 72 && time >= 12 && (!current.evasive || wasEvasive)) return { name: 'ZILVER', icon: '✧', detail: 'Missie voltooid met een veilige landing.' };
    return { name: 'BRONS', icon: '★', detail: 'Veilige landing. Verbeter je koers, snelheid of manoeuvre voor een hogere onderscheiding.' };
  }
  function award(current, landingSpeed, time) {
    if (awardPending) return;
    awardPending = true;
    const badge = badgeFor(current, landingSpeed, time);
    const record = { name: badge.name, mission: missionIndex + 1, id: current.id, date: new Date().toISOString() };
    career.completed = Math.max(Number(career.completed) || 0, missionIndex + 1);
    career.medals = [...(career.medals || []), record].slice(-30);
    save(); renderMedals();
    document.getElementById('medalToast').querySelector('.medal-icon').textContent = badge.icon;
    document.getElementById('medalName').textContent = `${badge.name} · ${current.name}`;
    document.getElementById('medalText').textContent = badge.detail;
    toast.classList.add('visible');
    window.setTimeout(() => toast.classList.remove('visible'), 4200);
    panel('MISSIE VOLTOOID · ONDERSCHEIDING TOEGEKEND');
    window.setTimeout(() => {
      missionIndex += 1; awardPending = false; inFlight = false;
      panel('VOLGENDE MISSIE · KLAAR VOOR VERTREK');
    }, 1900);
  }
  function tick() {
    const text = statusEl.textContent || '';
    const airborne = text.includes('IN VLUCHT') || text.includes('NADERING') || text.includes('OVERTREK');
    const landed = text.includes('LANDING · KLAAR OM OPNIEUW TE STARTEN');
    const crashed = text.includes('VLUCHT BEËINDIGD');
    const current = mission();
    const feet = readNumber(altitudeEl), currentHeading = heading(), speed = readNumber(speedEl);

    if (airborne && !inFlight) startSortie();
    if (inFlight && airborne) {
      maxAltitude = Math.max(maxAltitude, feet);
      maxCourseDeviation = Math.max(maxCourseDeviation, Math.abs(signedDelta(current.heading, currentHeading)));
      if (current.evasive && maxCourseDeviation >= 30) wasEvasive = true;
      enemies.classList.add('active');
      const threat = enemies.children;
      const dodge = wasEvasive ? -28 : Math.sin(performance.now() * .0014) * 9;
      for (let i = 0; i < threat.length; i++) {
        threat[i].style.transform = `translate(${dodge + Math.sin(performance.now() * .0009 + i) * 10}px, ${wasEvasive ? 22 : Math.sin(performance.now() * .001 + i) * 8}px) scale(${1 - i * .14})`;
        threat[i].style.opacity = wasEvasive ? '.42' : '1';
      }
      if (maxAltitude < current.altitude) panel(`KLIMDOEL ${current.altitude} FT · ${Math.round(maxAltitude)} FT BEREIKT`);
      else if (current.evasive && !wasEvasive) panel('VIJANDELIJKE FORMATIE · WIJK MINSTENS 30° UIT');
      else if (current.evasive && wasEvasive && !closeTo(current.heading)) panel(`MANOEUVRE GELUKT · HERSTEL KOERS ${current.heading}°`);
      else panel('DOELEN GEHAALD? HERSTEL KOERS EN MAAK JE KLAAR VOOR LANDING');
    }
    if (!airborne) enemies.classList.remove('active');

    if (landed && inFlight && !awardPending) {
      const elapsed = (performance.now() - startTime) / 1000;
      const altitudeMet = maxAltitude >= current.altitude;
      const courseMet = closeTo(current.heading, 22);
      const evasionMet = !current.evasive || wasEvasive;
      if (altitudeMet && courseMet && evasionMet) award(current, speed, elapsed);
      else {
        inFlight = false; enemies.classList.remove('active');
        const missing = !altitudeMet ? `MISLUKT: klim eerst tot ${current.altitude} ft.` : !evasionMet ? 'MISLUKT: maak eerst een uitwijkbocht van minstens 30°.' : `MISLUKT: land op koers ${current.heading}°.`;
        panel(missing); lastText = text;
      }
    }
    if (crashed && text !== lastText) { inFlight = false; enemies.classList.remove('active'); panel('VLUCHT AFGEBROKEN · MISSIE KAN OPNIEUW'); lastText = text; }
    if (text !== lastText && (text.includes('OP DE STARTBAAN') || text.includes('MOTOR DRAAIT'))) {
      if (!awardPending) { inFlight = false; maxAltitude = 0; wasEvasive = false; enemies.classList.remove('active'); }
      lastText = text;
    }
  }

  renderMedals(); panel('KLAAR VOOR VERTREK');
  window.setInterval(tick, 250);
})();
