(() => {
  const canvas = document.getElementById('worldCanvas');
  const ctx = canvas.getContext('2d');

  // Native 16-bit pixel-art world: 80 x 46 tiles @ 16px = 1280 x 736
  const TILE = 16;
  const MAP_W = 80;
  const MAP_H = 46;
  const VW = MAP_W * TILE;
  const VH = MAP_H * TILE;

  const buf = document.createElement('canvas');
  buf.width = VW;
  buf.height = VH;
  const bctx = buf.getContext('2d');
  bctx.imageSmoothingEnabled = false;

  // Cached static terrain layer (rebuilt only when unlocked buildings change)
  const terrainBuf = document.createElement('canvas');
  terrainBuf.width = VW;
  terrainBuf.height = VH;
  const tctx = terrainBuf.getContext('2d');
  tctx.imageSmoothingEnabled = false;
  let terrainKey = '';

  // Dynamic night lightmap canvas (punches warm light pools out of night darkness!)
  const lightBuf = document.createElement('canvas');
  lightBuf.width = VW;
  lightBuf.height = VH;
  const lctx = lightBuf.getContext('2d');

  function loadImg(src) {
    const img = new Image();
    img.src = src;
    return img;
  }

  const IMG = {
    floor: loadImg('/static/assets/tiles/floor.png'),
    floorDetail: loadImg('/static/assets/tiles/floor_detail.png'),
    water: loadImg('/static/assets/tiles/water.png'),
    house: loadImg('/static/assets/tiles/house.png'),
    nature: loadImg('/static/assets/tiles/nature.png'),
    element: loadImg('/static/assets/tiles/element.png'),
    field: loadImg('/static/assets/tiles/field.png'),
    towers: loadImg('/static/assets/tiles/towers.png'),

    // Animated world sprites
    windmill: loadImg('/static/assets/anim/windmill.png'),
    watermill: loadImg('/static/assets/anim/watermill.png'),
    wfTop: loadImg('/static/assets/anim/waterfall_top.png'),
    wfMid: loadImg('/static/assets/anim/waterfall_mid.png'),
    wfBot: loadImg('/static/assets/anim/waterfall_bot.png'),
    ripples: loadImg('/static/assets/anim/ripples.png'),
    plant: loadImg('/static/assets/anim/plant.png'),
    flagBlue: loadImg('/static/assets/anim/flag_blue.png'),

    // Tools & items
    axeHand: loadImg('/static/assets/items/axe_hand.png'),
    pickaxeHand: loadImg('/static/assets/items/pickaxe_hand.png'),
    hammerHand: loadImg('/static/assets/items/hammer_hand.png'),
    forkHand: loadImg('/static/assets/items/fork_hand.png'),
    foodOnigiri: loadImg('/static/assets/items/food_onigiri.png'),
    foodNoodle: loadImg('/static/assets/items/food_noodle.png'),
    foodMeat: loadImg('/static/assets/items/food_meat.png'),
    foodHoney: loadImg('/static/assets/items/food_honey.png'),
    coin: loadImg('/static/assets/items/coin.png'),
    chest: loadImg('/static/assets/items/chest.png'),

    // FX
    smoke: loadImg('/static/assets/fx/smoke.png'),
    smokeRing: loadImg('/static/assets/fx/smoke_ring.png'),
    fire: loadImg('/static/assets/fx/fire.png'),
    spark: loadImg('/static/assets/fx/spark.png'),
    rain: loadImg('/static/assets/fx/rain.png'),
    rainSplash: loadImg('/static/assets/fx/rain_splash.png'),
    clouds: loadImg('/static/assets/fx/clouds.png'),
    leafPink: loadImg('/static/assets/fx/leaf_pink.png'),
    leaf: loadImg('/static/assets/fx/leaf.png'),
    aura: loadImg('/static/assets/fx/aura.png'),

    // Characters
    shadow: loadImg('/static/assets/chars/shadow.png'),
    woman: loadImg('/static/assets/chars/woman.png'),
    hunter: loadImg('/static/assets/chars/hunter.png'),
    villager1: loadImg('/static/assets/chars/villager1.png'),
    villager2: loadImg('/static/assets/chars/villager2.png'),
    villager3: loadImg('/static/assets/chars/villager3.png'),
    villager4: loadImg('/static/assets/chars/villager4.png'),
    villager5: loadImg('/static/assets/chars/villager5.png'),
    noble: loadImg('/static/assets/chars/noble.png'),
    princess: loadImg('/static/assets/chars/princess.png'),
    monk: loadImg('/static/assets/chars/monk.png'),

    // Animals
    pig: loadImg('/static/assets/chars/pig.png'),
    dog: loadImg('/static/assets/animals/dog.png'),
    cat: loadImg('/static/assets/animals/cat.png'),
    chickenW: loadImg('/static/assets/animals/chicken_white.png'),
    chickenB: loadImg('/static/assets/animals/chicken_brown.png'),
    cow: loadImg('/static/assets/animals/cow.png'),
    frog: loadImg('/static/assets/animals/frog.png'),
  };

  const DEFAULT_SPRITE_ORDER = ['woman', 'hunter', 'villager3', 'noble', 'villager1', 'princess', 'monk', 'villager4'];
  const FOODS = ['foodOnigiri', 'foodNoodle', 'foodMeat', 'foodHoney'];
  const BUILD_ICONS = {
    farm: '🌾', well: '🪣', market: '🏪', house2: '🏠', windmill: '⚙️', workshop: '⚒️', tower: '📡', farm_2: '🌾', market_2: '🏪', workshop_2: '⚒️', east_village: '🏘️', south_village: '🏘️',
  };

  // Synthesized cozy 16-bit Web Audio SFX (muted by default, 0 external audio files)
  const SFX = (() => {
    let actx = null;
    let enabled = false;
    function ensure() {
      if (!actx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) actx = new AC();
      }
      if (actx && actx.state === 'suspended') actx.resume();
    }
    function tone(freq, dur, type = 'triangle', vol = 0.06, delay = 0) {
      if (!enabled) return;
      ensure();
      if (!actx) return;
      const t0 = actx.currentTime + delay;
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(actx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
    return {
      toggle() {
        enabled = !enabled;
        if (enabled) { ensure(); tone(523.25, 0.09, 'triangle', 0.06, 0); tone(659.25, 0.12, 'triangle', 0.06, 0.07); }
        return enabled;
      },
      isOn: () => enabled,
      chop: () => tone(155 + Math.random() * 25, 0.06, 'square', 0.035),
      mine: () => { tone(880 + Math.random() * 140, 0.05, 'triangle', 0.04); tone(1320, 0.07, 'sine', 0.025, 0.02); },
      hammer: () => tone(240 + Math.random() * 30, 0.055, 'sawtooth', 0.03),
      coin: () => { tone(987.77, 0.07, 'sine', 0.05, 0); tone(1318.5, 0.14, 'sine', 0.05, 0.06); },
      fanfare: () => {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.18, 'triangle', 0.065, i * 0.08));
      },
      webhook: () => {
        [740, 987.77, 1480].forEach((f, i) => tone(f, 0.12, 'sine', 0.055, i * 0.06));
      },
    };
  })();

  // Camera zoom & pan state
  const cam = { zoom: 1.0, panX: 0, panY: 0, dragging: false, dragMoved: false, sx: 0, sy: 0, spx: 0, spy: 0 };

  let snapshot = null;
  let selectedNpcId = null;
  let prevUnlocked = null;
  let lastStimTs = null;
  let smoothNpcs = {};
  let particles = [];
  let smokePuffs = [];
  let ringBursts = [];
  let radioWaves = [];
  let ripples = [];
  let treeShake = [0, 0, 0, 0];
  let rockShake = [0, 0, 0, 0];
  let sqlOpen = false;
  let activeSqlTab = 'recent';
  let sqlTimer = null;

  let lastW = 0, lastH = 0;
  let lastMs = performance.now();

  // Ambient particles
  const petals = Array.from({ length: 28 }, () => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    vx: 7 + Math.random() * 11,
    vy: 8 + Math.random() * 10,
    frame: Math.floor(Math.random() * 6),
    a: 0.55 + Math.random() * 0.35,
  }));
  const raindrops = Array.from({ length: 85 }, () => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    speed: 190 + Math.random() * 90,
  }));
  const rainSplashes = Array.from({ length: 22 }, () => ({
    x: 24 + Math.random() * (VW - 48),
    y: 24 + Math.random() * (VH - 48),
    t: Math.random() * 3,
  }));
  const fireflies = Array.from({ length: 22 }, () => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    ph: Math.random() * Math.PI * 2,
    sp: 4 + Math.random() * 7,
  }));

  // Living village animals
  const animals = [
    { key: 'dog', x: 18.2, y: 11.4, tx: 22.0, ty: 10.6, minX: 14, maxX: 27, minY: 9.5, maxY: 12.2, spd: 1.35, timer: 1.5, facing: 1, ph: 0, req: null },
    { key: 'cat', x: 13.8, y: 6.4, tx: 14.5, ty: 6.8, minX: 10.5, maxX: 16.0, minY: 5.8, maxY: 8.2, spd: 0.75, timer: 3.0, facing: 1, ph: 1, req: null },
    { key: 'pig', x: 11.6, y: 10.8, tx: 14.2, ty: 10.7, minX: 9.5, maxX: 16.5, minY: 9.8, maxY: 11.6, spd: 0.8, timer: 2.2, facing: 1, ph: 2, req: null },
    { key: 'frog', x: 26.8, y: 16.5, tx: 26.5, ty: 18.2, minX: 25.8, maxX: 27.2, minY: 15.0, maxY: 19.5, spd: 0.65, timer: 3.5, facing: 1, ph: 0, req: null },
    { key: 'chickenW', x: 8.2, y: 16.4, tx: 9.4, ty: 17.2, minX: 6.8, maxX: 10.5, minY: 15.4, maxY: 18.5, spd: 0.9, timer: 1.8, facing: 1, ph: 0, req: 'farm' },
    { key: 'chickenB', x: 9.1, y: 17.4, tx: 7.6, ty: 16.8, minX: 6.8, maxX: 10.5, minY: 15.4, maxY: 18.5, spd: 0.85, timer: 2.4, facing: -1, ph: 1.4, req: 'farm' },
    { key: 'dog', x: 52.0, y: 12.0, tx: 55, ty: 12.6, minX: 49, maxX: 57, minY: 11.5, maxY: 14.0, spd: 0.9, timer: 2, facing: 1, ph: 1, req: 'east_village' },
    { key: 'chickenW', x: 21, y: 33.5, tx: 23, ty: 34, minX: 17, maxX: 24, minY: 32, maxY: 35, spd: 0.75, timer: 2, facing: 1, ph: 0, req: 'south_village' },
    { key: 'cow', x: 4.8, y: 17.4, tx: 6.4, ty: 18.2, minX: 3.0, maxX: 7.4, minY: 16.6, maxY: 19.6, spd: 0.5, timer: 4.0, facing: 1, ph: 0.5, req: 'windmill' },
  ];

  // Interactive forest choppable trees (matches backend WORK_STATIONS.chop 0..3)
  const TARGET_TREES = [
    { tx: 3.2, ty: 2.8, sx: 48, sy: 288, sw: 48, sh: 48 },   // station 0 (oak)
    { tx: 6.6, ty: 2.0, sx: 0,  sy: 288, sw: 48, sh: 48 },   // station 1 (cherry blossom)
    { tx: 1.6, ty: 5.0, sx: 48, sy: 288, sw: 48, sh: 48 },   // station 2 (oak)
    { tx: 4.8, ty: 7.8, sx: 144, sy: 288, sw: 48, sh: 48 },  // station 3 (golden oak)
  ];

  // Interactive quarry mineral veins (matches backend WORK_STATIONS.mine 0..3)
  const TARGET_ROCKS = [
    { tx: 32.4, ty: 5.8, sx: 112, sy: 224, sw: 32, sh: 32 }, // station 0 (copper/gold vein)
    { tx: 34.8, ty: 5.6, sx: 112, sy: 256, sw: 32, sh: 32 }, // station 1 (blue crystal vein)
    { tx: 36.4, ty: 7.8, sx: 112, sy: 224, sw: 32, sh: 32 }, // station 2 (copper/gold vein)
    { tx: 31.0, ty: 8.2, sx: 112, sy: 256, sw: 32, sh: 32 }, // station 3 (blue crystal vein)
  ];

  // Street lantern positions (unlocked by 'workshop')
  const LANTERNS = [
    { tx: 12.1, ty: 9.4 },
    { tx: 16.8, ty: 9.0 },
    { tx: 21.8, ty: 9.0 },
    { tx: 24.8, ty: 9.4 },
    { tx: 27.5, ty: 9.4 },
    { tx: 31.3, ty: 9.4 },
    { tx: 13.6, ty: 6.4 },
    { tx: 19.8, ty: 13.4 },
  ];

  function resize() {
    lastW = window.innerWidth;
    lastH = window.innerHeight;
    canvas.width = lastW;
    canvas.height = lastH;
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  function getScreenRect() {
    const sideCollapsed = document.body.classList.contains('side-collapsed') || lastW <= 960;
    const sidePad = sideCollapsed ? 12 : 306;
    const topPad = 66;
    const botPad = 10;
    const leftPad = 12;
    const availW = Math.max(320, lastW - sidePad - leftPad);
    const availH = Math.max(240, lastH - topPad - botPad);
    const baseScale = Math.min(availW / VW, availH / VH);
    const scale = baseScale * cam.zoom;
    const dw = VW * scale;
    const dh = VH * scale;
    const maxPanX = Math.max(0, (dw - availW) * 0.6 + 120);
    const maxPanY = Math.max(0, (dh - availH) * 0.6 + 90);
    cam.panX = Math.max(-maxPanX, Math.min(maxPanX, cam.panX));
    cam.panY = Math.max(-maxPanY, Math.min(maxPanY, cam.panY));
    return {
      x: leftPad + (availW - dw) * 0.5 + cam.panX,
      y: topPad + (availH - dh) * 0.5 + cam.panY,
      w: dw,
      h: dh,
      scale,
    };
  }

  // Real bitmask autotiler for Ninja Adventure TilesetFloor.png & TilesetWater.png!
  function pickAutotile(grid, x, y, matchFn, colOff, rowOff, innerCols) {
    const n = matchFn(x, y - 1);
    const s = matchFn(x, y + 1);
    const w = matchFn(x - 1, y);
    const e = matchFn(x + 1, y);

    if (!n && !s && !w && !e) return [colOff + 3, rowOff + 3];
    if (!n && s && !w && !e)  return [colOff + 3, rowOff + 0];
    if (n && s && !w && !e)   return [colOff + 3, rowOff + 1];
    if (n && !s && !w && !e)  return [colOff + 3, rowOff + 2];
    if (!n && !s && !w && e)  return [colOff + 0, rowOff + 3];
    if (!n && !s && w && e)   return [colOff + 1, rowOff + 3];
    if (!n && !s && w && !e)  return [colOff + 2, rowOff + 3];

    if (!n && s && !w && e)   return [colOff + 0, rowOff + 0];
    if (!n && s && w && e)    return [colOff + 1, rowOff + 0];
    if (!n && s && w && !e)   return [colOff + 2, rowOff + 0];
    if (n && s && !w && e)    return [colOff + 0, rowOff + 1];
    if (n && s && w && !e)    return [colOff + 2, rowOff + 1];
    if (n && !s && !w && e)   return [colOff + 0, rowOff + 2];
    if (n && !s && w && e)    return [colOff + 1, rowOff + 2];
    if (n && !s && w && !e)   return [colOff + 2, rowOff + 2];

    // All 4 cardinal neighbors match -> check diagonals for inner grass corners
    if (innerCols) {
      const se = matchFn(x + 1, y + 1);
      const sw = matchFn(x - 1, y + 1);
      const ne = matchFn(x + 1, y - 1);
      const nw = matchFn(x - 1, y - 1);
      if (!se && sw && ne && nw) return innerCols.se;
      if (!sw && se && ne && nw) return innerCols.sw;
      if (!ne && se && sw && nw) return innerCols.ne;
      if (!nw && se && sw && ne) return innerCols.nw;
    }
    return [colOff + 1, rowOff + 1];
  }

  function buildTerrain(built) {
    if (!IMG.floor.complete || !IMG.floor.naturalWidth || !IMG.water.complete || !IMG.water.naturalWidth) return;

    // 0 = grass, 1 = dirt road, 2 = golden plaza, 3 = water, 4 = bridge
    const grid = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(0));
    const paint = (x0, y0, x1, y1, val) => {
      for (let y = Math.max(0, y0); y <= Math.min(MAP_H - 1, y1); y++) {
        for (let x = Math.max(0, x0); x <= Math.min(MAP_W - 1, x1); x++) {
          grid[y][x] = val;
        }
      }
    };

    // Eastern crystal river & southern lake
    paint(28, 0, 30, 16, 3);
    paint(27, 16, 33, 20, 3);
    paint(28, 21, 32, 22, 3);

    // Lakes and woodland clearings in the expanded territory.
    paint(58, 24, 66, 29, 3);
    paint(60, 23, 64, 30, 3);
    paint(5, 37, 10, 40, 3);
    paint(6, 36, 9, 41, 3);

    // Core dirt roads: main E-W avenue, NW homestead + forest road, quarry road across bridge
    paint(11, 10, 27, 11, 1);
    paint(31, 9, 34, 10, 1);
    paint(33, 8, 34, 9, 1);
    paint(12, 6, 13, 10, 1);
    paint(6, 6, 12, 7, 1);
    paint(14, 6, 17, 6, 1); // dining patio by house1

    // Central golden cobblestone plaza
    paint(17, 9, 21, 12, 2);

    // Dynamic road spurs unlocked as the village grows!
    if (built.includes('farm')) {
      paint(11, 12, 12, 15, 1);
    }
    if (built.includes('windmill')) {
      paint(6, 14, 10, 15, 1);
    }
    if (built.includes('market')) {
      paint(18, 13, 20, 16, 1);
    }
    if (built.includes('house2')) {
      paint(23, 6, 24, 9, 1);
    }
    if (built.includes('workshop')) {
      paint(24, 12, 25, 15, 1);
    }
    if (built.includes('tower')) {
      paint(18, 6, 19, 8, 1);
    }

    // Roads to the new settlements.
    paint(34, 9, 52, 11, 1);
    paint(19, 16, 20, 32, 1);
    paint(49, 9, 55, 13, 1);
    paint(17, 29, 23, 33, 1);

    // Wooden bridge over river
    paint(28, 9, 30, 11, 4);

    // Pass 1: Lush multi-tone emerald grass tiles from TilesetFloor.png
    const grassVariants = [[11, 12], [11, 12], [12, 12], [13, 12], [14, 12], [15, 12]];
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const h = (x * 37 + y * 73 + ((x * y) % 11)) % 13;
        const [gc, gr] = h < grassVariants.length ? grassVariants[h] : [11, 12];
        tctx.drawImage(IMG.floor, gc * 16, gr * 16, 16, 16, x * 16, y * 16, 16, 16);

        // Subtle floor_detail pebbles / clover tufts on open grass
        if (grid[y][x] === 0 && IMG.floorDetail.complete && IMG.floorDetail.naturalWidth) {
          const dh = (x * 19 + y * 43) % 29;
          if (dh === 0) tctx.drawImage(IMG.floorDetail, 0, 32, 16, 16, x * 16, y * 16, 16, 16);
          else if (dh === 5) tctx.drawImage(IMG.floorDetail, 48, 32, 16, 16, x * 16, y * 16, 16, 16);
          else if (dh === 11) tctx.drawImage(IMG.floorDetail, 80, 32, 16, 16, x * 16, y * 16, 16, 16);
          else if (dh === 17) tctx.drawImage(IMG.floorDetail, 32, 0, 16, 16, x * 16, y * 16, 16, 16);
        }
      }
    }

    // Pass 2: Autotiled Dirt Roads (blending smoothly with plaza & bridge)
    const isRoadLike = (x, y) => {
      if (x < 0 || x >= MAP_W || y < 0 || y >= MAP_H) return false;
      return grid[y][x] === 1 || grid[y][x] === 2 || grid[y][x] === 4;
    };
    const dirtInner = { se: [19, 7], sw: [20, 7], ne: [19, 9], nw: [20, 9] };
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (grid[y][x] === 1 || grid[y][x] === 2) {
          let [tc, tr] = pickAutotile(grid, x, y, isRoadLike, 11, 7, dirtInner);
          if (tc === 12 && tr === 8 && (x + y * 3) % 7 === 0) {
            tc = 12; tr = 11; // subtle pebble variation in solid dirt
          }
          tctx.drawImage(IMG.floor, tc * 16, tr * 16, 16, 16, x * 16, y * 16, 16, 16);
        }
      }
    }

    // Pass 3: Golden Plaza autotiled courtyard overlay
    const isPlaza = (x, y) => x >= 0 && x < MAP_W && y >= 0 && y < MAP_H && grid[y][x] === 2;
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (grid[y][x] === 2) {
          const [pc, pr] = pickAutotile(grid, x, y, isPlaza, 0, 0, null);
          tctx.save();
          tctx.globalAlpha = 0.88;
          tctx.drawImage(IMG.floor, pc * 16, pr * 16, 16, 16, x * 16, y * 16, 16, 16);
          tctx.restore();
        }
      }
    }

    // Pass 4: Autotiled Crystal River & Lake (TilesetWater.png) with seamless inner bank corners
    const isWater = (x, y) => {
      if (y < 0 && x >= 28 && x <= 30) return true;
      if (y >= MAP_H && x >= 28 && x <= 32) return true;
      if (x < 0 || x >= MAP_W || y < 0 || y >= MAP_H) return false;
      return grid[y][x] === 3 || grid[y][x] === 4;
    };
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (grid[y][x] === 3 || grid[y][x] === 4) {
          const [wc, wr] = pickAutotile(grid, x, y, isWater, 0, 6, null);
          tctx.drawImage(IMG.water, wc * 16, wr * 16, 16, 16, x * 16, y * 16, 16, 16);
          if (wc === 1 && wr === 7) {
            if (!isWater(x - 1, y - 1)) tctx.drawImage(IMG.water, 0 * 16, 6 * 16, 6, 6, x * 16, y * 16, 6, 6);
            if (!isWater(x + 1, y - 1)) tctx.drawImage(IMG.water, 2 * 16 + 10, 6 * 16, 6, 6, x * 16 + 10, y * 16, 6, 6);
            if (!isWater(x - 1, y + 1)) tctx.drawImage(IMG.water, 0 * 16, 8 * 16 + 10, 6, 6, x * 16, y * 16 + 10, 6, 6);
            if (!isWater(x + 1, y + 1)) tctx.drawImage(IMG.water, 2 * 16 + 10, 8 * 16 + 10, 6, 6, x * 16 + 10, y * 16 + 10, 6, 6);
          }
        }
      }
    }

    // Lilypads & underwater fish details in the lake
    tctx.drawImage(IMG.water, 11 * 16, 3 * 16, 16, 16, 28 * 16, 18 * 16, 16, 16);
    tctx.drawImage(IMG.water, 11 * 16, 3 * 16, 16, 16, 32 * 16, 19 * 16, 16, 16);
    tctx.drawImage(IMG.water, 11 * 16, 1 * 16, 16, 16, 29 * 16, 17 * 16, 16, 16);

    // Quarry rocky gravel pad (NE across bridge)
    if (IMG.floorDetail.complete) {
      tctx.drawImage(IMG.floorDetail, 0, 16, 16, 16, 32 * 16, 7 * 16, 16, 16);
      tctx.drawImage(IMG.floorDetail, 0, 16, 16, 16, 35 * 16, 8 * 16, 16, 16);
    }

    // Wooden Plank Bridge with railings spanning X=28..30, Y=9..11
    if (IMG.house.complete && IMG.house.naturalWidth) {
      tctx.drawImage(IMG.house, 10 * 16, 15 * 16, 48, 48, 28 * 16, 9 * 16, 48, 48);
    }

    terrainKey = built.slice().sort().join(',') + '|ready';
  }

  function spawnBurst(px, py, kind, count = 6) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7 + (Math.random() - 0.5);
      const spd = 28 + Math.random() * 48;
      particles.push({
        x: px + (Math.random() - 0.5) * 6,
        y: py + (Math.random() - 0.5) * 4,
        vx: Math.cos(ang) * spd,
        vy: -24 - Math.random() * 42,
        g: kind === 'heart' || kind === 'coin' || kind === 'zzz' ? -12 : 135,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.85,
        kind,
        text: kind === 'zzz' ? (i % 2 === 0 ? 'Z' : 'z') : '',
        color: kind === 'wood' ? (i % 2 ? '#d97706' : '#fde68a')
          : kind === 'spark' ? (i % 2 ? '#fef08a' : '#fb923c')
          : kind === 'crop' ? (i % 2 ? '#4ade80' : '#facc15')
          : kind === 'gold' ? (i % 3 === 0 ? '#38bdf8' : '#fbbf24')
          : '#fb7185',
      });
    }
  }

  function spawnSmoke(px, py, scale = 0.75) {
    smokePuffs.push({ x: px, y: py, vy: -10 - Math.random() * 6, vx: 4 + Math.random() * 4, t: 0, dur: 0.9, scale });
  }

  function drawWaterAndGroundFX(t, built, cropStage) {
    const wantKey = built.slice().sort().join(',') + '|ready';
    if (terrainKey !== wantKey) buildTerrain(built);
    bctx.drawImage(terrainBuf, 0, 0);

    // Animated 3-tier waterfall cascading into the northern river head (X=28..30, Y=0..2)
    if (IMG.wfTop.complete && IMG.wfTop.naturalWidth) {
      const f5 = Math.floor(t * 9) % 5;
      const f3 = Math.floor(t * 9) % 3;
      for (let wx = 28; wx <= 30; wx++) {
        bctx.drawImage(IMG.wfTop, f5 * 16, 0, 16, 16, wx * 16, 0, 16, 16);
        bctx.drawImage(IMG.wfMid, f5 * 16, 0, 16, 16, wx * 16, 16, 16, 16);
        bctx.drawImage(IMG.wfBot, f3 * 16, 0, 16, 16, wx * 16, 32, 16, 16);
      }
    }

    // Animated river & lake ripples + bobbing rowboat
    if (IMG.ripples.complete && IMG.ripples.naturalWidth) {
      const rf = Math.floor(t * 5) % 4;
      [[29, 5], [29, 13], [28, 17], [31, 18], [30, 20]].forEach(([rx, ry], idx) => {
        const f = (rf + idx) % 4;
        bctx.drawImage(IMG.ripples, f * 16, 0, 16, 16, rx * 16, ry * 16, 16, 16);
      });
    }
    if (IMG.water.complete && IMG.water.naturalWidth) {
      const bob = Math.round(Math.sin(t * 2.3) * 1.2);
      bctx.drawImage(IMG.water, 26 * 16, 0, 32, 16, 30 * 16, 19 * 16 + bob, 32, 16);
    }

    // Animated swaying meadow plants
    if (IMG.plant.complete && IMG.plant.naturalWidth) {
      const pf = Math.floor(t * 4.2) % 4;
      [[9, 8], [15, 8], [22, 8], [15, 13], [26, 7], [36, 12], [5, 11], [23, 18]].forEach(([px, py], i) => {
        bctx.drawImage(IMG.plant, ((pf + i) % 4) * 16, 0, 16, 16, px * 16, py * 16, 16, 16);
      });
    }

    // Evening / night stone firepit in central plaza (X=19.5, Y=10.2)
    bctx.fillStyle = '#57534e';
    bctx.beginPath();
    bctx.ellipse(19.5 * TILE, 10.3 * TILE, 7, 4.5, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.fillStyle = '#292524';
    bctx.beginPath();
    bctx.ellipse(19.5 * TILE, 10.3 * TILE, 4.5, 2.8, 0, 0, Math.PI * 2);
    bctx.fill();
    if (IMG.fire.complete && IMG.fire.naturalWidth) {
      const ff = Math.floor(t * 12) % 8;
      bctx.drawImage(IMG.fire, ff * 8, 0, 8, 12, Math.round(19.5 * TILE - 4), Math.round(10.3 * TILE - 10), 8, 12);
    }

    // Huerto tilled soil beds & live multi-stage growing crops!
    if (built.includes('farm')) {
      bctx.fillStyle = '#5c3d24';
      bctx.beginPath();
      bctx.roundRect(8.4 * TILE, 15.0 * TILE, 5.4 * TILE, 3.3 * TILE, 5);
      bctx.fill();
      bctx.strokeStyle = '#3e2714';
      bctx.lineWidth = 1;
      bctx.stroke();

      for (let row = 0; row < 3; row++) {
        const ry = (15.45 + row * 0.95) * TILE;
        bctx.fillStyle = '#472e19';
        bctx.fillRect(8.7 * TILE, ry, 4.8 * TILE, 6);
        for (let col = 0; col < 6; col++) {
          const cx = (8.95 + col * 0.78) * TILE;
          const sway = Math.round(Math.sin(t * 2.8 + col * 0.9 + row) * 0.8);
          if (cropStage < 0.35) {
            // Sprouts
            bctx.fillStyle = '#86efac';
            bctx.fillRect(cx, ry + 1, 2, 3);
            bctx.fillRect(cx + 2, ry + 2, 2, 2);
          } else if (cropStage < 0.72) {
            // Lush green stalks
            bctx.fillStyle = '#22c55e';
            bctx.fillRect(cx + sway, ry - 2, 4, 6);
            bctx.fillStyle = '#86efac';
            bctx.fillRect(cx + 1 + sway, ry - 3, 2, 3);
          } else {
            // Ripe golden wheat & harvest berries!
            bctx.fillStyle = '#16a34a';
            bctx.fillRect(cx, ry, 4, 5);
            bctx.fillStyle = row === 1 ? '#fb923c' : '#facc15';
            bctx.fillRect(cx - 1 + sway, ry - 4, 5, 5);
          }
        }
      }
    }

    // Blueprint foundation outline for the NEXT building to unlock!
    const nxt = snapshot && snapshot.state.next_building;
    if (nxt) {
      const boxes = {
        farm:     [8.4, 15.0, 5.4, 3.2],
        well:     [15.4, 8.2, 1.8, 2.0],
        market:   [16.2, 14.2, 6.2, 3.0],
        house2:   [21.5, 3.2, 4.0, 3.0],
        windmill: [3.4, 12.6, 3.2, 3.8],
        workshop: [23.2, 11.8, 4.2, 3.2],
        tower:    [17.0, 2.2, 3.0, 4.4],
        east_village: [49.0, 6.0, 6.0, 4.0],
        south_village: [17.0, 27.0, 6.0, 4.0],
        east_bakery: [58.0, 5.0, 4.5, 4.0],
        south_farm: [25.0, 29.0, 4.0, 4.0],
        east_market: [48.0, 13.0, 6.0, 3.0],
        south_workshop: [10.0, 27.0, 4.0, 4.0],
      };
      const b = boxes[nxt.id] || boxes[nxt.base];
      if (b) {
        const prog = (snapshot.state.build_progress || {})[nxt.id] || 0;
        bctx.save();
        bctx.strokeStyle = prog > 0 ? 'rgba(251, 191, 36, 0.85)' : 'rgba(255, 255, 255, 0.36)';
        bctx.fillStyle = prog > 0 ? 'rgba(251, 191, 36, 0.14)' : 'rgba(255, 255, 255, 0.05)';
        bctx.lineWidth = 1;
        bctx.setLineDash([3, 3]);
        bctx.fillRect(b[0] * TILE, b[1] * TILE, b[2] * TILE, b[3] * TILE);
        bctx.strokeRect(b[0] * TILE, b[1] * TILE, b[2] * TILE, b[3] * TILE);
        bctx.setLineDash([]);

        // Active wooden construction scaffolding when villagers are hammering!
        if (prog > 0) {
          const sx = b[0] * TILE, sy = b[1] * TILE, sw = b[2] * TILE, sh = b[3] * TILE;
          bctx.fillStyle = '#92400e';
          bctx.fillRect(sx, sy, 3, sh);
          bctx.fillRect(sx + sw - 3, sy, 3, sh);
          bctx.fillRect(sx, sy + sh * 0.45, sw, 2);
          bctx.fillRect(sx, sy + 2, sw, 2);
          bctx.fillStyle = '#d97706';
          bctx.fillRect(sx + 3, sy + sh - Math.max(4, sh * prog), sw - 6, 3);
        }
        bctx.restore();
      }
    }
  }

  function collectWorldObjects(t, dt, state) {
    const built = state.unlocked_buildings || [];
    const felled = state.felled_trees || [];
    const list = [];

    const addSprite = (imgKey, sx, sy, sw, sh, tx, ty, sortOffset = sh, extraDraw = null) => {
      const img = IMG[imgKey];
      if (!img || !img.complete || !img.naturalWidth) return;
      list.push({
        sortY: ty * TILE + sortOffset,
        draw: () => {
          bctx.drawImage(img, sx, sy, sw, sh, Math.round(tx * TILE), Math.round(ty * TILE), sw, sh);
          if (extraDraw) extraDraw();
        },
      });
    };

    // New settlements and woodland in the expanded territory.
    const groves = [[42, 2], [45, 1], [66, 2], [69, 4], [72, 2], [74, 14], [70, 18],
      [43, 20], [46, 22], [50, 20], [72, 27], [74, 31], [68, 34], [57, 34],
      [54, 38], [49, 40], [38, 28], [35, 32], [31, 36], [28, 39], [2, 26],
      [5, 28], [2, 32], [14, 37], [17, 40], [23, 38], [39, 39], [64, 40]];
    groves.forEach(([x, y], i) => addSprite('nature', i % 3 === 0 ? 0 : 48, 288, 48, 48, x, y));
    [[55, 23], [67, 25], [56, 30], [65, 31], [3, 35], [11, 40], [35, 24], [75, 38]].forEach(([x, y], i) => {
      addSprite('nature', i % 2 ? 256 : 32, 0, 32, 32, x, y);
    });
    if (built.includes('east_village')) {
      addSprite('house', 0, 0, 64, 48, 49, 6);
      addSprite('house', 192, 0, 64, 48, 55, 6);
    }
    if (built.includes('south_village')) {
      addSprite('house', 0, 0, 64, 48, 17, 27);
      addSprite('house', 304, 0, 64, 48, 23, 27);
    }

    const eastLevel = 1 + built.filter(id => /^east_village_[0-9]+$/.test(id)).length;
    const southLevel = 1 + built.filter(id => /^south_village_[0-9]+$/.test(id)).length;
    if (eastLevel >= 2) addSprite('house', 0, 0, 64, 48, 65, 6);
    if (eastLevel >= 3) addSprite('house', 192, 0, 64, 48, 69, 6);
    if (southLevel >= 2) addSprite('house', 0, 0, 64, 48, 29, 27);
    if (southLevel >= 3) addSprite('house', 192, 0, 64, 48, 33, 27);
    if (eastLevel >= 4) addSprite('house', 304, 0, 64, 48, 65, 14);
    if (eastLevel >= 5) addSprite('house', 0, 0, 64, 48, 70, 14);
    if (southLevel >= 4) addSprite('house', 0, 0, 64, 48, 28, 35);
    if (southLevel >= 5) addSprite('house', 192, 0, 64, 48, 34, 35);
    if (built.includes('east_bakery')) {
      addSprite('house', 0, 0, 64, 48, 58, 5);
      addSprite('house', 464, 176, 32, 32, 62, 7);
    }
    if (built.includes('south_farm')) {
      addSprite('element', 240, 0, 16, 16, 25, 30);
      addSprite('element', 0, 48, 32, 32, 27, 31);
      addSprite('house', 304, 224, 48, 32, 24, 33);
    }
    if (built.includes('east_market')) {
      addSprite('house', 256, 256, 48, 32, 48, 13);
      addSprite('house', 304, 256, 48, 32, 51, 13);
      addSprite('house', 304, 224, 48, 32, 54, 14);
    }
    if (built.includes('south_workshop')) {
      addSprite('house', 304, 0, 64, 48, 10, 27);
      addSprite('element', 64, 48, 32, 32, 14, 29);
      addSprite('nature', 112, 224, 32, 32, 8, 29);
    }

    // 1. Dense Forest Backdrop (NW perimeter) & Wildflowers
    addSprite('nature', 0, 32, 64, 48, 0.2, 0.2);
    addSprite('nature', 64, 32, 64, 48, 4.4, 0.0);
    addSprite('nature', 32, 0, 32, 32, 8.8, 0.8);
    addSprite('nature', 256, 0, 32, 32, 0.2, 8.6);
    addSprite('nature', 32, 0, 32, 32, 0.4, 11.8);
    addSprite('nature', 48, 288, 48, 48, 0.2, 18.2);
    addSprite('nature', 0, 288, 48, 48, 35.8, 17.6);
    addSprite('nature', 32, 0, 32, 32, 36.8, 13.8);
    addSprite('nature', 256, 0, 32, 32, 34.4, 19.2);

    // Interactive choppable forest trees (shake when chopped, turn into stumps when felled!)
    TARGET_TREES.forEach((tr, idx) => {
      treeShake[idx] *= Math.exp(-12 * dt);
      if (felled.includes(idx)) {
        addSprite('nature', 32, 128, 32, 32, tr.tx + 0.5, tr.ty + 1.0, 28);
      } else {
        const shakePx = Math.round(Math.sin(t * 48) * treeShake[idx]);
        list.push({
          sortY: tr.ty * TILE + tr.sh,
          draw: () => {
            if (IMG.nature.complete && IMG.nature.naturalWidth) {
              bctx.drawImage(IMG.nature, tr.sx, tr.sy, tr.sw, tr.sh, Math.round(tr.tx * TILE + shakePx), Math.round(tr.ty * TILE), tr.sw, tr.sh);
            }
          },
        });
      }
    });

    // Wildflowers & bushes scattered organically
    [[9.6, 8.4, 0, 11], [15.0, 7.6, 1, 11], [21.6, 7.8, 3, 11], [25.6, 8.2, 6, 11],
     [14.2, 13.6, 0, 11], [23.2, 17.4, 3, 11], [7.2, 12.6, 6, 11], [32.0, 12.6, 1, 11]].forEach(([tx, ty, fc, fr]) => {
      addSprite('nature', fc * 16, fr * 16, 16, 16, tx, ty, 14);
    });

    // 2. Starting Homestead (house1) — Clean warm cottage, bread oven, picnic table, doghouse, lumber pile
    addSprite('house', 0, 0, 64, 48, 11.0, 3.0);
    addSprite('house', 464, 176, 32, 32, 15.2, 3.8); // Stone bread oven
    addSprite('element', 176, 16, 48, 16, 14.8, 5.8, 14); // Picnic dining table
    addSprite('element', 192, 0, 16, 16, 10.0, 4.2); // Doghouse
    addSprite('element', 0, 112, 16, 32, 10.3, 3.4); // Potted plant
    addSprite('element', 0, 32, 16, 16, 17.2, 8.5);  // Plaza noticeboard
    if ((state.resources?.wood || 0) >= 4) {
      addSprite('house', 496, 256, 32, 48, 8.8, 3.0); // Lumber stockpile
    }

    // 3. Eastern Granite & Crystal Quarry (across wooden bridge)
    addSprite('nature', 272, 224, 64, 48, 33.0, 2.2); // Big granite cliff boulder
    addSprite('nature', 336, 224, 32, 48, 37.2, 3.4); // Tall granite spire
    addSprite('element', 32, 48, 32, 32, 31.0, 6.0);  // Ore handcart loaded with stone
    TARGET_ROCKS.forEach((rk, idx) => {
      rockShake[idx] *= Math.exp(-14 * dt);
      const sxPx = Math.round(Math.sin(t * 55) * rockShake[idx]);
      list.push({
        sortY: rk.ty * TILE + rk.sh,
        draw: () => {
          if (IMG.nature.complete && IMG.nature.naturalWidth) {
            bctx.drawImage(IMG.nature, rk.sx, rk.sy, rk.sw, rk.sh, Math.round(rk.tx * TILE + sxPx), Math.round(rk.ty * TILE), rk.sw, rk.sh);
          }
        },
      });
    });

    // 4. Dynamic Age of Empires Unlocked Buildings!
    if (built.includes('farm')) {
      addSprite('element', 240, 0, 16, 16, 10.8, 14.1); // Scarecrow
      addSprite('element', 0, 48, 32, 32, 6.8, 16.0);   // Harvest cart
      addSprite('element', 80, 0, 16, 16, 13.8, 14.8);  // Water barrel
    }

    if (built.includes('well')) {
      addSprite('element', 112, 16, 16, 32, 15.8, 8.2); // Roofed stone water well
      addSprite('element', 80, 0, 16, 16, 15.1, 9.2);   // Water bucket
    }

    if (built.includes('market')) {
      addSprite('house', 256, 256, 48, 32, 16.1, 13.8); // West market canopy
      addSprite('house', 304, 256, 48, 32, 19.5, 13.8); // East market canopy
      addSprite('house', 256, 224, 48, 32, 16.1, 15.5, 24); // Spice barrels
      addSprite('house', 304, 224, 48, 32, 19.5, 15.5, 24); // Bread & fruit baskets
      addSprite('house', 352, 320, 16, 32, 15.1, 13.8); // Festival banner left
      addSprite('house', 368, 320, 16, 32, 22.6, 13.8); // Festival banner right
    }

    if (built.includes('house2')) {
      addSprite('house', 192, 0, 64, 48, 21.5, 3.0);    // Crimson tile-roof Inn
      addSprite('element', 224, 32, 32, 32, 25.6, 3.8); // Colorful clothesline
      addSprite('element', 0, 112, 16, 32, 20.8, 3.6);  // Potted plant
    }

    if (built.includes('windmill')) {
      // Round windmill tower + live 64x64 rotating wooden blades!
      list.push({
        sortY: (12.0 + 4) * TILE,
        draw: () => {
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 464, 64, 48, 64, Math.round(3.5 * TILE), Math.round(11.8 * TILE), 48, 64);
          }
          if (IMG.windmill.complete && IMG.windmill.naturalWidth) {
            const wf = Math.floor(t * 5.5) % 4;
            bctx.drawImage(IMG.windmill, wf * 64, 0, 64, 64, Math.round(3.5 * TILE - 8), Math.round(11.8 * TILE - 12), 64, 64);
          }
        },
      });
      addSprite('element', 64, 48, 32, 32, 6.4, 12.8); // Grain crates
    }

    if (built.includes('workshop')) {
      addSprite('house', 304, 0, 64, 48, 23.0, 11.4); // Slate-roof Forge & Workshop
      // Spinning watermill wheel right on the river!
      list.push({
        sortY: 14.5 * TILE,
        draw: () => {
          if (IMG.watermill.complete && IMG.watermill.naturalWidth) {
            const mf = Math.floor(t * 6) % 3;
            bctx.drawImage(IMG.watermill, mf * 34, 0, 34, 36, Math.round(27.0 * TILE), Math.round(12.2 * TILE), 34, 36);
          }
        },
      });
      // Street lanterns along village avenues
      LANTERNS.forEach(lt => {
        list.push({
          sortY: (lt.ty + 0.8) * TILE,
          draw: () => {
            const lx = Math.round(lt.tx * TILE), ly = Math.round(lt.ty * TILE);
            bctx.fillStyle = '#451a03';
            bctx.fillRect(lx + 7, ly + 4, 2, 10);
            bctx.fillStyle = '#78350f';
            bctx.fillRect(lx + 5, ly + 2, 6, 3);
            const isNight = state.hour >= 19.2 || state.hour < 6.3;
            bctx.fillStyle = isNight ? '#fef08a' : '#cbd5e1';
            bctx.fillRect(lx + 6, ly + 4, 4, 4);
          },
        });
      });
    }

    if (built.includes('tower')) {
      // 5-tile tall Cloud IoT Watchtower + floating crystal + waving blue flag
      list.push({
        sortY: (1.2 + 5) * TILE,
        draw: () => {
          const txPx = Math.round(17.0 * TILE), tyPx = Math.round(1.2 * TILE);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 256, 96, 48, 80, txPx, tyPx, 48, 80);
          }
          if (IMG.towers.complete && IMG.towers.naturalWidth) {
            const hover = Math.round(Math.sin(t * 3.2) * 2);
            bctx.drawImage(IMG.towers, 320, 64, 32, 32, txPx + 8, tyPx - 12 + hover, 32, 32);
          }
          if (IMG.flagBlue.complete && IMG.flagBlue.naturalWidth) {
            const ff = Math.floor(t * 7) % 4;
            bctx.drawImage(IMG.flagBlue, ff * 16, 0, 16, 16, txPx + 34, tyPx - 4, 16, 16);
          }
        },
      });
    }

    // Cloud supply drop treasure chest in central plaza!
    if (state.supply_chest && IMG.chest.complete && IMG.chest.naturalWidth) {
      list.push({
        sortY: 11.4 * TILE,
        draw: () => {
          bctx.drawImage(IMG.chest, 16, 0, 16, 14, Math.round(18.0 * TILE), Math.round(10.5 * TILE), 16, 14);
        },
      });
    }

    // 5. Roaming Village Animals
    animals.forEach(an => {
      if (an.req && !built.includes(an.req)) return;
      an.timer -= dt;
      const dx = an.tx - an.x;
      const dy = an.ty - an.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.08) {
        an.x += (dx / d) * dt * an.spd;
        an.y += (dy / d) * dt * an.spd;
        an.facing = dx >= 0 ? 1 : -1;
        an.ph += dt * 7.5;
      } else if (an.timer <= 0) {
        an.tx = an.minX + Math.random() * (an.maxX - an.minX);
        an.ty = an.minY + Math.random() * (an.maxY - an.minY);
        an.timer = 2.0 + Math.random() * 3.8;
      }
      const aImg = IMG[an.key];
      if (aImg && aImg.complete && aImg.naturalWidth) {
        list.push({
          sortY: an.y * TILE,
          draw: () => {
            const f = d > 0.08 ? (Math.floor(an.ph) % 2) : 0;
            if (IMG.shadow.complete && IMG.shadow.naturalWidth) {
              bctx.drawImage(IMG.shadow, Math.round(an.x * TILE - 5), Math.round(an.y * TILE - 2), 10, 5);
            }
            bctx.save();
            bctx.translate(Math.round(an.x * TILE), Math.round(an.y * TILE - 13));
            bctx.scale(an.facing, 1);
            bctx.drawImage(aImg, f * 16, 0, 16, 16, -8, 0, 16, 16);
            bctx.restore();
          },
        });
      }
    });

    return list;
  }

  function drawToolInHand(act, px, py, dir, swingPhase) {
    const toolMap = { chop: 'axeHand', mine: 'pickaxeHand', build: 'hammerHand', farm: 'forkHand' };
    const tImg = IMG[toolMap[act]];
    if (!tImg || !tImg.complete || !tImg.naturalWidth) return;

    const swing = Math.sin(swingPhase * Math.PI); // 0 -> 1 -> 0
    let ox = 0, oy = -5, rot = 0, flipX = 1;
    if (dir === 2) { // left
      ox = -7; oy = -6; flipX = -1; rot = -0.5 + swing * 1.35;
    } else if (dir === 3) { // right
      ox = 7; oy = -6; rot = -0.5 + swing * 1.35;
    } else if (dir === 1) { // up
      ox = 5; oy = -10; rot = -0.8 + swing * 1.2;
    } else { // down
      ox = 5; oy = -3; rot = -0.3 + swing * 1.3;
    }

    bctx.save();
    bctx.translate(Math.round(px + ox), Math.round(py + oy));
    bctx.scale(flipX, 1);
    bctx.rotate(rot);
    bctx.drawImage(tImg, -4, -6);
    bctx.restore();
  }

  function drawNpcSprite(npc, idx, t, dt) {
    const sm = smoothNpcs[npc.npc_id] || {
      x: npc.x * VW,
      y: npc.y * VH,
      dir: npc.facing || 0,
      phase: Math.random() * 4,
      workClock: 0,
      lastStrike: -1,
      moving: false,
    };

    const tgtX = npc.x * VW;
    const tgtY = npc.y * VH;
    const k = 1 - Math.exp(-11.0 * dt);
    const prevX = sm.x, prevY = sm.y;
    sm.x += (tgtX - sm.x) * k;
    sm.y += (tgtY - sm.y) * k;

    const vx = (sm.x - prevX) / dt;
    const vy = (sm.y - prevY) / dt;
    const spd = Math.hypot(vx, vy);
    sm.moving = spd > 3.2 || Boolean(npc.moving);

    if (spd > 2.4) {
      if (Math.abs(vx) > Math.abs(vy)) sm.dir = vx < 0 ? 2 : 3;
      else sm.dir = vy < 0 ? 1 : 0;
    } else if (npc.facing != null) {
      sm.dir = npc.facing;
    }

    if (sm.moving) sm.phase += dt * (npc.boost_ticks > 0 ? 13.0 : 8.8);
    smoothNpcs[npc.npc_id] = sm;

    const sprKey = (npc.sprite && IMG[npc.sprite]) ? npc.sprite : DEFAULT_SPRITE_ORDER[idx % DEFAULT_SPRITE_ORDER.length];
    const spr = IMG[sprKey];
    const act = npc.current_action;
    const px = Math.round(sm.x);
    const py = Math.round(sm.y);

    // Selection highlight ring & level-up aura under feet
    if (npc.npc_id === selectedNpcId) {
      bctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.ellipse(px, py - 1, 9 + Math.sin(t * 5) * 1, 4.5, 0, 0, Math.PI * 2);
      bctx.stroke();
    }
    if (npc.celebrate_ticks > 0 && IMG.aura.complete && IMG.aura.naturalWidth) {
      const af = Math.floor(t * 10) % 6;
      bctx.drawImage(IMG.aura, af * 32, 0, 32, 32, px - 16, py - 18, 32, 32);
    }

    // Cozy sleeping mat under villager when sleeping!
    if (npc.working && act === 'sleep') {
      bctx.fillStyle = '#7c2d12';
      bctx.beginPath();
      bctx.roundRect(px - 9, py - 11, 18, 13, 3);
      bctx.fill();
      bctx.fillStyle = '#fef3c7';
      bctx.fillRect(px - 7, py - 10, 14, 4);
    } else if (IMG.shadow.complete && IMG.shadow.naturalWidth) {
      bctx.drawImage(IMG.shadow, px - 6, py - 2, 12, 6);
    }

    // Choose exact Ninja Adventure sprite pose (row 0..3 walk, row 4 tool swing, row 6 special poses!)
    let col = sm.dir;
    let row = 0;
    let bobY = 0;
    let swingCycle = 0;

    if (npc.celebrate_ticks > 0) {
      // Row 6, Col 1: Both arms raised victory pose!
      col = 1;
      row = 6;
      bobY = -Math.abs(Math.round(Math.sin(t * 11) * 2.5));
    } else if (npc.working && act === 'sleep') {
      // Row 6, Col 0: Curled sleeping pose with closed eyes!
      col = 0;
      row = 6;
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 1.4) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 1.4);
        spawnBurst(px + 4, py - 14, 'zzz', 1);
      }
    } else if (npc.working && act === 'eat') {
      // Row 6, Col 2: Sitting & eating pose + real food dish + oven chimney smoke!
      col = 2;
      row = 6;
      bobY = Math.round(Math.sin(t * 10) * 0.8);
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 2.0) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 2.0);
        spawnSmoke(16.1 * TILE, 3.6 * TILE, 0.65); // Bread oven chimney puff!
        spawnBurst(px, py - 15, 'heart', 1);
      }
    } else if (npc.working && (act === 'chat' || act === 'trade')) {
      // Row 6, Col 3: Waving / talking gesture!
      col = (Math.floor(t * 3.5) % 2 === 0) ? 3 : 0;
      row = col === 3 ? 6 : 0;
      sm.workClock += dt;
      if (act === 'trade' && Math.floor(sm.workClock * 2.2) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 2.2);
        spawnBurst(px, py - 15, 'coin', 1);
        SFX.coin();
      }
    } else if (npc.working && (act === 'chop' || act === 'mine' || act === 'farm' || act === 'build')) {
      // Rhythmic physical tool swing cycle!
      sm.workClock += dt * 3.2;
      const strikeIdx = Math.floor(sm.workClock);
      swingCycle = sm.workClock - strikeIdx; // 0..1
      row = swingCycle > 0.38 && swingCycle < 0.86 ? 4 : 0;

      if (strikeIdx !== sm.lastStrike && swingCycle >= 0.52) {
        sm.lastStrike = strikeIdx;
        const stIdx = (npc.station_idx || 0) % 4;
        if (act === 'chop') {
          treeShake[stIdx] = 2.6;
          spawnBurst(px + (sm.dir === 2 ? -10 : 8), py - 10, 'wood', 5);
          SFX.chop();
        } else if (act === 'mine') {
          if (npc.node === 'quarry') rockShake[stIdx] = 2.4;
          spawnBurst(px + (sm.dir === 2 ? -9 : 9), py - 10, 'spark', 6);
          SFX.mine();
        } else if (act === 'farm') {
          spawnBurst(px, py - 6, 'crop', 4);
        } else if (act === 'build') {
          spawnSmoke(px + (sm.dir === 2 ? -8 : 8), py - 6, 0.55);
          spawnBurst(px, py - 9, 'wood', 3);
          SFX.hammer();
        }
      }
    } else if (sm.moving) {
      row = Math.floor(sm.phase) % 4;
    } else {
      sm.workClock = 0;
      sm.lastStrike = -1;
    }

    // Draw tool behind character if facing UP
    const hasTool = npc.working && (act === 'chop' || act === 'mine' || act === 'farm' || act === 'build');
    if (hasTool && sm.dir === 1) drawToolInHand(act, px, py + bobY, sm.dir, swingCycle);

    if (spr && spr.complete && spr.naturalWidth) {
      bctx.drawImage(spr, col * 16, row * 16, 16, 16, px - 8, py - 14 + bobY, 16, 16);
    }

    // Draw tool in front of character when facing down/left/right
    if (hasTool && sm.dir !== 1) drawToolInHand(act, px, py + bobY, sm.dir, swingCycle);

    // Draw appetizing pixel food plate right in front of villager when eating!
    if (npc.working && act === 'eat') {
      const fImg = IMG[FOODS[idx % FOODS.length]];
      if (fImg && fImg.complete && fImg.naturalWidth) {
        bctx.drawImage(fImg, 0, 0, 16, 16, px - 5, py - 4, 11, 11);
      }
    }

    // Crisp pixel work-progress bar right under villager while working!
    if (npc.working && npc.action_progress > 0) {
      bctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      bctx.fillRect(px - 8, py + 2, 16, 3);
      bctx.fillStyle = act === 'build' ? '#fbbf24' : '#34d399';
      bctx.fillRect(px - 7, py + 3, Math.round(14 * Math.min(1, npc.action_progress)), 1);
    }

    return sm;
  }

  function updateAndDrawFX(t, dt, state) {
    // 1. Smoke puffs (chimney, construction dust)
    smokePuffs = smokePuffs.filter(s => s.t < s.dur);
    smokePuffs.forEach(s => {
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (IMG.smoke.complete && IMG.smoke.naturalWidth) {
        const f = Math.min(5, Math.floor((s.t / s.dur) * 6));
        const sz = Math.round(24 * s.scale);
        bctx.save();
        bctx.globalAlpha = Math.max(0, 0.82 * (1 - s.t / s.dur));
        bctx.drawImage(IMG.smoke, f * 32, 0, 32, 32, Math.round(s.x - sz / 2), Math.round(s.y - sz / 2), sz, sz);
        bctx.restore();
      }
    });

    // 2. Building inauguration expanding smoke rings
    ringBursts = ringBursts.filter(rb => rb.t < rb.dur);
    ringBursts.forEach(rb => {
      rb.t += dt;
      if (IMG.smokeRing.complete && IMG.smokeRing.naturalWidth) {
        const f = Math.min(5, Math.floor((rb.t / rb.dur) * 6));
        bctx.drawImage(IMG.smokeRing, f * 40, 0, 40, 14, Math.round(rb.x - 20), Math.round(rb.y - 7), 40, 14);
      }
    });

    // 3. Ballistic pixel particles (wood chips, sparks, crops, coins, hearts, Zzz)
    particles = particles.filter(p => p.life > 0);
    particles.forEach(p => {
      p.life -= dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const al = Math.max(0, Math.min(1, p.life / p.maxLife));
      bctx.save();
      bctx.globalAlpha = al;
      if (p.kind === 'coin' && IMG.coin.complete && IMG.coin.naturalWidth) {
        bctx.drawImage(IMG.coin, Math.round(p.x - 3), Math.round(p.y - 3), 7, 7);
      } else if (p.kind === 'zzz') {
        bctx.fillStyle = '#bae6fd';
        bctx.font = 'bold 7px monospace';
        bctx.fillText(p.text, Math.round(p.x), Math.round(p.y));
      } else if (p.kind === 'heart') {
        bctx.fillStyle = '#fb7185';
        bctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 3);
      } else {
        bctx.fillStyle = p.color;
        bctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
      }
      bctx.restore();
    });

    // 4. IoT Tower / Plaza radio signal waves on external stimulus!
    radioWaves = radioWaves.filter(rw => rw.a > 0.03);
    radioWaves.forEach(rw => {
      rw.r += dt * 75;
      rw.a *= Math.exp(-1.7 * dt);
      bctx.save();
      bctx.strokeStyle = `rgba(56, 189, 248, ${rw.a})`;
      bctx.lineWidth = 1.5;
      bctx.beginPath();
      bctx.arc(rw.x, rw.y, rw.r, 0, Math.PI * 2);
      bctx.stroke();
      bctx.restore();
    });

    // 5. Weather FX (Sunny petals / Festival sakura + fireworks / Rainstorm + puddle splashes)
    const weather = state.weather || 'sunny';
    if (weather === 'rain') {
      if (IMG.rainSplash.complete && IMG.rainSplash.naturalWidth) {
        rainSplashes.forEach(sp => {
          sp.t = (sp.t + dt * 7) % 3;
          const f = Math.floor(sp.t);
          bctx.globalAlpha = 0.65;
          bctx.drawImage(IMG.rainSplash, f * 8, 0, 8, 8, Math.round(sp.x), Math.round(sp.y), 8, 8);
        });
      }
      bctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
      bctx.lineWidth = 1;
      raindrops.forEach(rd => {
        rd.x -= rd.speed * 0.28 * dt;
        rd.y += rd.speed * dt;
        if (rd.y > VH) { rd.y = -8; rd.x = Math.random() * (VW + 60); }
        if (rd.x < -10) rd.x += VW + 40;
        bctx.beginPath();
        bctx.moveTo(Math.round(rd.x), Math.round(rd.y));
        bctx.lineTo(Math.round(rd.x - 3), Math.round(rd.y + 7));
        bctx.stroke();
      });
      bctx.globalAlpha = 1;
    } else if (IMG.leafPink.complete && IMG.leafPink.naturalWidth) {
      const count = weather === 'festival' ? petals.length : 14;
      for (let i = 0; i < count; i++) {
        const pt = petals[i];
        const mult = weather === 'festival' ? 1.7 : 1.0;
        pt.x += pt.vx * mult * dt;
        pt.y += pt.vy * mult * dt + Math.sin(t * 2.2 + pt.x * 0.06) * 4 * dt;
        if (pt.x > VW + 10) pt.x = -8;
        if (pt.y > VH + 10) pt.y = -8;
        const f = Math.floor(t * 4.5 + pt.frame) % 6;
        bctx.globalAlpha = pt.a * (weather === 'festival' ? 0.9 : 0.6);
        bctx.drawImage(IMG.leafPink, f * 12, 0, 12, 7, Math.round(pt.x), Math.round(pt.y), 10, 6);
      }
      bctx.globalAlpha = 1;
      if (weather === 'festival' && Math.random() < dt * 2.6) {
        spawnBurst(14 * TILE + Math.random() * 12 * TILE, 5 * TILE + Math.random() * 6 * TILE, 'gold', 12);
      }
    }

    // Subtle drifting cloud shadow on sunny days
    if (weather !== 'rain' && IMG.clouds.complete && IMG.clouds.naturalWidth) {
      const cx = ((t * 9) % (VW + 180)) - 120;
      bctx.save();
      bctx.globalAlpha = 0.09;
      bctx.drawImage(IMG.clouds, Math.round(cx), 42, 120, 54);
      bctx.drawImage(IMG.clouds, Math.round((cx + 320) % (VW + 180) - 90), 185, 110, 48);
      bctx.restore();
    }

    // 6. Dynamic Day / Sunset / Starry Night Lightmap with real warm light pools!
    const h = state.hour != null ? state.hour : 12;
    const built = state.unlocked_buildings || [];
    let nightAlpha = 0;
    let ambientRgb = '12, 20, 42';

    if (weather === 'rain') {
      bctx.fillStyle = 'rgba(30, 58, 95, 0.18)';
      bctx.fillRect(0, 0, VW, VH);
    }

    if (h >= 18.5 && h < 21.0) {
      // Golden hour -> dusk transition
      const u = (h - 18.5) / 2.5;
      bctx.fillStyle = `rgba(194, 75, 22, ${0.08 + Math.sin(u * Math.PI) * 0.16})`;
      bctx.fillRect(0, 0, VW, VH);
      nightAlpha = Math.max(0, (u - 0.35) / 0.65) * 0.54;
    } else if (h >= 21.0 || h < 5.2) {
      nightAlpha = 0.56;
    } else if (h >= 5.2 && h < 7.2) {
      const u = 1 - (h - 5.2) / 2.0;
      nightAlpha = u * 0.48;
      bctx.fillStyle = `rgba(234, 138, 46, ${0.12 * u})`;
      bctx.fillRect(0, 0, VW, VH);
    }

    if (nightAlpha > 0.03) {
      lctx.clearRect(0, 0, VW, VH);
      lctx.fillStyle = `rgba(${ambientRgb}, ${nightAlpha})`;
      lctx.fillRect(0, 0, VW, VH);

      const punchLight = (lx, ly, r, warmAlpha = 0.24) => {
        lctx.save();
        lctx.globalCompositeOperation = 'destination-out';
        const g = lctx.createRadialGradient(lx, ly, 3, lx, ly, r);
        g.addColorStop(0, 'rgba(0,0,0,0.95)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.45)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(lx, ly, r, 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();

        // Warm amber halo on main buffer
        const wg = bctx.createRadialGradient(lx, ly, 2, lx, ly, r * 0.85);
        wg.addColorStop(0, `rgba(253, 224, 71, ${warmAlpha * (nightAlpha / 0.56)})`);
        wg.addColorStop(1, 'rgba(253, 224, 71, 0)');
        bctx.fillStyle = wg;
        bctx.beginPath();
        bctx.arc(lx, ly, r * 0.85, 0, Math.PI * 2);
        bctx.fill();
      };

      const flicker = Math.sin(t * 9) * 2;
      // Starting cottage windows + bread oven + plaza campfire
      punchLight(13.0 * TILE, 5.1 * TILE, 42);
      punchLight(16.1 * TILE, 5.0 * TILE, 28 + flicker * 0.5);
      punchLight(19.5 * TILE, 10.2 * TILE, 48 + flicker, 0.30);

      if (built.includes('house2')) punchLight(23.5 * TILE, 5.1 * TILE, 42);
      if (built.includes('market')) punchLight(19.2 * TILE, 15.2 * TILE, 36);
      if (built.includes('windmill')) punchLight(5.0 * TILE, 14.5 * TILE, 34);
      if (built.includes('tower')) punchLight(18.5 * TILE, 1.4 * TILE, 38, 0.28);
      if (built.includes('east_village')) punchLight(52 * TILE, 9 * TILE, 55);
      if (built.includes('south_village')) punchLight(20 * TILE, 30 * TILE, 55);
      if (built.includes('east_bakery')) punchLight(61 * TILE, 8 * TILE, 38);
      if (built.includes('south_workshop')) punchLight(12 * TILE, 30 * TILE, 38);
      if (built.includes('workshop')) {
        punchLight(25.0 * TILE, 13.6 * TILE, 40);
        LANTERNS.forEach(lt => punchLight((lt.tx + 0.5) * TILE, (lt.ty + 0.4) * TILE, 30, 0.22));
      }

      bctx.drawImage(lightBuf, 0, 0);

      // Twinkling forest & river fireflies at night!
      fireflies.forEach(ff => {
        ff.x += Math.cos(t * 0.9 + ff.ph) * ff.sp * dt;
        ff.y += Math.sin(t * 1.2 + ff.ph) * ff.sp * dt;
        const glow = 0.4 + 0.6 * Math.sin(t * 4.5 + ff.ph);
        bctx.fillStyle = `rgba(190, 242, 100, ${glow * (nightAlpha / 0.56)})`;
        bctx.fillRect(Math.round(ff.x), Math.round(ff.y), 2, 2);
      });
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.06, Math.max(0.008, (now - lastMs) * 0.001));
    lastMs = now;
    const t = now * 0.001;
    if (!snapshot) return;

    const st = snapshot.state;
    const built = st.unlocked_buildings || [];

    drawWaterAndGroundFX(t, built, st.crop_stage || 0.4);

    const drawList = collectWorldObjects(t, dt, st);
    const projected = [];
    snapshot.npcs.forEach((n, idx) => {
      const sm = smoothNpcs[n.npc_id] || { x: n.x * VW, y: n.y * VH };
      drawList.push({
        sortY: sm.y,
        draw: () => {
          const updated = drawNpcSprite(n, idx, t, dt);
          projected.push({ n, sm: updated });
        },
      });
    });

    drawList.sort((a, b) => a.sortY - b.sortY);
    drawList.forEach(item => item.draw());
    updateAndDrawFX(t, dt, st);

    // Blit seamless emerald pixel-art meadow margin + crisp pixel-art world buffer
    const rect = getScreenRect();
    ctx.imageSmoothingEnabled = false;
    if (IMG.floor.complete && IMG.floor.naturalWidth) {
      const ts = Math.max(16, Math.round(TILE * rect.scale));
      const ox = ((Math.round(rect.x) % ts) + ts) % ts - ts;
      const oy = ((Math.round(rect.y) % ts) + ts) % ts - ts;
      for (let py = oy; py < lastH; py += ts) {
        for (let px = ox; px < lastW; px += ts) {
          ctx.drawImage(IMG.floor, 11 * 16, 12 * 16, 16, 16, px, py, ts, ts);
        }
      }
      // Subtle vignette tint on outer meadow border so the active valley pops
      const st = snapshot.state;
      const h = st.hour != null ? st.hour : 12;
      const borderTint = (h >= 21 || h < 5.2) ? 'rgba(10, 18, 38, 0.62)'
        : (h >= 18.5 && h < 21) ? 'rgba(120, 48, 16, 0.22)'
        : (st.weather === 'rain' ? 'rgba(24, 48, 82, 0.28)' : 'rgba(15, 38, 22, 0.16)');
      ctx.fillStyle = borderTint;
      ctx.fillRect(0, 0, lastW, lastH);
    } else {
      ctx.fillStyle = '#1e3a1e';
      ctx.fillRect(0, 0, lastW, lastH);
    }
    ctx.drawImage(buf, Math.round(rect.x), Math.round(rect.y), Math.round(rect.w), Math.round(rect.h));

    // Crisp vector UI overlays (Zone Signs, Villager Names, Speech Bubbles & Floating Rewards)
    const signs = [
      { label: '🪵 Bosque', tx: 5.2, ty: 1.7 },
      { label: '🏠 Casa',   tx: 13.0, ty: 2.7 },
      { label: 'Plaza',     tx: 19.5, ty: 8.5 },
      { label: '🪨 Cantera',tx: 34.8, ty: 2.1 },
    ];
    const buildingLevel = base => 1 + built.filter(id => new RegExp(`^${base}_[0-9]+$`).test(id)).length;
    if (built.includes('farm')) signs.push({ label: `🌾 Huerto Nv.${buildingLevel('farm')}`,  tx: 11.1, ty: 13.7 });
    if (built.includes('market')) signs.push({ label: `🏪 Mercado Nv.${buildingLevel('market')}`, tx: 19.4, ty: 13.4 });
    if (built.includes('house2')) signs.push({ label: '🏠 Posada', tx: 23.5, ty: 2.7 });
    if (built.includes('windmill')) signs.push({ label: '⚙️ Molino', tx: 5.0, ty: 10.6 });
    if (built.includes('workshop')) signs.push({ label: `⚒️ Forja Nv.${buildingLevel('workshop')}`, tx: 25.0, ty: 11.1 });
    if (built.includes('tower')) signs.push({ label: '📡 Torre IoT', tx: 18.5, ty: 0.9 });

    if (built.includes('east_village')) signs.push({ label: `🏘️ Aldea del Este Nv.${buildingLevel('east_village')}`, tx: 53, ty: 5.5 });
    if (built.includes('south_village')) signs.push({ label: `🏘️ Aldea del Sur Nv.${buildingLevel('south_village')}`, tx: 21, ty: 26.5 });

    const nxt = st.next_building;
    const bProg = nxt && (st.build_progress || {})[nxt.id];
    if (nxt && bProg > 0) {
      const bPos = { farm:[11.1,14.5], well:[16.2,7.8], market:[19.3,13.8], house2:[23.5,2.8], windmill:[5.0,12.0], workshop:[25.0,11.4], tower:[18.5,1.8], east_village:[52,5.5], south_village:[20,26.5], east_bakery:[60,5], south_farm:[26,29], east_market:[51,13], south_workshop:[12,27] }[nxt.id] || {farm:[11.1,14.5], market:[19.3,13.8], workshop:[25,11.4] , east_village:[52,5.5], south_village:[20,26.5]}[nxt.base];
      if (bPos) signs.push({ label: `🏗️ ${nxt.name} ${Math.round(bProg * 100)}%`, tx: bPos[0], ty: bPos[1], gold: true });
    }

    ctx.font = '700 10.5px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    signs.forEach(s => {
      const sx = rect.x + s.tx * TILE * rect.scale;
      const sy = rect.y + s.ty * TILE * rect.scale;
      const sw = ctx.measureText(s.label).width + 12;
      ctx.fillStyle = s.gold ? 'rgba(69, 26, 3, 0.9)' : 'rgba(15, 23, 42, 0.76)';
      ctx.strokeStyle = s.gold ? 'rgba(251, 191, 36, 0.85)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx - sw / 2, sy - 8, sw, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = s.gold ? '#fde68a' : '#f1f5f9';
      ctx.fillText(s.label, sx, sy + 0.5);
    });

    projected.forEach(({ n, sm }) => {
      const sx = rect.x + sm.x * rect.scale;
      const sy = rect.y + sm.y * rect.scale;
      const headY = sy - 15.5 * rect.scale;
      const isSel = n.npc_id === selectedNpcId;

      ctx.font = '800 11px -apple-system, sans-serif';
      const nw = ctx.measureText(n.name).width + 12;
      ctx.fillStyle = isSel ? 'rgba(120, 53, 15, 0.92)' : 'rgba(2, 6, 23, 0.82)';
      ctx.strokeStyle = isSel ? '#fbbf24' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx - nw / 2, sy + 5, nw, 16, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isSel ? '#fef3c7' : '#f8fafc';
      ctx.fillText(n.name, sx, sy + 13.5);

      // Floating reward popup (+4 🪵, ⭐ Nivel 2, etc.)
      if (n.reward_ticks > 0 && n.reward_text) {
        const lift = (24 - Math.min(24, n.reward_ticks)) * 1.1;
        ctx.font = '800 12px -apple-system, sans-serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(n.reward_text, sx + 1, headY - 26 - lift + 1);
        ctx.fillStyle = '#fde047';
        ctx.fillText(n.reward_text, sx, headY - 26 - lift);
      }

      const actEmoji = n.current_action === 'eat' ? '🍙'
        : n.current_action === 'sleep' ? '💤'
        : n.current_action === 'chop' ? '🪓'
        : n.current_action === 'mine' ? '⛏️'
        : n.current_action === 'farm' ? '🌾'
        : n.current_action === 'build' ? '🏗️'
        : n.current_action === 'trade' ? '🪙'
        : (n.boost_ticks > 0 ? '⚡' : (n.slow ? '😩' : ''));

      if (n.speech_ticks > 0 && n.speech) {
        ctx.font = '700 11px -apple-system, sans-serif';
        const sw = ctx.measureText(n.speech).width + 15;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(sx - sw / 2, headY - 23, sw, 20, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.fillText(n.speech, sx, headY - 12.5);
      } else if ((n.bubble_ticks > 0 && n.bubble) || actEmoji) {
        const icon = actEmoji || n.bubble;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.beginPath();
        ctx.arc(sx, headY - 11, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '12.5px sans-serif';
        ctx.fillText(icon, sx, headY - 10);
      }
    });

    ripples = ripples.filter(r => r.a > 0.04);
    ripples.forEach(r => {
      ctx.strokeStyle = `rgba(251, 191, 36, ${r.a})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      r.r += 2.4;
      r.a *= 0.9;
    });
  }
  requestAnimationFrame(frame);

  // API helpers
  async function sendNpcCmd(npcId, command = 'greet', task = null, sx = null, sy = null) {
    if (sx != null) ripples.push({ x: sx, y: sy, r: 8, a: 0.95 });
    try {
      const res = await fetch(`/api/npcs/${encodeURIComponent(npcId)}/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, task }),
      });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  async function sendStimulus(kind) {
    try {
      const res = await fetch('/api/stimulus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'panel-clase', kind }),
      });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  // Mouse pan, wheel zoom, and click-to-select/greet villager
  canvas.addEventListener('mousedown', e => {
    cam.dragging = true;
    cam.dragMoved = false;
    cam.sx = e.clientX;
    cam.sy = e.clientY;
    cam.spx = cam.panX;
    cam.spy = cam.panY;
  });
  window.addEventListener('mousemove', e => {
    if (!cam.dragging) return;
    const dx = e.clientX - cam.sx;
    const dy = e.clientY - cam.sy;
    if (Math.hypot(dx, dy) > 5) cam.dragMoved = true;
    cam.panX = cam.spx + dx;
    cam.panY = cam.spy + dy;
  });
  window.addEventListener('mouseup', e => {
    const wasDrag = cam.dragMoved;
    cam.dragging = false;
    if (wasDrag || e.target !== canvas || !snapshot) return;
    const rect = getScreenRect();
    let best = null, bestD = 44;
    snapshot.npcs.forEach(n => {
      const sm = smoothNpcs[n.npc_id] || { x: n.x * VW, y: n.y * VH };
      const sx = rect.x + sm.x * rect.scale;
      const sy = rect.y + (sm.y - 8) * rect.scale;
      const d = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (d < bestD) { bestD = d; best = { id: n.npc_id, x: sx, y: sy }; }
    });
    if (best) {
      selectedNpcId = best.id;
      sendNpcCmd(best.id, 'greet', null, best.x, best.y);
    }
  });
  canvas.addEventListener('dblclick', () => {
    cam.zoom = 1.0; cam.panX = 0; cam.panY = 0;
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    cam.zoom = Math.max(1.0, Math.min(2.6, cam.zoom * factor));
  }, { passive: false });

  document.getElementById('btnZoomIn').onclick = () => { cam.zoom = Math.min(2.6, cam.zoom * 1.2); };
  document.getElementById('btnZoomOut').onclick = () => { cam.zoom = Math.max(1.0, cam.zoom / 1.2); };
  document.getElementById('btnZoomReset').onclick = () => { cam.zoom = 1.0; cam.panX = 0; cam.panY = 0; };

  function updateHud(data) {
    const built = data.state.unlocked_buildings || [];
    if (prevUnlocked !== null && built.length > prevUnlocked.length) {
      // Inauguration celebration FX!
      const newId = built.find(id => !prevUnlocked.includes(id));
      const bPos = { farm:[11.1,16.2], well:[16.2,9.2], market:[19.3,15.2], house2:[23.5,4.8], windmill:[5.0,14.2], workshop:[25.0,13.4], tower:[18.5,3.8] }[newId] || [19.5, 10.6];
      ringBursts.push({ x: bPos[0] * TILE, y: bPos[1] * TILE, t: 0, dur: 0.75 });
      spawnBurst(bPos[0] * TILE, bPos[1] * TILE - 10, 'gold', 24);
      SFX.fanfare();
    }
    prevUnlocked = built.slice();

    // Radio wave burst when new external stimulus arrives
    const banner = data.state.stimulus_banner;
    const toast = document.getElementById('stimToast');
    if (banner) {
      toast.style.display = 'flex';
      document.getElementById('stimToastText').textContent = banner.message;
      if (banner.ts !== lastStimTs) {
        lastStimTs = banner.ts;
        const origin = built.includes('tower') ? [18.5 * TILE, 2.2 * TILE] : [19.5 * TILE, 10.4 * TILE];
        radioWaves.push({ x: origin[0], y: origin[1], r: 6, a: 0.95 });
        radioWaves.push({ x: origin[0], y: origin[1], r: 1, a: 0.7 });
        SFX.webhook();
      }
    } else {
      toast.style.display = 'none';
    }

    snapshot = data;
    if (!selectedNpcId && data.npcs.length) selectedNpcId = data.npcs[0].npc_id;

    document.title = data.world.name;
    document.getElementById('worldName').textContent = data.world.name;
    const h = data.state.hour != null ? data.state.hour : 12;
    const skyIcon = data.state.weather === 'rain' ? '🌧️'
      : data.state.weather === 'festival' ? '🌸'
      : (h >= 21 || h < 5.5) ? '🌙' : (h >= 18.5 ? '🌇' : '☀️');
    document.getElementById('dayBadge').textContent = `Día ${data.state.day_count} · ${data.state.clock || '08:30'} ${skyIcon}`;

    const dbBadge = document.getElementById('dbBadge');
    dbBadge.textContent = data.state.db_mode;
    dbBadge.className = 'db-badge ' + data.state.db_mode;
    document.getElementById('evCountBadge').textContent = `${data.state.total_events || 0} ev`;

    const res = data.state.resources || { wood: 0, stone: 0, food: 0 };
    document.getElementById('resWood').textContent = res.wood;
    document.getElementById('resStone').textContent = res.stone;
    document.getElementById('resFood').textContent = res.food;
    const feedButton = document.querySelector('[data-cmd="feed"]');
    feedButton.disabled = res.food < 2;
    feedButton.title = feedButton.disabled ? 'Necesitas 2 de comida para una ración' : 'Dar una ración: -2 comida, -55 hambre y +12 ánimo';

    const nb = data.state.next_building;
    document.getElementById('nextBuildPill').textContent = nb
      ? `🏗️ ${nb.name} (${nb.wood}🪵 ${nb.stone}🪨)`
      : '★ Aldea y mejoras completas';

    document.getElementById('btnPause').textContent = data.state.paused ? '▶' : '⏸';
    document.getElementById('btnSpeed').textContent = data.state.speed + '×';

    document.querySelectorAll('.stim-btn').forEach(btn => {
      const k = btn.dataset.stim;
      btn.classList.toggle('active', (k === 'sun' && data.state.weather === 'sunny') || k === data.state.weather);
    });

    // Update Selected Villager RPG Inspector
    const sel = data.npcs.find(n => n.npc_id === selectedNpcId) || data.npcs[0];
    if (sel) {
      const sprKey = sel.sprite || DEFAULT_SPRITE_ORDER[sel.slot % DEFAULT_SPRITE_ORDER.length];
      const faceSrc = `/static/assets/chars/${sprKey}_face.png`;
      const faceEl = document.getElementById('inspFace');
      if (!faceEl.src.endsWith(faceSrc)) faceEl.src = faceSrc;
      document.getElementById('inspLevel').textContent = `Nv.${sel.level || 1}`;
      document.getElementById('inspName').textContent = sel.name;
      document.getElementById('inspCoins').textContent = `${sel.credits} 🪙`;
      document.getElementById('inspRole').textContent = sel.role;
      document.getElementById('inspTask').textContent = sel.task_label || sel.role;

      const progWrap = document.getElementById('inspProgWrap');
      if (sel.working && sel.action_progress > 0) {
        progWrap.style.display = 'block';
        document.getElementById('inspProgFill').style.width = `${Math.round(sel.action_progress * 100)}%`;
      } else {
        progWrap.style.display = 'none';
      }

      const sk = sel.skills || {};
      document.getElementById('inspSkills').innerHTML = [
        ['🪓', 'Tala', sk.tala || 1],
        ['⛏️', 'Cant', sk.canteria || 1],
        ['🌾', 'Agri', sk.agricultura || 1],
        ['🪙', 'Com', sk.comercio || 1],
        ['🏗️', 'Obra', sk.construccion || 1],
      ].map(([ic, lb, lv]) => `<div class="sk-chip" title="${lb} nivel ${lv}"><span>${ic}</span>Nv.${lv}</div>`).join('');
    }

    // Villager Roster
    document.getElementById('npcList').innerHTML = data.npcs.map(n => `
      <div class="npc-row ${n.npc_id === selectedNpcId ? 'selected' : ''}" data-npc="${n.npc_id}">
        <div class="npc-row-top">
          <span class="npc-name"><i class="npc-dot" style="background:${n.color}"></i>${n.name} <small style="color:#94a3b8">Nv.${n.level || 1}</small></span>
          <span style="font-size:10.5px;color:#cbd5e1">${n.task_label || n.role}</span>
        </div>
        <div class="npc-mini-bars">
          <div title="Hambre ${Math.round(n.hunger)}%"><div class="mini-bar-label"><span>Hambre</span><span>${Math.round(n.hunger)}%</span></div><div class="mini-bar"><div style="width:${Math.round(n.hunger)}%;background:#f59e0b"></div></div></div>
          <div title="Energía ${Math.round(n.energy)}%"><div class="mini-bar-label"><span>Energía</span><span>${Math.round(n.energy)}%</span></div><div class="mini-bar"><div style="width:${Math.round(n.energy)}%;background:#38bdf8"></div></div></div>
          <div title="Ánimo ${Math.round(n.mood)}%. Trabajar lo reduce; charlar, comer y descansar lo recuperan. Por debajo de 35%, busca charlar y trabaja más despacio."><div class="mini-bar-label"><span>Ánimo</span><span>${Math.round(n.mood)}%</span></div><div class="mini-bar"><div style="width:${Math.round(n.mood)}%;background:#22c55e"></div></div></div>
        </div>
      </div>`).join('');

    document.querySelectorAll('.npc-row').forEach(row => {
      row.onclick = () => {
        selectedNpcId = row.dataset.npc;
        updateHud(snapshot);
      };
    });

    // 7-Building Age of Empires Tech Strip
    const allB = [...(data.state.all_buildings || [])];
    if (nb && !allB.some(b => b.id === nb.id)) allB.push(nb);
    document.getElementById('buildCountLbl').textContent = `${built.length} construidos`;
    document.getElementById('buildStrip').innerHTML = allB.map(b => {
      const isDone = built.includes(b.id);
      const isNext = nb && nb.id === b.id;
      const cls = isDone ? 'done' : (isNext ? 'next' : '');
      return `<div class="b-pip ${cls}" title="${b.name} (${b.wood}🪵 ${b.stone}🪨) · ${b.bonus}">${BUILD_ICONS[b.id] || BUILD_ICONS[b.base] || '🏗️'}${b.base && /_[0-9]+$/.test(b.id) ? `<small>${b.level || 2}</small>` : ''}</div>`;
    }).join('');

    // Recent DB Events
    document.getElementById('eventList').innerHTML = (data.events || []).map(ev =>
      `<div class="ev-item ${ev.action}">${ev.emoji} ${ev.message || ev.action}</div>`
    ).join('');
  }

  // Inspector & Top HUD Button bindings
  document.querySelectorAll('.act-btn').forEach(btn => {
    btn.onclick = () => { if (selectedNpcId) sendNpcCmd(selectedNpcId, btn.dataset.cmd); };
  });
  document.querySelectorAll('.ord-btn').forEach(btn => {
    btn.onclick = () => { if (selectedNpcId) sendNpcCmd(selectedNpcId, 'assign', btn.dataset.task); };
  });
  document.querySelectorAll('.stim-btn').forEach(btn => {
    btn.onclick = () => sendStimulus(btn.dataset.stim);
  });

  document.getElementById('btnPause').onclick = async () => {
    if (!snapshot) return;
    const res = await fetch('/api/sim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused: !snapshot.state.paused }),
    });
    if (res.ok) updateHud(await res.json());
  };

  document.getElementById('btnSpeed').onclick = async () => {
    if (!snapshot) return;
    const steps = [1, 2, 4, 8];
    const idx = steps.indexOf(Number(snapshot.state.speed));
    const next = steps[(idx + 1) % steps.length];
    const res = await fetch('/api/sim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speed: next }),
    });
    if (res.ok) updateHud(await res.json());
  };

  document.getElementById('btnAudio').onclick = () => {
    const on = SFX.toggle();
    document.getElementById('btnAudio').textContent = on ? '🔊' : '🔇';
  };

  document.getElementById('btnReset').onclick = async () => {
    if (!confirm('¿Reiniciar la aldea a Día 1 (1 sola casa) para ver la evolución desde cero?')) return;
    const res = await fetch('/api/sim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_village: true }),
    });
    if (res.ok) {
      prevUnlocked = [];
      updateHud(await res.json());
    }
  };

  document.getElementById('btnToggleSide').onclick = () => {
    const collapsed = document.body.classList.toggle('side-collapsed');
    document.getElementById('btnToggleSide').textContent = collapsed ? '◂' : '▸';
  };

  // Live SQL Telemetry Drawer
  async function refreshSql() {
    if (!sqlOpen) return;
    if (activeSqlTab === 'webhook') {
      const origin = window.location.origin;
      const curlCmd = `curl -X POST ${origin}/api/stimulus \\\n  -H "Content-Type: application/json" \\\n  -d '{"source":"sensor-iot-01","kind":"rain","value":42.5,"message":"🌧 Sensor humedad: tormenta entrante"}'`;
      document.getElementById('sqlQueryBox').textContent = '# Lanza esto desde tu terminal local:\n' + curlCmd;
      document.getElementById('sqlTableWrap').innerHTML = `
        <div style="padding:6px 4px;font-size:12px;line-height:1.5;color:#cbd5e1">
          <p style="margin:0 0 8px">Tipos de <code class="inline-code">kind</code> con reacción visual inmediata en el mapa y persistencia en <code class="inline-code">world_state.external_signal</code> (JSONB) + <code class="inline-code">npc_events</code>:</p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
            <code class="inline-code">"rain"</code> · <code class="inline-code">"festival"</code> · <code class="inline-code">"supply"</code> · <code class="inline-code">"sun"</code> · <code class="inline-code">"iot"</code>
          </div>
          <button class="hud-btn sql-btn" id="btnCopyCurl">📋 Copiar comando curl</button>
        </div>`;
      const copyBtn = document.getElementById('btnCopyCurl');
      if (copyBtn) {
        copyBtn.onclick = () => {
          navigator.clipboard.writeText(curlCmd);
          copyBtn.textContent = '✓ ¡Copiado al portapapeles!';
        };
      }
      return;
    }

    try {
      const res = await fetch('/api/sql');
      if (!res.ok) return;
      const data = await res.json();
      document.getElementById('sqlMetaBadge').textContent =
        `${data.db_mode.toUpperCase()} · ${data.total_events} filas en npc_events`;
      document.getElementById('sqlQueryBox').textContent = data.queries[activeSqlTab] || '';
      const rows = (data.results && data.results[activeSqlTab]) || [];
      if (!rows.length) {
        document.getElementById('sqlTableWrap').innerHTML = '<div style="color:#94a3b8;font-size:11.5px;padding:8px">Sin filas todavía…</div>';
        return;
      }
      const cols = Object.keys(rows[0]);
      const ths = cols.map(c => `<th>${c}</th>`).join('');
      const trs = rows.map(r => `<tr>${cols.map(c => `<td title="${String(r[c] ?? '').replace(/"/g, '&quot;')}">${r[c] ?? 'NULL'}</td>`).join('')}</tr>`).join('');
      document.getElementById('sqlTableWrap').innerHTML = `<table class="sql-tbl"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
    } catch {}
  }

  function toggleSql(force) {
    sqlOpen = force != null ? force : !sqlOpen;
    document.getElementById('sqlDrawer').style.display = sqlOpen ? 'flex' : 'none';
    document.getElementById('btnSql').classList.toggle('active', sqlOpen);
    if (sqlTimer) { clearInterval(sqlTimer); sqlTimer = null; }
    if (sqlOpen) {
      refreshSql();
      sqlTimer = setInterval(refreshSql, 2000);
    }
  }

  document.getElementById('btnSql').onclick = () => toggleSql();
  document.getElementById('btnCloseSql').onclick = () => toggleSql(false);
  document.querySelectorAll('.sql-tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('.sql-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeSqlTab = tab.dataset.q;
      refreshSql();
    };
  });

  function connect() {
    const dot = document.getElementById('connDot');
    const es = new EventSource('/events');
    es.onopen = () => dot.classList.remove('off');
    es.onmessage = ev => {
      try { updateHud(JSON.parse(ev.data)); } catch {}
    };
    es.onerror = () => { dot.classList.add('off'); };
  }
  connect();
})();
