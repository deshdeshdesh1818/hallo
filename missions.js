(() => {
  'use strict';
  const view = document.getElementById('view');
  const status = document.getElementById('statusText');
  const headingReadout = document.getElementById('headingReadout');
  const altitudeReadout = document.getElementById('hudAltitude');
  const speedReadout = document.getElementById('hudSpeed');
  const headerFlight = document.querySelector('.mission > span:first-child b');
  const refuelButton = document.getElementById('refuelButton');
  const resetButton = document.getElementById('resetButton');
  const rudder = document.getElementById('rudder');
  if (!view || !status) return;

  const missions = [
    { name: 'RONDVLUCHT', target: 274, line: 'Stijg op, draai naar 274° en land veilig op de tankbaan.' },
    { name: 'TERUGKEER NAAR BASIS', target: 0, line: 'Stijg op en keer terug naar baan 000° voor een veilige landing.' },
    { name: 'VELDVERKENNING', target: 274, line: 'Vlieg een ronde en keer terug naar Havikveld baan 274°.' },
    { name: 'NOODLANDINGSOEFENING', target: 0, line: 'Oefen een beheerste nadering en land op baan 000°.' },
    { name: 'TANKSTOP', target: 274, line: 'Volg koers 274° naar de gemarkeerde baan en tank na landing.' }
  ];
  let missionIndex = 0, airborne = false, reachedAltitude = false, completedLanding = false;
  const card = document.createElement('aside');
  card.id = 'missionCard';
  card.setAttribute('aria-live', 'polite');
  card.innerHTML = '<strong id="missionTitle"></strong><span id="missionObjective"></span><small id="missionProgress"></small>';
  view.appendChild(card);
  const style = document.createElement('style');
  style.textContent = '#missionCard{position:absolute;z-index:7;right:16px;top:66px;width:min(270px,calc(100% - 32px));padding:11px 13px;border:1px solid rgba(228,169,92,.55);border-radius:8px;background:rgba(20,27,24,.87);color:#e8e2c9;font:500 11px/1.5 "DM Mono",monospace;backdrop-filter:blur(8px);pointer-events:none}#missionCard strong,#missionCard span,#missionCard small{display:block}#missionCard strong{color:#e4a95c;font-size:12px;letter-spacing:.07em;margin-bottom:3px}#missionCard small{color:#c8d880;margin-top:5px}@media(max-width:600px){#missionCard{top:58px;right:10px;width:min(205px,calc(100% - 20px));font-size:10px}}';
  document.head.appendChild(style);

  function currentMission() { return missions[missionIndex % missions.length]; }
  function updatePanel(progress) {
    const mission = currentMission();
    document.getElementById('missionTitle').textContent = `MISSIE ${String(missionIndex + 1).padStart(3, '0')} · ${mission.name}`;
    document.getElementById('missionObjective').textContent = mission.line;
    document.getElementById('missionProgress').textContent = progress || `DOELBAAN ${String(mission.target).padStart(3, '0')}°`;
    if (headerFlight) headerFlight.textContent = String(missionIndex + 1).padStart(3, '0');
  }
  function heading() { return Number.parseInt(headingReadout?.textContent || '0', 10) || 0; }
  function altitude() { return Number((altitudeReadout?.textContent || '0').replace(/[,.\s]/g, '')) || 0; }
  function closeToTarget(target) { return Math.abs(((heading() - target + 540) % 360) - 180) <= 22; }
  function tick() {
    const text = status.textContent || '';
    const landed = text.includes('LANDING · KLAAR OM OPNIEUW TE STARTEN');
    const inAir = text.includes('IN VLUCHT') || text.includes('NADERING') || text.includes('OVERTREK');
    const mission = currentMission();
    if (inAir) airborne = true;
    if (airborne && altitude() >= 300) reachedAltitude = true;
    updatePanel(landed ? (completedLanding ? 'MISSIE VOLTOOID · VOLGENDE OPDRACHT BESCHIKBAAR' : reachedAltitude ? 'LANDING GESLAAGD · OPDRACHT VOLTOOID' : 'LANDING GEHAALD · HOOGTEDOEL GEMIST') : reachedAltitude ? `HOOGTEDOEL GEHAALD · VERVOLG NAAR ${mission.target}°` : airborne ? 'KLIM DOOR NAAR 300 FT' : 'KLAAR VOOR VERTREK');
    if (landed && airborne && reachedAltitude && closeToTarget(mission.target) && !completedLanding) {
      completedLanding = true;
      updatePanel('MISSIE VOLTOOID · VOLGENDE OPDRACHT BESCHIKBAAR');
      window.setTimeout(() => {
        missionIndex += 1;
        airborne = false; reachedAltitude = false; completedLanding = false;
        updatePanel('NIEUWE OPDRACHT · KLAAR VOOR VERTREK');
      }, 1800);
    }
    if (text.includes('VLUCHT BEËINDIGD')) updatePanel('VLUCHT AFGEBROKEN · HERSTART OM OPNIEUW TE PROBEREN');
  }

  // Refuelling currently invokes the simulator's full reset. Turn on the ground to the same
  // 274° runway after service instead of leaving the aircraft pointed at the 000° starter strip.
  let serviceTurnActive = false;
  refuelButton?.addEventListener('click', () => { serviceTurnActive = true; }, true);
  resetButton?.addEventListener('click', () => {
    if (!serviceTurnActive) return;
    serviceTurnActive = false;
    if (!rudder || !headingReadout) return;
    const turnToward274 = () => {
      const diff = ((274 - heading() + 540) % 360) - 180;
      if (Math.abs(diff) <= 3) {
        rudder.value = '0'; rudder.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      rudder.value = diff > 0 ? '100' : '-100';
      rudder.dispatchEvent(new Event('input', { bubbles: true }));
      window.setTimeout(turnToward274, 100);
    };
    window.setTimeout(turnToward274, 100);
  });

  updatePanel('KLAAR VOOR VERTREK');
  window.setInterval(tick, 250);
})();
