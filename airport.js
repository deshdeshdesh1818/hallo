(() => {
  'use strict';
  const view = document.getElementById('view');
  if (!view) return;

  const css = document.createElement('style');
  css.textContent = `
    #airport3d{position:absolute;inset:0;width:100%;height:100%;display:block;z-index:1;pointer-events:none}
    #scene,#weatherCanvas{z-index:0!important}
    #airportGuide{position:absolute;z-index:8;top:66px;left:16px;width:min(300px,calc(100% - 32px));padding:12px 14px;border:1px solid rgba(200,216,128,.55);border-radius:8px;background:rgba(20,27,24,.9);color:#e8e2c9;font:500 11px/1.5 'DM Mono',monospace;backdrop-filter:blur(8px);pointer-events:none}
    #airportGuide strong,#airportGuide .airport-course,#airportGuide #airportInstruction{display:block}
    #airportGuide strong{color:#c8d880;font-size:12px;letter-spacing:.07em;margin-bottom:3px}
    #airportGuide .airport-course{color:#fff;font-size:13px;font-weight:700}
    #refuelButton{position:absolute;z-index:9;left:50%;bottom:54px;transform:translateX(-50%);padding:11px 16px;border:1px solid #c8d880;border-radius:7px;background:#202823;color:#e8e2c9;font:700 11px 'DM Mono',monospace;cursor:pointer;box-shadow:0 6px 20px #0007}
    #refuelButton[hidden]{display:none}
    #airportFallback{position:absolute;z-index:8;right:16px;bottom:54px;padding:8px 10px;background:#202823;color:#e8e2c9;font:11px 'DM Mono',monospace}
    @media(max-width:600px){#airportGuide{top:58px;font-size:10px}#refuelButton{bottom:42px;width:max-content;max-width:calc(100% - 24px)}}`;
  document.head.appendChild(css);

  const guide = document.createElement('aside');
  guide.id = 'airportGuide';
  guide.setAttribute('aria-live', 'polite');
  guide.innerHTML = '<strong>HAVIKVELD · TANKSTATION</strong><span class="airport-course">VERHARDE BAAN 274°</span><span id="airportInstruction">3D-luchthaven wordt geladen…</span>';
  view.appendChild(guide);
  const instruction = document.getElementById('airportInstruction');
  const headingReadout = document.getElementById('headingReadout');
  const altitudeReadout = document.getElementById('hudAltitude');
  const statusReadout = document.getElementById('statusText');
  const fuelReadout = document.getElementById('fuelValue');
  const fuelMeter = document.getElementById('fuelMeter');
  const refuel = document.createElement('button');
  refuel.id = 'refuelButton'; refuel.type = 'button'; refuel.hidden = true;
  refuel.textContent = '⛽ TANKEN OP HAVIKVELD';
  refuel.setAttribute('aria-label', 'Tank het vliegtuig op Havikveld');
  view.appendChild(refuel);
  const fallback = document.createElement('div'); fallback.id = 'airportFallback'; fallback.hidden = true;
  fallback.textContent = '3D niet beschikbaar — gebruik een browser met WebGL.';
  view.appendChild(fallback);

  const heading = () => Number.parseInt(headingReadout?.textContent || '0', 10) || 0;
  const altitude = () => Number((altitudeReadout?.textContent || '0').replace(/[,.\s]/g, '')) || 0;
  const deltaTo = target => ((target - heading() + 540) % 360) - 180;
  let renderer, scene, camera, airport, plane, frameId;

  const material = (color, roughness = .9) => new THREE.MeshStandardMaterial({ color, roughness });
  function block(parent, x, y, z, w, h, d, color) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }
  function buildRunway(parent) {
    block(parent, 0, -.12, 0, 38, .25, 300, 0x77796d); // shoulder
    block(parent, 0, .03, 0, 30, .18, 292, 0x343a3b); // clearly paved asphalt
    for (const x of [-14.3, 14.3]) block(parent, x, .14, 0, .5, .04, 285, 0xf2eedf);
    for (const end of [-1, 1]) {
      for (let i = -4; i <= 4; i++) block(parent, i * 2.4, .16, end * 132, 1.35, .04, 10, 0xffffff);
      // Large high-contrast runway designation 274 at each threshold.
      const z = end * 116;
      for (const x of [-5, 0, 5]) {
        block(parent, x, .17, z, 3.2, .04, 1.1, 0xffffff);
        block(parent, x - 1.1, .17, z - end * 1.8, 1, .04, 2.7, 0xffffff);
        block(parent, x + 1.1, .17, z - end * 1.8, 1, .04, 2.7, 0xffffff);
      }
    }
    for (let z = -112; z < 113; z += 18) block(parent, 0, .16, z, 1.2, .04, 8, 0xf8f2df);
    const lightGeo = new THREE.SphereGeometry(.55, 8, 6);
    for (let z = -140; z <= 140; z += 12) for (const side of [-1, 1]) {
      const light = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: 0xffd789 }));
      light.position.set(side * 16.5, .7, z); parent.add(light);
    }
    // Taxiway, apron and hold-short bars connect the airfield facilities to the runway.
    block(parent, -39, -.015, -18, 8, .14, 72, 0x777b73);
    block(parent, -63, -.015, -52, 48, .14, 36, 0x8c8d80);
    for (let i = -3; i <= 3; i++) block(parent, -39 + i * 1.15, .12, -55, .4, .04, 5, 0xf3ecd8);
  }
  function buildAirport() {
    airport = new THREE.Group(); scene.add(airport);
    buildRunway(airport);
    // Hangar, with pitched roof, sliding doors and a small adjoining workshop.
    block(airport, -70, 7, -48, 34, 14, 25, 0xb9a47b);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(24, 9, 4), material(0x704d38));
    roof.rotation.y = Math.PI / 4; roof.position.set(-70, 18.5, -48); airport.add(roof);
    block(airport, -70, 5, -34.8, 23, 10, .45, 0x424a48);
    for (let x = -79; x <= -61; x += 6) block(airport, x, 5, -34.5, .3, 9, .3, 0xd8c9a6);
    block(airport, -48, 4, -48, 12, 8, 14, 0xd2c7a8);

    // Air traffic control tower with glazed cab, mast and beacon.
    block(airport, -103, 13, -38, 9, 26, 9, 0xd1c9b2);
    block(airport, -103, 29, -38, 18, 6, 18, 0x486873);
    block(airport, -103, 33, -38, 21, .8, 21, 0xe4d3a8);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, 9, 8), material(0xe4e0d1)); mast.position.set(-103, 38, -38); airport.add(mast);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf04c37 })); beacon.position.set(-103, 43, -38); airport.add(beacon);

    // Fuel station: canopy, bright pumps and a large elevated fuel sign.
    block(airport, -32, 7, -44, 27, 1.5, 18, 0xd9b567);
    for (const x of [-43, -21]) block(airport, x, 3.5, -44, .8, 7, .8, 0x544d3d);
    for (const x of [-40, -32, -24]) {
      block(airport, x, 2.2, -44, 3.2, 4.2, 2.7, 0xe9e5d4);
      block(airport, x, 2.8, -42.55, 1.6, 1, .15, 0xd74633);
      block(airport, x + 1.25, 2, -42.4, .18, 2.4, .18, 0x383c39);
    }
    block(airport, -32, 13, -44, 22, 3, 1, 0x34754c);

    // Windsock and threshold approach / PAPI lights.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.25, .35, 18, 8), material(0xe2dfd1)); pole.position.set(45, 9, -38); airport.add(pole);
    for (let i = 0; i < 6; i++) block(airport, 48 + i * 2, 16, -38, 2, 1, 1, i % 2 ? 0xf3eee0 : 0xe36f3e);
    for (let i = -4; i <= 4; i++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.7, 8, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xfff0cc : 0xffc763 }));
      lamp.position.set(i * 3.5, .8, 147); airport.add(lamp);
    }
    for (let i = 0; i < 4; i++) block(airport, 23 + i * 2, 1.4, 137, 1.4, 1, 1.4, i < 2 ? 0xe74939 : 0xf3eee0);
    // Perimeter fence and a row of low-poly trees give the airport scale and depth.
    for (let x = -135; x <= 135; x += 12) {
      block(airport, x, 1.5, -165, .35, 3, .35, 0xd0c8ad);
      block(airport, x, 1.5, 165, .35, 3, .35, 0xd0c8ad);
    }
    const treeMat = material(0x42613f);
    for (let i = 0; i < 48; i++) {
      const x = -150 + (i * 67 % 300), z = 185 + (i * 23 % 85);
      const tree = new THREE.Mesh(new THREE.ConeGeometry(5 + i % 3, 15 + i % 5, 6), treeMat);
      tree.position.set(x, 7, z); airport.add(tree);
    }
  }
  function buildPlane() {
    plane = new THREE.Group(); scene.add(plane);
    const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(2.2, 18, 4, 8), material(0x9e5433)); fuselage.rotation.x = Math.PI / 2; fuselage.position.set(0, -6, -17); plane.add(fuselage);
    for (const y of [-7, -1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(48, 1.3, 8), material(y < -3 ? 0xa65735 : 0xc07b43)); wing.position.set(0, y, -16); plane.add(wing);
    }
    for (const x of [-14, 14]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(.28, .28, 12, 6), material(0x42372d)); strut.position.set(x, -4, -16); strut.rotation.z = x < 0 ? -.38 : .38; plane.add(strut);
    }
    const panel = new THREE.Mesh(new THREE.BoxGeometry(38, 6, 2), material(0x42372d)); panel.position.set(0, -13, -10); plane.add(panel);
    for (let x = -2; x <= 2; x++) {
      const gauge = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, .5, 16), material(0xd4a45f)); gauge.rotation.x = Math.PI / 2; gauge.position.set(x * 6, -13, -8.8); plane.add(gauge);
    }
  }
  function initialize() {
    if (!window.THREE) throw new Error('Three.js could not load');
    const canvas = document.createElement('canvas'); canvas.id = 'airport3d'; canvas.setAttribute('aria-hidden', 'true'); view.appendChild(canvas);
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(Math.max(1, view.clientWidth), Math.max(1, view.clientHeight), false);
    renderer.setClearColor(0xa6c8d0, 1);
    scene = new THREE.Scene(); scene.background = new THREE.Color(0xa6c8d0); scene.fog = new THREE.Fog(0xa6c8d0, 320, 900);
    camera = new THREE.PerspectiveCamera(62, Math.max(.1, view.clientWidth / view.clientHeight), .1, 1100);
    camera.position.set(0, 17, 47); camera.lookAt(0, 4, -30);
    scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x66724b, 2));
    const sun = new THREE.DirectionalLight(0xffe6bf, 2.2); sun.position.set(-120, 180, 90); scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), material(0x718456)); ground.rotation.x = -Math.PI / 2; ground.position.y = -.45; scene.add(ground);
    for (let i = 0; i < 9; i++) {
      const cloud = new THREE.Mesh(new THREE.SphereGeometry(12 + i % 4 * 3, 10, 7), new THREE.MeshStandardMaterial({ color: 0xf4f1e7, roughness: 1 }));
      cloud.scale.set(1.8, .5, .8); cloud.position.set(-220 + i * 53, 105 + i % 3 * 11, -250 - i % 4 * 72); scene.add(cloud);
    }
    buildAirport(); buildPlane();
    function resize() { const w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    addEventListener('resize', resize); if (window.ResizeObserver) new ResizeObserver(resize).observe(view); resize();
    instruction.textContent = '3D-luchthaven actief: verharde baan 274°, verkeerstoren, hangar en tankpompen staan voor je.';
    function draw() {
      frameId = requestAnimationFrame(draw);
      const currentHeading = heading();
      const headingDelta = ((currentHeading - 274 + 540) % 360) - 180;
      // Keep the airfield in view and turn the airport layout to match the active approach heading.
      airport.rotation.y = headingDelta * Math.PI / 180;
      const feet = altitude();
      const landed = (statusReadout?.textContent || '').includes('LANDING · KLAAR OM OPNIEUW TE STARTEN');
      camera.position.y = landed ? 9 : 15 + Math.min(feet, 4500) * .006;
      camera.position.x = Math.sin(headingDelta * Math.PI / 180) * 5;
      camera.lookAt(0, 3 + Math.min(feet, 4500) * .002, -38);
      plane.rotation.z = Math.sin(performance.now() * .0007) * .012;
      renderer.render(scene, camera);
    }
    draw();
  }
  function updateGuide() {
    const stateText = statusReadout?.textContent || '';
    const landed = stateText.includes('LANDING · KLAAR OM OPNIEUW TE STARTEN');
    const fuel = Number((fuelReadout?.textContent || '0').replace(',', '.')) || 0;
    const feet = altitude();
    // Any safe landing enables service. The simulator currently has one shared runway landing state.
    refuel.hidden = !landed;
    if (landed) {
      instruction.textContent = fuel < 99 ? `Je staat stil op Havikveld met ${Math.round(fuel)}% brandstof. Tank met de knop hieronder.` : 'Je staat stil op Havikveld. De brandstoftank is vol.';
      return;
    }
    if (stateText.includes('VLUCHT BEËINDIGD')) { instruction.textContent = 'Vlucht beëindigd. Herstart en volg de koersaanwijzing naar Havikveld.'; return; }
    const delta = deltaTo(274);
    const turn = Math.abs(delta) < 7 ? 'Koers klopt: houd 274° aan.' : `Draai ${delta > 0 ? 'rechts' : 'links'} naar 274° (ongeveer ${Math.abs(Math.round(delta))}°).`;
    instruction.textContent = feet > 500 ? `${turn} De verharde baan, toren en tankpompen zijn zichtbaar. Daal rustig richting 300–500 ft.` : `${turn} Houd de baanmarkeringen in zicht en nader rustig.`;
  }
  refuel.addEventListener('click', () => {
    if (refuel.hidden) return;
    // Use the simulator reset so its internal fuel state, gauge, and controls are all synchronized.
    document.getElementById('resetButton')?.click();
    refuel.hidden = true;
    window.setTimeout(updateGuide, 0);
  });
  try { initialize(); } catch (error) { console.error('HAVIK 3D initialization failed:', error); fallback.hidden = false; instruction.textContent = '3D-weergave niet beschikbaar. Controleer WebGL en internetverbinding.'; }
  updateGuide(); setInterval(updateGuide, 250);
  addEventListener('pagehide', () => { if (frameId) cancelAnimationFrame(frameId); renderer?.dispose(); });
})();
