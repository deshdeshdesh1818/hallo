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
    @media(max-width:600px){#airportGuide{top:58px;font-size:10px}#refuelButton{bottom:42px;width:max-content;max-width:calc(100% - 24px)}}`;
  document.head.appendChild(css);

  const guide = document.createElement('aside');
  guide.id = 'airportGuide';
  guide.setAttribute('aria-live', 'polite');
  guide.innerHTML = '<strong>HAVIKVELD · TANKSTATION</strong><span class="airport-course">VERHARDE BAAN 274°</span><span id="airportInstruction">Lijn op 000° uit voor de gewone startbaan. Het tankstation verschijnt pas rond koers 274°.</span>';
  view.appendChild(guide);
  const instruction = document.getElementById('airportInstruction');
  const headingReadout = document.getElementById('headingReadout');
  const altitudeReadout = document.getElementById('hudAltitude');
  const statusReadout = document.getElementById('statusText');
  const fuelReadout = document.getElementById('fuelValue');
  const refuel = document.createElement('button');
  refuel.id = 'refuelButton'; refuel.type = 'button'; refuel.hidden = true;
  refuel.textContent = '⛽ TANKEN OP HAVIKVELD';
  view.appendChild(refuel);

  const heading = () => Number.parseInt(headingReadout?.textContent || '0', 10) || 0;
  const altitude = () => Number((altitudeReadout?.textContent || '0').replace(/[,.\s]/g, '')) || 0;
  const deltaTo = target => ((target - heading() + 540) % 360) - 180;
  const material = color => new THREE.MeshStandardMaterial({ color, roughness: .88 });
  let renderer, scene, camera, runway000, airport274, frameId;

  function block(parent, x, y, z, width, height, depth, color, basic = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), basic ? new THREE.MeshBasicMaterial({ color }) : material(color));
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }
  function buildRunway(parent, designation, length = 270, width = 32) {
    block(parent, 0, -.18, 0, width + 8, .25, length + 8, 0x77796d);
    block(parent, 0, -.02, 0, width, .2, length, 0x383e3f);
    for (const x of [-width / 2 + .7, width / 2 - .7]) block(parent, x, .1, 0, .35, .03, length - 4, 0xf0edde, true);
    for (const end of [-1, 1]) {
      for (let i = -4; i <= 4; i++) block(parent, i * 2.8, .12, end * (length / 2 - 12), 1.5, .04, 10, 0xffffff, true);
      // Bold designation block and threshold piano keys remain readable from the approach.
      const z = end * (length / 2 - 30);
      block(parent, -4.5, .13, z, 2.1, .04, 1.1, 0xffffff, true);
      block(parent, -5.3, .13, z - end * 1.3, .5, .04, 2.5, 0xffffff, true);
      block(parent, -3.7, .13, z - end * 1.3, .5, .04, 2.5, 0xffffff, true);
      block(parent, 0, .13, z, 2.1, .04, 1.1, 0xffffff, true);
      block(parent, .8, .13, z + end * 1.3, .5, .04, 2.5, 0xffffff, true);
      block(parent, 5, .13, z, 2.1, .04, 1.1, 0xffffff, true);
      block(parent, 4.2, .13, z + end * 1.3, .5, .04, 2.5, 0xffffff, true);
      block(parent, 5.8, .13, z + end * 1.3, .5, .04, 2.5, 0xffffff, true);
    }
    for (let z = -length / 2 + 25; z < length / 2 - 18; z += 17) block(parent, 0, .12, z, 1, .04, 7, 0xf4efdd, true);
    const lampGeometry = new THREE.SphereGeometry(.55, 8, 6), lampMaterial = new THREE.MeshBasicMaterial({ color: 0xffd789 });
    for (let z = -length / 2; z <= length / 2; z += 12) for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(lampGeometry, lampMaterial); lamp.position.set(side * (width / 2 + 2), .55, z); parent.add(lamp);
    }
    // Taxiway and apron are visible only with the destination airport, not on the ordinary 000 runway.
    if (designation === '274') {
      block(parent, -42, -.03, -24, 9, .18, 75, 0x777b73);
      block(parent, -67, -.02, -59, 52, .18, 42, 0x8b8b7d);
      for (let i = -3; i <= 3; i++) block(parent, -42 + i * 1.25, .1, -60, .4, .04, 5, 0xf3ecd8, true);
    }
  }
  function buildDestinationAirport() {
    airport274 = new THREE.Group(); scene.add(airport274);
    buildRunway(airport274, '274');
    // Large, recognizable hangar and contrasting sliding doors.
    block(airport274, -76, 7, -53, 35, 14, 26, 0xb9a47b);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(25, 9, 4), material(0x704d38));
    roof.rotation.y = Math.PI / 4; roof.position.set(-76, 18.5, -53); airport274.add(roof);
    block(airport274, -76, 5, -39.4, 24, 10, .45, 0x424a48);
    for (let x = -85; x <= -67; x += 6) block(airport274, x, 5, -39, .3, 9, .3, 0xd8c9a6, true);
    // Control tower, glazed cab and red beacon.
    block(airport274, -111, 13, -40, 9, 26, 9, 0xd1c9b2);
    block(airport274, -111, 29, -40, 18, 6, 18, 0x486873);
    block(airport274, -111, 33, -40, 21, .8, 21, 0xe4d3a8);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.25,.25,9,8), material(0xe4e0d1)); mast.position.set(-111,38,-40); airport274.add(mast);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2,10,8), new THREE.MeshBasicMaterial({color:0xf04c37})); beacon.position.set(-111,43,-40); airport274.add(beacon);
    // Tank canopy and bright pump islands.
    block(airport274, -32, 7, -48, 28, 1.5, 19, 0xd9b567);
    for (const x of [-43,-21]) block(airport274,x,3.5,-48,.8,7,.8,0x544d3d);
    for (const x of [-41,-32,-23]) { block(airport274,x,2.2,-48,3.2,4.2,2.7,0xe9e5d4); block(airport274,x,2.8,-46.55,1.6,1,.15,0xd74633,true); }
    block(airport274,-32,13,-48,23,3,1,0x34754c,true);
    // Windsock and approach/PAPI lights at the 274° threshold.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.25,.35,18,8), material(0xe2dfd1)); pole.position.set(45,9,-38); airport274.add(pole);
    for(let i=0;i<6;i++) block(airport274,48+i*2,16,-38,2,1,1,i%2?0xf3eee0:0xe36f3e,true);
    for(let i=-4;i<=4;i++){const lamp=new THREE.Mesh(new THREE.SphereGeometry(.7,8,6),new THREE.MeshBasicMaterial({color:i%2?0xfff0cc:0xffc763}));lamp.position.set(i*3.5,.8,147);airport274.add(lamp);}
  }
  function initialize() {
    if (!window.THREE) throw new Error('Three.js could not load');
    const canvas = document.createElement('canvas'); canvas.id='airport3d'; canvas.setAttribute('aria-hidden','true'); view.appendChild(canvas);
    renderer = new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    renderer.setSize(Math.max(1,view.clientWidth),Math.max(1,view.clientHeight),false);
    renderer.setClearColor(0xa6c8d0,1);
    scene = new THREE.Scene(); scene.background = new THREE.Color(0xa6c8d0); scene.fog = new THREE.Fog(0xa6c8d0,320,900);
    camera = new THREE.PerspectiveCamera(62,Math.max(.1,view.clientWidth/view.clientHeight),.1,1100);
    camera.position.set(0,14,47); camera.lookAt(0,3,-48);
    scene.add(new THREE.HemisphereLight(0xeaf4ff,0x66724b,2));
    const sun = new THREE.DirectionalLight(0xffe6bf,2.2); sun.position.set(-120,180,90); scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800,1800),material(0x718456)); ground.rotation.x=-Math.PI/2; ground.position.y=-.45; scene.add(ground);
    runway000 = new THREE.Group(); scene.add(runway000); buildRunway(runway000,'000',230,27);
    buildDestinationAirport();
    const resize=()=>{const w=Math.max(1,view.clientWidth),h=Math.max(1,view.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
    addEventListener('resize',resize); if(window.ResizeObserver)new ResizeObserver(resize).observe(view); resize();
    function draw(){
      frameId=requestAnimationFrame(draw);
      const current=heading();
      const delta274=Math.abs(deltaTo(274)),delta000=Math.abs(deltaTo(0));
      // Keep the normal runway ahead at 000. Reveal the tank-airport only when the pilot turns toward 274.
      runway000.visible=delta000<=55;
      airport274.visible=delta274<=55;
      const feet=altitude();
      camera.position.y=14+Math.min(feet,4500)*.006;
      camera.position.x=0;
      camera.lookAt(0,3+Math.min(feet,4500)*.002,-48);
      renderer.render(scene,camera);
    }
    draw();
  }
  function updateGuide(){
    const stateText=statusReadout?.textContent||'', landed=stateText.includes('LANDING · KLAAR OM OPNIEUW TE STARTEN');
    const current=heading(), fuel=Number((fuelReadout?.textContent||'0').replace(',','.'))||0;
    const at274=Math.abs(deltaTo(274))<=22;
    // Only offer the fuel control when stopped after landing facing into the 274° field.
    refuel.hidden=!(landed&&at274);
    if(landed&&at274){instruction.textContent=fuel<99?`Je staat op baan 274 bij de tankpompen (${Math.round(fuel)}% brandstof). Tank met de knop.`:'Je staat op baan 274; de tank is vol.';return;}
    if(landed){instruction.textContent='Je bent geland op baan 000°. Draai naar koers 274° om de aparte tankluchthaven te zien.';return;}
    const delta=deltaTo(274),turn=Math.abs(delta)<7?'Koers goed: houd 274° aan.':`Draai ${delta>0?'rechts':'links'} naar 274° (ongeveer ${Math.abs(Math.round(delta))}°).`;
    if(Math.abs(delta)>55){instruction.textContent=`Start en vlieg op koers 000° voor de gewone baan. Het tankstation verschijnt pas wanneer je naar 274° draait.`;return;}
    instruction.textContent=`${turn} Volg de zichtbare verharde baan naar de verkeerstoren en tankpompen; nader rustig.`;
  }
  refuel.addEventListener('click',()=>{
    if(refuel.hidden)return;
    // The existing reset synchronizes the simulator's internal fuel state and instrument readouts.
    document.getElementById('resetButton')?.click();
    refuel.hidden=true;
    window.setTimeout(updateGuide,0);
  });
  try{initialize();}catch(error){console.error('HAVIK 3D initialization failed:',error);instruction.textContent='3D-weergave niet beschikbaar. Controleer WebGL en internetverbinding.';}
  updateGuide(); setInterval(updateGuide,250);
  addEventListener('pagehide',()=>{if(frameId)cancelAnimationFrame(frameId);renderer?.dispose();});
})();
