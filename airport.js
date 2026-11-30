(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const view = $('view');
  if (!view) return;

  const guide = document.createElement('aside');
  guide.id = 'airportGuide';
  guide.setAttribute('aria-live', 'polite');
  guide.innerHTML = '<strong>HAVIKVELD · TANKSTATION</strong><span class="airport-course">VERHARDE BAAN 274°</span><span id="airportInstruction">De 3D-luchthaven verschijnt als je naar koers 274° draait.</span>';
  view.appendChild(guide);
  const refuel = document.createElement('button');
  refuel.id = 'refuelButton'; refuel.type = 'button'; refuel.hidden = true;
  refuel.textContent = '⛽ TANKEN OP HAVIKVELD';
  refuel.setAttribute('aria-label', 'Tank het vliegtuig op de verharde baan 274 van Havikveld');
  view.appendChild(refuel);

  const style = document.createElement('style');
  style.textContent = `
    #airport3d{position:absolute;inset:0;width:100%;height:100%;display:block;z-index:1;pointer-events:none}
    #scene,#weatherCanvas{z-index:0!important}
    #airportGuide{position:absolute;z-index:8;top:66px;left:16px;width:min(300px,calc(100% - 32px));padding:12px 14px;border:1px solid rgba(200,216,128,.55);border-radius:8px;background:rgba(20,27,24,.88);color:#e8e2c9;font:500 11px/1.5 'DM Mono',monospace;backdrop-filter:blur(8px);pointer-events:none}
    #airportGuide strong,#airportGuide .airport-course,#airportGuide #airportInstruction{display:block}
    #airportGuide strong{color:#c8d880;font-size:12px;letter-spacing:.07em;margin-bottom:3px}
    #airportGuide .airport-course{color:#fff;font-size:13px;font-weight:700}
    #refuelButton{position:absolute;z-index:9;left:50%;bottom:54px;transform:translateX(-50%);padding:11px 16px;border:1px solid #c8d880;border-radius:7px;background:#202823;color:#e8e2c9;font:700 11px 'DM Mono',monospace;cursor:pointer;box-shadow:0 6px 20px #0007}
    #refuelButton:hover,#refuelButton:focus-visible{background:#34402b;outline:2px solid #c8d880;outline-offset:2px}
    #refuelButton[hidden]{display:none}
    #airport3dFallback{position:absolute;z-index:7;inset:auto 16px 54px auto;padding:8px 10px;background:#202823;color:#e8e2c9;font:11px 'DM Mono',monospace}
    @media(max-width:600px){#airportGuide{top:58px;font-size:10px}#refuelButton{bottom:42px;width:max-content;max-width:calc(100% - 24px)}}`;
  document.head.appendChild(style);

  const instruction = $('airportInstruction');
  const headingReadout = $('headingReadout');
  const altitudeReadout = $('hudAltitude');
  const statusReadout = $('statusText');
  const fuelReadout = $('fuelValue');
  const fuelMeter = $('fuelMeter');
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const heading = () => Number.parseInt(headingReadout?.textContent || '0', 10) || 0;
  const altitudeFeet = () => Number((altitudeReadout?.textContent || '0').replace(/[,.\s]/g, '')) || 0;
  const headingDelta = target => ((target - heading() + 540) % 360) - 180;

  let renderer, scene, camera, airport274, runway000, aircraft, terrain, raf = 0;
  const clock = { last: 0 };
  const fallback = document.createElement('div'); fallback.id = 'airport3dFallback'; fallback.hidden = true;
  fallback.textContent = '3D is niet geladen — controleer je internetverbinding.';
  view.appendChild(fallback);

  function mat(color, roughness = .9, extra = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  }
  function box(parent, width, height, depth, material, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }
  function addRunway(parent, length, width, markings = true) {
    const asphalt = mat(0x424746), edge = mat(0xe4e1d4, .75), paint = new THREE.MeshBasicMaterial({ color: 0xf6f1dc });
    box(parent, width + 5, .18, length + 8, mat(0x77796d), 0, .02, 0);
    box(parent, width, .22, length, asphalt, 0, .13, 0);
    for (const x of [-width / 2 + .55, width / 2 - .55]) box(parent, .16, .025, length - 3, edge, x, .255, 0);
    if (!markings) return;
    box(parent, .24, .025, length - 20, paint, 0, .26, 0);
    // Large threshold piano keys and runway designation at both ends.
    for (const zSign of [-1, 1]) {
      for (let i = -3; i <= 3; i++) box(parent, .52, .03, 5, paint, i * 1.05, .27, zSign * (length / 2 - 8));
      const numbers = new THREE.Group(); numbers.position.set(0, .28, zSign * (length / 2 - 16));
      const numberMat = paint;
      // Bold blocky 2-7-4 designation, made from small paint bars for high visibility.
      const digit = (x, segments) => {
        const forms = [
          [0, 2, 1.4, .3], [0, 0, 1.4, .3], [0, -2, 1.4, .3],
          [-.7, 1, .3, 1.7], [.7, 1, .3, 1.7], [-.7, -1, .3, 1.7], [.7, -1, .3, 1.7]
        ];
        segments.forEach(index => { const [sx, sz, w, d] = forms[index]; box(numbers, w, .025, d, numberMat, x + sx, 0, sz); });
      };
      digit(-2.2, [0,1,2,3,5]); digit(0, [0,1,2,4,5,6]); digit(2.2, [0,2,4,5,6]);
      parent.add(numbers);
    }
    for (let z = -length / 2 + 20; z < length / 2 - 15; z += 13) box(parent, .35, .03, 6, paint, 0, .28, z);
    // Blue taxiway edge lights and warm runway edge lights.
    const lightGeometry = new THREE.SphereGeometry(.24, 8, 6);
    const runwayLight = new THREE.MeshBasicMaterial({ color: 0xffd98c });
    const taxiLight = new THREE.MeshBasicMaterial({ color: 0x70b9ee });
    for (let z = -length / 2; z <= length / 2; z += 9) {
      for (const side of [-1, 1]) {
        const light = new THREE.Mesh(lightGeometry, runwayLight); light.position.set(side * (width / 2 + .8), .38, z); parent.add(light);
      }
    }
    for (let z = -23; z <= 23; z += 5) {
      const light = new THREE.Mesh(lightGeometry, taxiLight); light.position.set(width / 2 + 7, .35, z); parent.add(light);
    }
  }
  function makeBuilding(parent, x, z, width, height, depth, wallColor, roofColor) {
    const building = new THREE.Group(); building.position.set(x, .12, z); parent.add(building);
    box(building, width, height, depth, mat(wallColor), 0, height / 2, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * .72, height * .38, 4), mat(roofColor));
    roof.rotation.y = Math.PI / 4; roof.position.set(0, height + height * .16, 0); building.add(roof);
    for (let i = -1; i <= 1; i++) box(building, width * .19, height * .53, .12, mat(0x43575a, .38, { metalness: .12 }), i * width * .27, height * .3, depth / 2 + .07);
    return building;
  }
  function makeAirport() {
    airport274 = new THREE.Group(); scene.add(airport274);
    addRunway(airport274, 190, 24, true);

    // Apron, taxiway and hold-short markings connect the runway to the ramp.
    const concrete = mat(0x777b73);
    box(airport274, 50, .14, 33, concrete, -42, .04, -17);
    const taxi = box(airport274, 9, .14, 62, concrete, -23, .04, -17);
    box(airport274, 1, .03, 48, mat(0xe5cf75), -23, .13, -17);
    for (let i = -4; i <= 4; i++) box(airport274, .35, .03, 4, mat(0xf4f0db), i * .8, .28, -78);
    makeBuilding(airport274, -48, -9, 25, 9, 17, 0xb9a77f, 0x77543b); // hangar

    // Distinct control tower with glazed cab, mast and beacon.
    const tower = new THREE.Group(); tower.position.set(-69, .12, -16); airport274.add(tower);
    box(tower, 5, 17, 5, mat(0xd0c8b0), 0, 8.5, 0);
    box(tower, 11, 4, 10, mat(0x4c6b72, .35, { metalness: .1 }), 0, 18.5, 0);
    box(tower, 13, .7, 11, mat(0xd9c899), 0, 21, 0);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, 8, 8), mat(0xd5d0bd)); mast.position.set(0, 25, 0); tower.add(mast);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(.65, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe54c39 })); beacon.position.set(0, 29, 0); tower.add(beacon);

    // Fuel farm and pump canopy are deliberately oversized and brightly coloured for visibility.
    box(airport274, 20, .8, 12, mat(0xd4b26a), -12, 5, -12);
    for (const x of [-19, -5]) box(airport274, .55, 5, .55, mat(0x534b3a), x, 2.5, -12);
    for (const x of [-17, -11, -5]) {
      box(airport274, 2.2, 3.4, 2.2, mat(0xe5e0cb), x, 2, -12);
      box(airport274, 1.05, .8, .12, mat(0xd94333), x, 2.6, -10.86);
      box(airport274, .12, 1.6, .12, mat(0x353934), x + .8, 1.7, -10.8);
    }
    // Windsock and tall bright orange-white pole.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.18, .24, 15, 8), mat(0xe4e0d1)); pole.position.set(41, 7.5, -35); airport274.add(pole);
    const sock = new THREE.Mesh(new THREE.ConeGeometry(1.6, 12, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0xe56f39, side: THREE.DoubleSide, roughness: .9 }));
    sock.rotation.z = Math.PI / 2; sock.position.set(47, 14, -35); airport274.add(sock);
    // Approach light bar and PAPI on the 274 threshold.
    for (let i = -4; i <= 4; i++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.48, 8, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xfff0cc : 0xffc763 }));
      lamp.position.set(i * 3, .7, 101); airport274.add(lamp);
    }
    for (let i = 0; i < 4; i++) {
      const papi = new THREE.Mesh(new THREE.BoxGeometry(1.2, .8, 1.2), new THREE.MeshBasicMaterial({ color: i < 2 ? 0xef4e3e : 0xf8f2dc }));
      papi.position.set(18 + i * 2.5, 1.4, 91); airport274.add(papi);
    }

    // The existing northbound runway remains visible as a separate, simpler strip.
    runway000 = new THREE.Group(); scene.add(runway000); addRunway(runway000, 150, 18, true);
    runway000.traverse(object => { if (object.material?.color) object.material.color.multiplyScalar(.78); });
  }
  function addTrees() {
    const trunkMat = mat(0x55452f), leafMaterials = [mat(0x3e6042), mat(0x526d48), mat(0x64784d)];
    const trunkGeo = new THREE.CylinderGeometry(.45, .8, 5, 5);
    const crownGeo = new THREE.ConeGeometry(3.1, 9, 6);
    for (let row = 0; row < 3; row++) {
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 140);
      const crowns = leafMaterials.map(material => new THREE.InstancedMesh(crownGeo, material, 140));
      const dummy = new THREE.Object3D(); let count = 0;
      for (let z = -280; z < 40; z += 17) for (const side of [-1, 1]) {
        const x = side * (48 + ((Math.sin(z * 12.31 + row * 4.2) + 1) * 40) + row * 26);
        if (Math.abs(x) < 70 && z > -65) continue;
        dummy.position.set(x, 2.5, z - row * 23); const scale = .7 + (Math.sin(z * 2 + row) + 1) * .28;
        dummy.scale.setScalar(scale); dummy.rotation.y = z * .07; dummy.updateMatrix(); trunks.setMatrixAt(count, dummy.matrix);
        dummy.position.y = 8 * scale; dummy.scale.setScalar(scale); dummy.updateMatrix(); crowns[row % crowns.length].setMatrixAt(count, dummy.matrix); count++;
      }
      trunks.count = count; crowns.forEach(mesh => { mesh.count = count; scene.add(mesh); }); scene.add(trunks);
    }
  }
  function makeAircraft() {
    aircraft = new THREE.Group(); scene.add(aircraft);
    const dark = mat(0x362c22, .58), leather = mat(0x805038, .72), brass = mat(0xd4a45f, .4, { metalness: .42 });
    // Cockpit coaming and nose provide a stable 3D foreground instead of a flat 2D overlay.
    const coaming = new THREE.Mesh(new THREE.TorusGeometry(21, 2.3, 8, 40, Math.PI), leather);
    coaming.rotation.z = Math.PI; coaming.position.set(0, -13, -27); coaming.scale.set(1, .45, 1); aircraft.add(coaming);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(5, 30, 12), mat(0x9b5433, .58)); nose.rotation.x = -Math.PI / 2; nose.position.set(0, -14, -48); aircraft.add(nose);
    const instrumentPanel = new THREE.Mesh(new THREE.BoxGeometry(38, 8, 3), dark); instrumentPanel.position.set(0, -15, -23); aircraft.add(instrumentPanel);
    for (let i = -2; i <= 2; i++) {
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, .7, 18), brass); dial.rotation.x = Math.PI / 2; dial.position.set(i * 6.4, -15, -21.2); aircraft.add(dial);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(75, 1.4, 10), leather); wing.position.set(0, -8, -56); aircraft.add(wing);
    for (const x of [-23, 23]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, 18, 6), dark); strut.position.set(x, -10, -53); strut.rotation.z = x < 0 ? -.38 : .38; aircraft.add(strut);
    }
  }
  function setup3D() {
    if (!window.THREE) throw new Error('Three.js CDN did not load');
    const canvas = document.createElement('canvas'); canvas.id = 'airport3d'; canvas.setAttribute('aria-hidden', 'true'); view.appendChild(canvas);
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.setSize(view.clientWidth, view.clientHeight, false);
    renderer.setClearColor(0x9fc6d1, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fc6d1); scene.fog = new THREE.Fog(0x9fc6d1, 250, 950);
    camera = new THREE.PerspectiveCamera(63, Math.max(.1, view.clientWidth / view.clientHeight), .1, 1300);
    camera.position.set(0, 8, 24); camera.lookAt(0, 5, -100);
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x687449, 2.1));
    const sun = new THREE.DirectionalLight(0xffe6bd, 2.4); sun.position.set(-170, 260, 100); scene.add(sun);
    const groundMat = mat(0x77865a); terrain = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), groundMat); terrain.rotation.x = -Math.PI / 2; terrain.position.y = -.25; scene.add(terrain);
    // Layered low-poly ridges create visible depth without external assets.
    for (let row = 0; row < 4; row++) {
      const ridge = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 7), mat([0x68785b,0x758260,0x84906a,0x909a72][row]));
      ridge.scale.set(220 + row * 70, 32 + row * 11, 38 + row * 12); ridge.position.set((row % 2 ? 1 : -1) * 100, 8 + row * 5, -270 - row * 90); ridge.rotation.z = Math.PI; scene.add(ridge);
    }
    // Clouds are small, grouped low-poly forms; no image assets are needed.
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf4f2e7, roughness: 1, transparent: true, opacity: .8 });
    for (let i = 0; i < 16; i++) {
      const cloud = new THREE.Group(); const x = ((i * 83) % 420) - 210, z = -150 - ((i * 47) % 420), y = 73 + (i % 4) * 12;
      for (let j = 0; j < 4; j++) { const puff = new THREE.Mesh(new THREE.SphereGeometry(7 + ((i + j) % 4) * 1.8, 9, 7), cloudMat); puff.scale.y = .42; puff.position.set((j - 1.5) * 8, (j % 2) * 2, 0); cloud.add(puff); }
      cloud.position.set(x, y, z); scene.add(cloud);
    }
    makeAirport(); addTrees(); makeAircraft();
    const resize = () => {
      if (!renderer) return;
      const width = Math.max(1, view.clientWidth), height = Math.max(1, view.clientHeight);
      renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
    };
    addEventListener('resize', resize); resize();
    const observer = new ResizeObserver(resize); observer.observe(view);
  }
  function placeApproach(group, targetHeading, altitude, isMain) {
    const relative = headingDelta(targetHeading);
    const radians = relative * Math.PI / 180;
    const distance = clamp(115 + altitude * .075, 115, 430);
    group.position.set(Math.sin(radians) * distance, -.1, -Math.cos(radians) * distance);
    group.rotation.y = radians;
    const scale = clamp(1 + altitude * .00012, 1, 1.55);
    group.scale.setScalar(scale);
    group.visible = Math.abs(relative) < (isMain ? 112 : 78);
    group.traverse(object => {
      if (object.material && 'opacity' in object.material) object.material.opacity = clamp(1 - Math.abs(relative) / 135, .12, 1);
    });
  }
  function render(now) {
    raf = requestAnimationFrame(render);
    if (!renderer || !scene) return;
    // Cap animation work on slower phones while keeping cockpit motion smooth.
    if (now - clock.last < 32) return;
    clock.last = now;
    const feet = altitudeFeet(), status = statusReadout?.textContent || '';
    const ground = status.includes('MOTOR UIT') || status.includes('MOTOR DRAAIT') || status.includes('TAXI') || status.includes('LANDING · KLAAR');
    const height = ground ? 0 : clamp(feet, 0, 4500);
    camera.position.y = 7 + height * .012;
    camera.position.x = Math.sin(headingDelta(heading()) * Math.PI / 180) * .12;
    camera.lookAt(0, 4 + height * .005, -110);
    placeApproach(airport274, 274, height, true);
    placeApproach(runway000, 0, height, false);
    terrain.position.z = 100;
    renderer.render(scene, camera);
  }
  function updateGuide() {
    const status = statusReadout?.textContent || '';
    const isLanded = status.includes('LANDING · KLAAR OM OPNIEUW TE STARTEN');
    const currentHeading = heading();
    const fuel = Number((fuelReadout?.textContent || '0').replace(',', '.')) || 0;
    const feet = altitudeFeet();
    const fuelFieldLanded = isLanded && Math.abs(headingDelta(274)) < 22;
    refuel.hidden = !fuelFieldLanded;
    if (fuelFieldLanded) {
      instruction.textContent = fuel < 99 ? `Je staat op de verharde baan 274 bij de pompen. Nog ${Math.round(fuel)}% brandstof — tank met de knop hieronder.` : 'Je staat bij de pompen op baan 274. De tank is vol.';
      return;
    }
    if (isLanded) {
      instruction.textContent = 'Je bent geland op baan 000°. Voor tanken: stijg weer op, draai naar 274° en volg de verlichte verharde baan.';
      return;
    }
    if (status.includes('VLUCHT BEËINDIGD')) {
      instruction.textContent = 'Vlucht beëindigd. Herstart en draai daarna naar koers 274° om de luchthaven te zien.';
      return;
    }
    const delta = headingDelta(274), turn = Math.abs(delta) < 7 ? 'Koers klopt: houd 274° aan.' : `Draai ${delta > 0 ? 'rechts' : 'links'} naar 274° (ongeveer ${Math.abs(Math.round(delta))}°).`;
    if (Math.abs(delta) > 85) instruction.textContent = `${turn} De luchthaven verschijnt in beeld wanneer je naar de bestemming draait.`;
    else if (feet > 500) instruction.textContent = `${turn} Volg de verlichte baan naar de verkeerstoren en tankpompen; daal geleidelijk richting 300–500 ft.`;
    else if (feet > 120) instruction.textContent = `${turn} Lijn uit met de baanmarkeringen en houd een rustige daalvlucht aan.`;
    else instruction.textContent = `${turn} Volg de witte baanmarkeringen en nader laag en rustig.`;
  }
  refuel.addEventListener('click', () => {
    if (refuel.hidden) return;
    // The existing normal reset updates the simulator's internal fuel state, not just its display.
    const resetButton = $('resetButton');
    if (!resetButton) return;
    resetButton.click();
    refuel.hidden = true;
    window.setTimeout(updateGuide, 0);
  });

  try {
    setup3D();
    raf = requestAnimationFrame(render);
  } catch (error) {
    console.error('HAVIK 3D scene unavailable:', error);
    fallback.hidden = false;
  }
  updateGuide();
  setInterval(updateGuide, 250);
})();
