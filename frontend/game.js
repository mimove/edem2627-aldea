(() => {
  const canvas = document.getElementById('worldCanvas');
  const ctx = canvas.getContext('2d');
  const miniCanvas = document.getElementById('minimapCanvas');
  const mctx = miniCanvas ? miniCanvas.getContext('2d') : null;

  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);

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

  const terrainBuf = document.createElement('canvas');
  terrainBuf.width = VW;
  terrainBuf.height = VH;
  const tctx = terrainBuf.getContext('2d');
  tctx.imageSmoothingEnabled = false;
  let terrainKey = '';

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
    flagRed: loadImg('/static/assets/anim/flag_red.png'),
    flagYellow: loadImg('/static/assets/anim/flag_yellow.png'),

    // Tools & items
    axeHand: loadImg('/static/assets/items/axe_hand.png'),
    pickaxeHand: loadImg('/static/assets/items/pickaxe_hand.png'),
    hammerHand: loadImg('/static/assets/items/hammer_hand.png'),
    forkHand: loadImg('/static/assets/items/fork_hand.png'),
    foodOnigiri: loadImg('/static/assets/items/food_onigiri.png'),
    foodNoodle: loadImg('/static/assets/items/food_noodle.png'),
    foodMeat: loadImg('/static/assets/items/food_meat.png'),
    foodHoney: loadImg('/static/assets/items/food_honey.png'),
    foodFish: loadImg('/static/assets/items/food_fish.png'),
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
    thunder: loadImg('/static/assets/fx/thunder.png'),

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

    // Official CC0 Ninja Adventure Ships, Harbor & Giant Animated Bosses (Pixel-Boy & AAA)
    shipHull: loadImg('/static/assets/vehicles/boat.png'),
    shipSail: loadImg('/static/assets/vehicles/sail.png'),
    harborCrane: loadImg('/static/assets/vehicles/crane.png'),
    fishNet: loadImg('/static/assets/vehicles/fishnet_full.png'),

    dragonBlueHead: loadImg('/static/assets/bosses/dragon_blue_head.png'),
    dragonBlueWing: loadImg('/static/assets/bosses/dragon_blue_wing.png'),
    dragonBlueBody1: loadImg('/static/assets/bosses/dragon_blue_body1.png'),
    dragonBlueBody2: loadImg('/static/assets/bosses/dragon_blue_body2.png'),
    dragonBlueEnd: loadImg('/static/assets/bosses/dragon_blue_body_end.png'),

    dragonGreenHead: loadImg('/static/assets/bosses/dragon_green_head.png'),
    dragonGreenWing: loadImg('/static/assets/bosses/dragon_green_wing.png'),
    dragonGreenBody1: loadImg('/static/assets/bosses/dragon_green_body1.png'),
    dragonGreenBody2: loadImg('/static/assets/bosses/dragon_green_body2.png'),
    dragonGreenEnd: loadImg('/static/assets/bosses/dragon_green_body_end.png'),

    samuraiIdle: loadImg('/static/assets/bosses/samurai_red_idle.png'),
    samuraiAttack: loadImg('/static/assets/bosses/samurai_red_attack.png'),
    tenguIdle: loadImg('/static/assets/bosses/tengu_red_idle.png'),
    tenguAttack: loadImg('/static/assets/bosses/tengu_red_attack.png'),
  };

  const DEFAULT_SPRITE_ORDER = ['woman', 'hunter', 'villager3', 'noble', 'villager1', 'princess', 'monk', 'villager4'];
  const FOODS = ['foodOnigiri', 'foodNoodle', 'foodMeat', 'foodHoney', 'foodFish'];
  const BUILD_ICONS = {
    farm: '🌾', well: '⛲', market: '🏛️', house2: '🏠', windmill: '⚙️',
    workshop: '⚒️', tower: '📡', dock: '⚓', torii: '⛩️', wonder: '✨',
    academy: '📚', observatory: '🔭', airship_dock: '🎈', citadel: '🏯', astral_spire: '☄️',
    farm_2: '🌾', market_2: '🏛️', workshop_2: '⚒️',
    east_village: '🏰', south_village: '🏰',
    east_bakery: '🥐', south_farm: '🌻', east_market: '⚖️', south_workshop: '🔨',
  };

  // Bespoke 24K Gold & Pixel-Crisp Inline SVG Resource Icons (consistent across macOS, Linux & Windows!)
  const ICON_SVG = {
    gold: '<svg class="inl-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="6" cy="9.5" r="4.6" fill="#d97706" stroke="#78350f" stroke-width="1"/><circle cx="6" cy="9" r="3.7" fill="#facc15"/><circle cx="10.2" cy="6.6" r="4.8" fill="#b45309" stroke="#78350f" stroke-width="1"/><circle cx="10.2" cy="6.1" r="4" fill="#fde047"/><polygon points="10.2,3.4 11,5.2 12.9,5.4 11.4,6.6 11.8,8.4 10.2,7.4 8.6,8.4 9,6.6 7.5,5.4 9.4,5.2" fill="#fffbeb"/></svg>',
    wood: '<svg class="inl-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="8" width="11" height="5" rx="2" fill="#92400e" stroke="#451a03" stroke-width="1"/><rect x="3" y="4" width="11" height="5" rx="2" fill="#b45309" stroke="#451a03" stroke-width="1"/><circle cx="13.2" cy="6.5" r="2.1" fill="#fde68a" stroke="#78350f" stroke-width="0.9"/><circle cx="11.2" cy="10.5" r="2.1" fill="#fcd34d" stroke="#78350f" stroke-width="0.9"/></svg>',
    stone: '<svg class="inl-ico" viewBox="0 0 16 16" aria-hidden="true"><polygon points="3,12 2,7 6,3 12,4 14,9 12,13" fill="#94a3b8" stroke="#1e293b" stroke-width="1.1"/><polygon points="6,3 12,4 10,8 4,7" fill="#e2e8f0"/><polygon points="10,8 12,4 14,9 12,13 9,12" fill="#64748b"/></svg>',
    food: '<svg class="inl-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 14 C6 10, 9 6, 13 2" stroke="#84cc16" stroke-width="1.4" fill="none"/><ellipse cx="10.5" cy="4.5" rx="2.3" ry="1.3" transform="rotate(-35 10.5 4.5)" fill="#fde047" stroke="#a16207" stroke-width="0.7"/><ellipse cx="8.2" cy="7.2" rx="2.3" ry="1.3" transform="rotate(-35 8.2 7.2)" fill="#facc15" stroke="#a16207" stroke-width="0.7"/><ellipse cx="6.2" cy="9.8" rx="2.2" ry="1.2" transform="rotate(-35 6.2 9.8)" fill="#fbbf24" stroke="#a16207" stroke-width="0.7"/></svg>',
    science: '<svg class="inl-ico" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.5 13.5,6.2 11.2,14 4.8,14 2.5,6.2" fill="#a855f7" stroke="#3b0764" stroke-width="1"/><polygon points="8,2.4 12.4,6.3 8,9.2 3.6,6.3" fill="#e879f9"/><polygon points="8,2.8 10.2,6.2 8,8.2" fill="#67e8f9"/></svg>',
  };

  function richIcons(escapedStr) {
    return String(escapedStr)
      .replaceAll('🪙', ICON_SVG.gold)
      .replaceAll('🪵', ICON_SVG.wood)
      .replaceAll('🪨', ICON_SVG.stone)
      .replaceAll('🌾', ICON_SVG.food)
      .replaceAll('🔮', ICON_SVG.science);
  }

  function fmtNum(val) {
    const n = Math.round(Number(val) || 0);
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}M`;
    if (abs >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}k`;
    return String(n);
  }

  function drawPixelGoldCoin(targetCtx, cx, cy, r = 3.8, spinPhase = 0) {
    const rx = Math.max(1.2, Math.abs(Math.cos(spinPhase)) * r);
    targetCtx.save();
    targetCtx.fillStyle = '#78350f';
    targetCtx.beginPath();
    targetCtx.ellipse(cx, cy + 0.5, rx + 0.8, r + 0.8, 0, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.fillStyle = '#f59e0b';
    targetCtx.beginPath();
    targetCtx.ellipse(cx, cy, rx + 0.2, r + 0.2, 0, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.fillStyle = '#fde047';
    targetCtx.beginPath();
    targetCtx.ellipse(cx, cy - 0.2, Math.max(0.8, rx * 0.78), r * 0.78, 0, 0, Math.PI * 2);
    targetCtx.fill();
    if (rx > 1.8) {
      targetCtx.fillStyle = '#fffbeb';
      targetCtx.fillRect(Math.round(cx - rx * 0.35), Math.round(cy - r * 0.45), 1.5, 1.5);
    }
    targetCtx.restore();
  }

  function getArchAge(eraTier) {
    if (eraTier >= 6) return 4; // Edad Arcana y Astral
    if (eraTier >= 4) return 3; // Edad Imperial Dorada
    if (eraTier >= 3) return 2; // Edad de la Piedra
    return 1;                   // Edad de la Madera
  }

  // Synthesized cozy 16-bit Web Audio SFX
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
      splash: () => { tone(420, 0.06, 'sine', 0.04, 0); tone(640, 0.08, 'sine', 0.04, 0.05); },
      coin: () => { tone(987.77, 0.07, 'sine', 0.05, 0); tone(1318.5, 0.14, 'sine', 0.05, 0.06); },
      fanfare: () => {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.18, 'triangle', 0.065, i * 0.08));
      },
      treasure: () => {
        [587.33, 739.99, 880, 1174.66].forEach((f, i) => tone(f, 0.16, 'triangle', 0.065, i * 0.065));
      },
      firework: () => {
        tone(180 + Math.random() * 80, 0.16, 'sawtooth', 0.025, 0);
        [1046.5, 1318.5, 1567.98].forEach((f, i) => tone(f + Math.random() * 40, 0.14, 'sine', 0.03, 0.03 + i * 0.035));
      },
      thunder: () => {
        tone(68, 0.45, 'sawtooth', 0.045, 0);
        tone(52, 0.55, 'triangle', 0.05, 0.08);
      },
      portal: () => {
        [392, 587.33, 783.99, 1174.66, 1567.98].forEach((f, i) => tone(f, 0.16, 'sine', 0.055, i * 0.055));
      },
      aurora: () => {
        [523.25, 659.25, 987.77, 1318.5, 1567.98].forEach((f, i) => tone(f, 0.22, 'sine', 0.05, i * 0.07));
      },
      webhook: () => {
        [740, 987.77, 1480].forEach((f, i) => tone(f, 0.12, 'sine', 0.055, i * 0.06));
      },
      note: (freq, dur = 0.34, type = 'triangle', vol = 0.02) => tone(freq, dur, type, vol, 0),
    };
  })();

  // Gentle procedural pentatonic village soundtrack when audio is enabled
  let musicIdx = 0;
  setInterval(() => {
    if (!SFX.isOn() || !snapshot || snapshot.state?.paused) return;
    const w = snapshot.state.weather || 'sunny';
    const hr = snapshot.state.hour ?? 12;
    const isNight = hr >= 21 || hr < 5.5;
    const scale = w === 'festival'
      ? [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 880, 783.99]
      : (w === 'aurora'
        ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.5]
        : (w === 'rain'
          ? [293.66, 349.23, 392.0, 440.0, 523.25, 440.0]
          : (isNight ? [261.63, 329.63, 392.0, 523.25, 392.0, 329.63] : [392.0, 440.0, 523.25, 587.33, 659.25, 523.25])));
    if (w !== 'festival' && w !== 'aurora' && musicIdx % 3 === 2) { musicIdx++; return; }
    const f = scale[(musicIdx + Math.floor(Math.random() * 2)) % scale.length];
    SFX.note(f, w === 'festival' ? 0.24 : 0.44, (w === 'rain' || w === 'aurora') ? 'sine' : 'triangle', w === 'festival' ? 0.025 : 0.018);
    musicIdx++;
  }, 460);

  const cam = { zoom: 1.0, panX: 0, panY: 0, shake: 0, cinema: false, cinemaClock: 0, followNpc: false, dragging: false, dragMoved: false, sx: 0, sy: 0, spx: 0, spy: 0 };

  let snapshot = null;
  let selectedNpcId = null;
  let prevUnlocked = null;
  let prevEraTier = null;
  let prevGoldenActive = false;
  let ageUpTimer = null;
  let prevQuestsDone = null;
  let prevBossesDone = null;
  let lastBossPos = null;
  let heroBolts = [];
  let miracleAnim = 0;
  let lastStimTs = null;
  let seenTransits = new Set();
  let portalAnimations = [];
  let smoothNpcs = {};
  let petFollowers = {};
  let particles = [];
  let fireworks = [];
  let skyLanterns = [];
  let meteors = [];
  const cosmosStars = Array.from({ length: 82 }, (_, i) => ({
    x: ((i * 173 + 37) % (VW - 20)) + 10,
    y: ((i * 97 + 19) % Math.round(VH * 0.62)) + 8,
    ph: (i * 1.37) % (Math.PI * 2),
    big: i % 5 === 0,
  }));
  const airships = [
    { x: 160, y: 112, dir: 1, spd: 12, puffTimer: 0, palette: ['#dc2626', '#fbbf24', '#991b1b'] },
    { x: VW - 220, y: 268, dir: -1, spd: 11, puffTimer: 0.45, palette: ['#0284c7', '#e0f2fe', '#075985'] },
  ];
  const birdFlocks = Array.from({ length: 1 }, (_, i) => ({
    x: (i * 410 + 90) % VW,
    y: 64,
    vx: 19,
    vy: 2.2,
    ph: 0.4,
  }));
  const caravan = { u: 0.15, dir: 1, pause: 0, lastCoinStep: -1 };
  const tradeShip = { u: 0.2, dir: 1, pause: 0, lastUnload: -1, px: 0, py: 0, active: false };
  let lightningFlash = 0;
  let lightningBolt = null;
  let nextThunderAt = 4;
  let showAllLabels = false;
  let hoverWorld = null;
  let smokePuffs = [];
  let ringBursts = [];
  let radioWaves = [];
  let ripples = [];
  let treeShake = [0, 0, 0, 0];
  let rockShake = [0, 0, 0, 0];
  let sqlOpen = false;
  let minimapOpen = true;
  let activeSqlTab = 'recent';
  let sqlTimer = null;

  let lastW = 0, lastH = 0;
  let lastMs = performance.now();

  const petals = Array.from({ length: 44 }, () => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    vx: 8 + Math.random() * 14,
    vy: 8 + Math.random() * 12,
    frame: Math.floor(Math.random() * 6),
    a: 0.6 + Math.random() * 0.35,
  }));
  const raindrops = Array.from({ length: 185 }, (_, i) => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    speed: (i % 3 === 0 ? 330 : 240) + Math.random() * 95,
    fg: i % 3 !== 0,
  }));
  const rainSplashes = Array.from({ length: 42 }, () => ({
    x: 20 + Math.random() * (VW - 40),
    y: 20 + Math.random() * (VH - 40),
    t: Math.random() * 3,
  }));
  const fireflies = Array.from({ length: 28 }, () => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    ph: Math.random() * Math.PI * 2,
    sp: 4 + Math.random() * 7,
  }));

  // Ambient village animals (dynamically anchored around layout districts on first frame)
  const animals = [
    { key: 'dog', anchor: 'hub', ox: 0, oy: 0.6, r: 4.5, x: 19, y: 11, tx: 21, ty: 11, spd: 1.35, timer: 1.5, facing: 1, ph: 0, req: null, inited: false },
    { key: 'cat', anchor: 'house1', ox: 1.2, oy: 0.2, r: 2.8, x: 13.8, y: 6.4, tx: 14.5, ty: 6.8, spd: 0.75, timer: 3.0, facing: 1, ph: 1, req: null, inited: false },
    { key: 'pig', anchor: 'west', ox: 0, oy: 0.3, r: 3.2, x: 12, y: 11, tx: 14, ty: 11, spd: 0.8, timer: 2.2, facing: 1, ph: 2, req: null, inited: false },
    { key: 'frog', anchor: 'dock', ox: 0, oy: -0.6, r: 1.8, x: 26.8, y: 17, tx: 26.5, ty: 18, spd: 0.65, timer: 3.5, facing: 1, ph: 0, req: null, inited: false },
    { key: 'chickenW', anchor: 'farm', ox: -1.5, oy: 1.2, r: 2.2, x: 9, y: 16, tx: 10, ty: 17, spd: 0.9, timer: 1.8, facing: 1, ph: 0, req: 'farm', inited: false },
    { key: 'chickenB', anchor: 'farm', ox: 0.8, oy: 1.8, r: 2.2, x: 11, y: 17, tx: 10, ty: 16, spd: 0.85, timer: 2.4, facing: -1, ph: 1.4, req: 'farm', inited: false },
    { key: 'dog', anchor: 'east_village', ox: 0, oy: 1.2, r: 3.6, x: 52, y: 12, tx: 54, ty: 12, spd: 0.95, timer: 2, facing: 1, ph: 1, req: 'east_village', inited: false },
    { key: 'chickenW', anchor: 'south_village', ox: 0.5, oy: 1.2, r: 3.2, x: 21, y: 33, tx: 22, ty: 34, spd: 0.78, timer: 2, facing: 1, ph: 0, req: 'south_village', inited: false },
    { key: 'cow', anchor: 'windmill', ox: -1.2, oy: 2.0, r: 2.5, x: 5, y: 17, tx: 6.4, ty: 18, spd: 0.5, timer: 4.0, facing: 1, ph: 0.5, req: 'windmill', inited: false },
  ];

  function getLayout() {
    return snapshot?.world?.layout || null;
  }

  function resize() {
    lastW = window.innerWidth;
    lastH = window.innerHeight;
    canvas.width = lastW;
    canvas.height = lastH;
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  function getStageMetrics() {
    const cinema = document.body.classList.contains('cinema-mode');
    const sideCollapsed = cinema || document.body.classList.contains('side-collapsed') || lastW <= 960;
    const sidePad = cinema ? 10 : (sideCollapsed ? 12 : 312);
    const topPad = cinema ? 10 : 66;
    const botPad = 10;
    const leftPad = cinema ? 10 : 12;
    const availW = Math.max(320, lastW - sidePad - leftPad);
    const availH = Math.max(240, lastH - topPad - botPad);
    const baseScale = Math.min(availW / VW, availH / VH);
    return { leftPad, topPad, availW, availH, baseScale };
  }

  function getScreenRect() {
    const { leftPad, topPad, availW, availH, baseScale } = getStageMetrics();
    const scale = baseScale * cam.zoom;
    const dw = VW * scale;
    const dh = VH * scale;
    const maxPanX = cam.cinema ? Math.max(0, (dw - availW) * 0.5) : Math.max(0, (dw - availW) * 0.62 + 130);
    const maxPanY = cam.cinema ? Math.max(0, (dh - availH) * 0.5) : Math.max(0, (dh - availH) * 0.62 + 95);
    cam.panX = Math.max(-maxPanX, Math.min(maxPanX, cam.panX));
    cam.panY = Math.max(-maxPanY, Math.min(maxPanY, cam.panY));
    return {
      x: leftPad + (availW - dw) * 0.5 + cam.panX,
      y: topPad + (availH - dh) * 0.5 + cam.panY,
      w: dw,
      h: dh,
      scale,
      availW,
      availH,
      leftPad,
      topPad,
    };
  }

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

  function buildTerrain(built, layout, archAge = 1) {
    if (!IMG.floor.complete || !IMG.floor.naturalWidth || !IMG.water.complete || !IMG.water.naturalWidth || !layout) return;

    // 0 = grass, 1 = dirt road, 2 = golden plaza, 3 = water, 4 = bridge
    const grid = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(0));
    const paint = (x0, y0, x1, y1, val, skipWater = false) => {
      const lx = Math.max(0, Math.min(x0, x1));
      const hx = Math.min(MAP_W - 1, Math.max(x0, x1));
      const ly = Math.max(0, Math.min(y0, y1));
      const hy = Math.min(MAP_H - 1, Math.max(y0, y1));
      for (let y = ly; y <= hy; y++) {
        for (let x = lx; x <= hx; x++) {
          if (skipWater && grid[y][x] === 3) continue;
          grid[y][x] = val;
        }
      }
    };

    // 1. Paint procedural or classic rivers, lagoons & lakes
    (layout.water_rects || []).forEach(r => paint(r[0], r[1], r[2], r[3], 3));

    // 2. Paint base roads & dynamically unlocked spur roads (avoiding overwriting river except at bridge)
    (layout.base_roads || []).forEach(r => paint(r[0], r[1], r[2], r[3], 1, true));
    const uRoads = layout.unlock_roads || {};
    Object.keys(uRoads).forEach(bid => {
      if (built.includes(bid)) {
        uRoads[bid].forEach(r => paint(r[0], r[1], r[2], r[3], 1, true));
      }
    });

    // Satellite golden plazas when East / South villages reach high levels or Imperial Age!
    const eastLv = 1 + built.filter(id => /^east_village_[0-9]+$/.test(id)).length;
    const southLv = 1 + built.filter(id => /^south_village_[0-9]+$/.test(id)).length;
    const evNode = layout.tile_nodes?.east_village;
    const svNode = layout.tile_nodes?.south_village;
    if (built.includes('east_village') && (eastLv >= 3 || archAge >= 3) && evNode) {
      paint(Math.round(evNode[0]) - 2, Math.round(evNode[1]) - 1, Math.round(evNode[0]) + 2, Math.round(evNode[1]) + 1, 2, true);
    }
    if (built.includes('south_village') && (southLv >= 3 || archAge >= 3) && svNode) {
      paint(Math.round(svNode[0]) - 2, Math.round(svNode[1]) - 1, Math.round(svNode[0]) + 2, Math.round(svNode[1]) + 1, 2, true);
    }

    // 3. Central golden cobblestone plaza & bridge(s)
    const pr = layout.sites?.plaza_rect || [17, 9, 21, 12];
    paint(pr[0], pr[1], pr[2], pr[3], 2, true);
    const br = layout.sites?.bridge || [28, 9];
    const allBridges = [[br[0], br[1], layout.sites?.bridge_dir || 'h'], ...(layout.sites?.extra_bridges || [])];
    allBridges.forEach(([bx, by]) => paint(bx, by, bx + 2, by + 2, 4, false));

    // Pass 1: Lush multi-tone grass tiles seeded deterministically
    const seed = String(snapshot?.world?.seed || '');
    let seedValue = 0;
    for (const char of seed) seedValue = (Math.imul(seedValue, 31) + char.codePointAt(0)) >>> 0;
    const grassVariants = [[11, 12], [11, 12], [12, 12], [13, 12], [14, 12], [15, 12]];
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const h = (x * 37 + y * 73 + ((x * y) % 11) + seedValue) % 13;
        const [gc, gr] = h < grassVariants.length ? grassVariants[h] : [11, 12];
        tctx.drawImage(IMG.floor, gc * 16, gr * 16, 16, 16, x * 16, y * 16, 16, 16);

        if (grid[y][x] === 0 && IMG.floorDetail.complete && IMG.floorDetail.naturalWidth) {
          const dh = (x * 19 + y * 43 + seedValue) % 29;
          if (dh === 0) tctx.drawImage(IMG.floorDetail, 0, 32, 16, 16, x * 16, y * 16, 16, 16);
          else if (dh === 5) tctx.drawImage(IMG.floorDetail, 48, 32, 16, 16, x * 16, y * 16, 16, 16);
          else if (dh === 11) tctx.drawImage(IMG.floorDetail, 80, 32, 16, 16, x * 16, y * 16, 16, 16);
          else if (dh === 17) tctx.drawImage(IMG.floorDetail, 32, 0, 16, 16, x * 16, y * 16, 16, 16);
          else if (dh === 23 && IMG.nature.complete && IMG.nature.naturalWidth) {
            const flCols = [0, 48, 96];
            const fc = flCols[(x + y + seedValue) % flCols.length];
            tctx.drawImage(IMG.nature, fc, 160, 16, 16, x * 16, y * 16, 13, 13);
          }
        }
      }
    }

    const groundTint = snapshot?.world?.palette?.ground_tint;
    if (groundTint) {
      tctx.fillStyle = groundTint;
      tctx.fillRect(0, 0, VW, VH);
    }

    // Pass 2: Autotiled Roads + Age of Empires Architectural Paving Evolution!
    const isRoadLike = (x, y) => {
      if (x < 0 || x >= MAP_W || y < 0 || y >= MAP_H) return false;
      return grid[y][x] === 1 || grid[y][x] === 2 || grid[y][x] === 4;
    };
    const dirtInner = { se: [19, 7], sw: [20, 7], ne: [19, 9], nw: [20, 9] };
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (grid[y][x] === 1 || grid[y][x] === 2) {
          let [tc, tr] = pickAutotile(grid, x, y, isRoadLike, 11, 7, dirtInner);
          if (tc === 12 && tr === 8 && (x + y * 3 + seedValue) % 7 === 0) {
            tc = 12; tr = 11;
          }
          tctx.drawImage(IMG.floor, tc * 16, tr * 16, 16, 16, x * 16, y * 16, 16, 16);

          // Age 2+ (Era 3+): Dressed Cobblestones & Imperial Flagstone Avenues inlaid inside road margins!
          if (grid[y][x] === 1 && archAge >= 2) {
            const n = isRoadLike(x, y - 1), s = isRoadLike(x, y + 1);
            const w = isRoadLike(x - 1, y), e = isRoadLike(x + 1, y);
            const px0 = x * 16 + (w ? 0 : 4);
            const py0 = y * 16 + (n ? 0 : 4);
            const px1 = x * 16 + (e ? 16 : 12);
            const py1 = y * 16 + (s ? 16 : 12);
            if (px1 > px0 && py1 > py0) {
              if (archAge === 2) {
                // Feudal Cobblestone Pavers
                for (let sy = py0 + 1; sy < py1 - 1; sy += 5) {
                  const rowShift = ((sy + y) % 2) * 2;
                  for (let sx = px0 + 1 + rowShift; sx < px1 - 2; sx += 5) {
                    tctx.fillStyle = ((sx + sy) % 3 === 0) ? 'rgba(203, 213, 225, 0.58)' : 'rgba(148, 163, 184, 0.54)';
                    tctx.fillRect(sx, sy, 3, 3);
                    tctx.fillStyle = 'rgba(51, 65, 85, 0.35)';
                    tctx.fillRect(sx, sy + 3, 3, 1);
                  }
                }
              } else {
                // Age 3 & 4: Imperial Sandstone & Slate Flagstones + Golden Curbstones!
                tctx.fillStyle = archAge >= 4 ? 'rgba(226, 232, 240, 0.68)' : 'rgba(214, 211, 209, 0.66)';
                tctx.fillRect(px0, py0, px1 - px0, py1 - py0);
                // Alternating ashlar flagstone mortar grid
                tctx.fillStyle = 'rgba(71, 85, 105, 0.32)';
                for (let sy = py0 + 4; sy < py1; sy += 4) tctx.fillRect(px0, sy, px1 - px0, 1);
                for (let sx = px0 + 4; sx < px1; sx += 6) tctx.fillRect(sx, py0, 1, py1 - py0);
                // Golden Imperial Curbstones along outer road edges!
                tctx.fillStyle = archAge >= 4 ? 'rgba(250, 204, 21, 0.85)' : 'rgba(217, 119, 6, 0.78)';
                if (!n) tctx.fillRect(px0, py0, px1 - px0, 1.5);
                if (!s) tctx.fillRect(px0, py1 - 1.5, px1 - px0, 1.5);
                if (!w) tctx.fillRect(px0, py0, 1.5, py1 - py0);
                if (!e) tctx.fillRect(px1 - 1.5, py0, 1.5, py1 - py0);
                // Age 4 (Era 6+): Luminous Arcane Cyan Leyline Inlay along avenue center!
                if (archAge >= 4 && (x + y) % 2 === 0) {
                  tctx.fillStyle = 'rgba(56, 189, 248, 0.62)';
                  tctx.fillRect(x * 16 + 7, y * 16 + 7, 2, 2);
                }
              }
            }
          }
        }
      }
    }

    // Pass 3: Golden Plaza autotiles + Imperial Mosaic Trim in Age 3+
    const isPlaza = (x, y) => x >= 0 && x < MAP_W && y >= 0 && y < MAP_H && grid[y][x] === 2;
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (grid[y][x] === 2) {
          const [pc, prc] = pickAutotile(grid, x, y, isPlaza, archAge >= 3 ? 11 : 0, 0, null);
          tctx.save();
          tctx.globalAlpha = archAge >= 3 ? 0.95 : 0.88;
          tctx.drawImage(IMG.floor, pc * 16, prc * 16, 16, 16, x * 16, y * 16, 16, 16);
          if (archAge >= 3) {
            // Subtle marble checkerboard & golden mosaic inlay inside Imperial Plazas
            if ((x + y) % 2 === 0) {
              tctx.fillStyle = 'rgba(255, 251, 235, 0.20)';
              tctx.fillRect(x * 16 + 2, y * 16 + 2, 12, 12);
            }
            tctx.strokeStyle = archAge >= 4 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(217, 119, 6, 0.35)';
            tctx.lineWidth = 1;
            tctx.strokeRect(x * 16 + 0.5, y * 16 + 0.5, 15, 15);
          }
          tctx.restore();
        }
      }
    }

    // Pass 4: Autotiled Crystal River, Lagoon & Lakes with closed shorelines
    const wf = layout.sites?.waterfall || [28, 0];
    const isWater = (x, y) => {
      if (y < 0) return wf[1] === 0 && x >= wf[0] && x <= wf[0] + 2;
      if (y >= MAP_H || x < 0 || x >= MAP_W) return false;
      return grid[y][x] === 3 || grid[y][x] === 4;
    };
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (grid[y][x] === 3 || grid[y][x] === 4) {
          const [wc, wr] = pickAutotile(grid, x, y, isWater, 0, 6, null);
          tctx.drawImage(IMG.water, wc * 16, wr * 16, 16, 16, x * 16, y * 16, 16, 16);
          if (wc === 1 && wr === 7) {
            if (!isWater(x - 1, y - 1)) tctx.drawImage(IMG.water, 0, 96, 6, 6, x * 16, y * 16, 6, 6);
            if (!isWater(x + 1, y - 1)) tctx.drawImage(IMG.water, 42, 96, 6, 6, x * 16 + 10, y * 16, 6, 6);
            if (!isWater(x - 1, y + 1)) tctx.drawImage(IMG.water, 0, 138, 6, 6, x * 16, y * 16 + 10, 6, 6);
            if (!isWater(x + 1, y + 1)) tctx.drawImage(IMG.water, 42, 138, 6, 6, x * 16 + 10, y * 16 + 10, 6, 6);
          }
          if (wc === 1 && wr === 7 && y > 4 && (x * 13 + y * 29 + seedValue) % 19 === 0) {
            tctx.drawImage(IMG.water, 11 * 16, 3 * 16, 16, 16, x * 16, y * 16, 16, 16);
          } else if (wc === 1 && wr === 7 && y > 4 && (x * 23 + y * 17 + seedValue) % 27 === 0) {
            tctx.drawImage(IMG.water, 11 * 16, 1 * 16, 16, 16, x * 16, y * 16, 16, 16);
          }
        }
      }
    }

    // Bridges Evolve by Age: Wooden Plank Bridge (Age 1) -> Carved Stone Arch Bridge (Age 2+) + Imperial Gold Capstones (Age 3+)!
    if (IMG.house.complete && IMG.house.naturalWidth) {
      const bridgeSy = archAge >= 2 ? 19 * 16 : 15 * 16; // (160, 240) wood vs (160, 304) stone!
      allBridges.forEach(([bx, by, bdir]) => {
        tctx.save();
        if (bdir === 'v') {
          tctx.translate((bx + 1.5) * 16, (by + 1.5) * 16);
          tctx.rotate(Math.PI / 2);
          tctx.drawImage(IMG.house, 10 * 16, bridgeSy, 48, 48, -24, -24, 48, 48);
          if (archAge >= 3) {
            tctx.fillStyle = '#facc15';
            [[-22, -22], [18, -22], [-22, 18], [18, 18]].forEach(([cx, cy]) => tctx.fillRect(cx, cy, 4, 4));
          }
        } else {
          const px = bx * 16, py = by * 16;
          tctx.drawImage(IMG.house, 10 * 16, bridgeSy, 48, 48, px, py, 48, 48);
          if (archAge >= 3) {
            tctx.fillStyle = '#facc15';
            [[px + 2, py + 2], [px + 42, py + 2], [px + 2, py + 42], [px + 42, py + 42]].forEach(([cx, cy]) => tctx.fillRect(cx, cy, 4, 4));
          }
        }
        tctx.restore();
      });
    }

    // Fishing Dock Evolves in Age 3+: Stone Harbor Trim & Golden Mooring Bollards!
    if (built.includes('dock') && layout.sites?.dock && IMG.water.complete) {
      const dk = layout.sites.dock;
      const dx = Math.round(dk[0] * 16), dy = Math.round(dk[1] * 16);
      tctx.drawImage(IMG.water, 0, 12 * 16, 32, 32, dx, dy, 32, 32);
      if (archAge >= 2) {
        tctx.fillStyle = archAge >= 3 ? '#facc15' : '#cbd5e1';
        tctx.fillRect(dx + 2, dy + 2, 4, 4);
        tctx.fillRect(dx + 26, dy + 2, 4, 4);
        tctx.fillRect(dx + 2, dy + 26, 4, 4);
        tctx.fillRect(dx + 26, dy + 26, 4, 4);
      }
    }

    terrainKey = built.slice().sort().join(',') + '|' + seed + '|' + (layout.mode || '') + '|age' + archAge + '|ready';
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
        g: kind === 'heart' || kind === 'coin' || kind === 'zzz' || kind === 'portal' || kind === 'fish' ? -14 : 135,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.85,
        kind,
        text: kind === 'zzz' ? (i % 2 === 0 ? 'Z' : 'z') : '',
        color: kind === 'wood' ? (i % 2 ? '#d97706' : '#fde68a')
          : kind === 'spark' ? (i % 2 ? '#fef08a' : '#fb923c')
          : kind === 'crop' ? (i % 2 ? '#4ade80' : '#facc15')
          : kind === 'portal' ? (i % 2 ? '#22d3ee' : '#e0f2fe')
          : kind === 'gold' ? (i % 3 === 0 ? '#38bdf8' : '#fbbf24')
          : '#fb7185',
      });
    }
  }

  function spawnSmoke(px, py, scale = 0.75) {
    smokePuffs.push({ x: px, y: py, vy: -10 - Math.random() * 6, vx: 4 + Math.random() * 4, t: 0, dur: 0.9, scale });
  }

  function getLanternPositions(layout, built) {
    if (!layout) return [];
    const n = layout.tile_nodes;
    const list = [
      [n.west[0] - 0.4, n.west[1] - 1.2],
      [n.hub[0] - 2.6, n.hub[1] - 1.6],
      [n.hub[0] + 2.4, n.hub[1] - 1.6],
      [n.east[0] + 0.6, n.east[1] - 1.2],
      [n.bridge[0] - 2.0, n.bridge[1] - 1.2],
      [n.bridge[0] + 1.8, n.bridge[1] - 1.2],
      [n.house1[0] + 1.0, n.house1[1] - 0.2],
      [n.market[0] + 0.6, n.market[1] - 1.8],
    ];
    if (built.includes('east_village')) {
      list.push([n.east_village[0] - 2.2, n.east_village[1] - 1.2], [n.east_village[0] + 2.2, n.east_village[1] - 1.2]);
    }
    if (built.includes('south_village')) {
      list.push([n.south_village[0] - 2.2, n.south_village[1] - 1.2], [n.south_village[0] + 2.2, n.south_village[1] - 1.2]);
    }
    return list;
  }

  function drawWaterAndGroundFX(t, dt, built, cropStage, layout) {
    const seed = String(snapshot?.world?.seed || '');
    const archAge = getArchAge(snapshot?.state?.era?.tier || 1);
    const wantKey = built.slice().sort().join(',') + '|' + seed + '|' + (layout.mode || '') + '|age' + archAge + '|ready';
    if (terrainKey !== wantKey) buildTerrain(built, layout, archAge);
    bctx.drawImage(terrainBuf, 0, 0);

    const sites = layout.sites || {};
    const wf = sites.waterfall || [28, 0];

    // Animated 3-tier waterfall at river source (inland rocky spring or mountain top)
    const wfy = wf[1] || 0;
    if (wfy > 0 && IMG.nature.complete && IMG.nature.naturalWidth) {
      // Rocky cliff boulders crowning the inland spring source so water never emerges out of thin air
      bctx.drawImage(IMG.nature, 112, 224, 32, 32, (wf[0] - 0.8) * 16, Math.max(0, (wfy - 1.3) * 16), 32, 26);
      bctx.drawImage(IMG.nature, 112, 256, 32, 32, (wf[0] + 1.6) * 16, Math.max(0, (wfy - 1.3) * 16), 32, 26);
    }
    if (IMG.wfTop.complete && IMG.wfTop.naturalWidth) {
      const f5 = Math.floor(t * 9) % 5;
      const f3 = Math.floor(t * 9) % 3;
      for (let wx = wf[0]; wx <= wf[0] + 2; wx++) {
        bctx.drawImage(IMG.wfTop, f5 * 16, 0, 16, 16, wx * 16, wfy * 16, 16, 16);
        bctx.drawImage(IMG.wfMid, f5 * 16, 0, 16, 16, wx * 16, (wfy + 1) * 16, 16, 16);
        bctx.drawImage(IMG.wfBot, f3 * 16, 0, 16, 16, wx * 16, (wfy + 2) * 16, 16, 16);
      }
    }

    // Check if full Royal Merchant Galleon is sailing on the main lake so the small rowboat docks neatly aside
    const wideLakes = (layout.water_rects || []).filter(r => (r[2] - r[0]) >= 6 && (r[3] - r[1]) >= 4);
    const hasGalleon = built.includes('dock') && built.includes('market') && wideLakes.length > 0;
    if (!hasGalleon) tradeShip.active = false;

    // Animated water ripples & gently sailing lagoon rowboat (offset toward lower cove when Royal Galleon commands the main lake)
    const boat = sites.boat || [30, 19];
    if (IMG.ripples.complete && IMG.ripples.naturalWidth) {
      const rf = Math.floor(t * 5) % 4;
      [[wf[0] + 1, wfy + 3], [boat[0] - 1, boat[1] - 2], [boat[0] + 1, boat[1] + 1]].forEach(([rx, ry], idx) => {
        bctx.drawImage(IMG.ripples, ((rf + idx) % 4) * 16, 0, 16, 16, Math.round(rx * 16), Math.round(ry * 16), 16, 16);
      });
    }
    if (IMG.water.complete && IMG.water.naturalWidth && !hasGalleon) {
      const bob = Math.round(Math.sin(t * 2.3) * 1.4);
      const driftX = built.includes('dock') ? Math.round(Math.cos(t * 0.45) * 15) : Math.round(Math.cos(t * 0.3) * 4);
      const driftY = built.includes('dock') ? Math.round(Math.sin(t * 0.9) * 4) : 0;
      const bxPx = Math.round(boat[0] * 16 + driftX);
      const byPx = Math.round(boat[1] * 16 + driftY + bob);
      bctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.ellipse(bxPx + 16, byPx + 12, 15 + Math.sin(t * 4) * 2, 4.5, 0, 0, Math.PI * 2);
      bctx.stroke();
      bctx.drawImage(IMG.water, 26 * 16, 0, 32, 16, bxPx, byPx, 32, 16);
    }

    // Plaza Centerpiece Evolves Across Ages: Campfire (Age 1) -> Stone Hearth (Age 2) -> Grand Sparkling Marble Fountain (Age 3+)!
    const cf = sites.campfire || [19.5, 10.3];
    const cfx = Math.round(cf[0] * TILE), cfy = Math.round(cf[1] * TILE);
    if (archAge <= 2) {
      if (archAge === 2) {
        bctx.fillStyle = '#94a3b8';
        bctx.beginPath();
        bctx.ellipse(cfx, cfy, 10, 6.5, 0, 0, Math.PI * 2);
        bctx.fill();
      }
      bctx.fillStyle = '#57534e';
      bctx.beginPath();
      bctx.ellipse(cfx, cfy, 7, 4.5, 0, 0, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = '#292524';
      bctx.beginPath();
      bctx.ellipse(cfx, cfy, 4.5, 2.8, 0, 0, Math.PI * 2);
      bctx.fill();
      if (IMG.fire.complete && IMG.fire.naturalWidth) {
        const ff = Math.floor(t * 12) % 8;
        bctx.drawImage(IMG.fire, ff * 8, 0, 8, 12, cfx - 4, cfy - 10, 8, 12);
      }
    } else {
      // Age 3 & 4: Grand 2-Tier Sparkling Imperial Marble Fountain!
      bctx.save();
      // Carved octagonal marble outer rim + gold trim
      bctx.fillStyle = '#64748b';
      bctx.beginPath();
      bctx.ellipse(cfx, cfy + 1, 14, 8.5, 0, 0, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = '#f1f5f9';
      bctx.beginPath();
      bctx.ellipse(cfx, cfy, 13, 7.5, 0, 0, Math.PI * 2);
      bctx.fill();
      bctx.strokeStyle = '#facc15';
      bctx.lineWidth = 1;
      bctx.stroke();
      // Shimmering sapphire fountain pool
      bctx.fillStyle = '#0ea5e9';
      bctx.beginPath();
      bctx.ellipse(cfx, cfy, 10.5, 5.5, 0, 0, Math.PI * 2);
      bctx.fill();
      const ripR = 3 + ((t * 7) % 6.5);
      bctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
      bctx.beginPath();
      bctx.ellipse(cfx, cfy, ripR, ripR * 0.5, 0, 0, Math.PI * 2);
      bctx.stroke();
      // Central marble pedestal, upper golden chalice & animated cascading water jets!
      bctx.fillStyle = '#e2e8f0';
      bctx.fillRect(cfx - 2, cfy - 9, 4, 9);
      bctx.fillStyle = '#facc15';
      bctx.fillRect(cfx - 5, cfy - 10, 10, 2.5);
      bctx.fillStyle = '#bae6fd';
      const jetH = 4 + Math.sin(t * 10) * 1.5;
      bctx.fillRect(cfx - 1, Math.round(cfy - 10 - jetH), 2, Math.round(jetH));
      for (let ji = 0; ji < 4; ji++) {
        const dropU = (t * 2.8 + ji * 0.25) % 1;
        const side = ji % 2 === 0 ? -1 : 1;
        const jx = cfx + side * (2 + dropU * 6.5);
        const jy = cfy - 11 - Math.sin(dropU * Math.PI) * 3.5 + dropU * 10;
        bctx.fillStyle = '#e0f2fe';
        bctx.fillRect(Math.round(jx), Math.round(jy), 1.5, 1.5);
      }
      if (archAge >= 4) {
        // Age 4: Levitating Solar-Arcane Halo Ring above the Plaza Fountain!
        bctx.strokeStyle = `rgba(103, 232, 249, ${0.65 + 0.3 * Math.sin(t * 4)})`;
        bctx.beginPath();
        bctx.ellipse(cfx, cfy - 15, 6, 2.2, 0, 0, Math.PI * 2);
        bctx.stroke();
      }
      bctx.restore();
    }

    // Huerto tilled soil beds & live multi-stage growing crops (+ Stone Masonry Retaining Wall in Age 2+!)
    if (built.includes('farm') && sites.farm) {
      const fx = sites.farm[0], fy = sites.farm[1];
      if (archAge >= 2) {
        bctx.fillStyle = archAge >= 3 ? '#cbd5e1' : '#94a3b8';
        bctx.beginPath();
        bctx.roundRect(fx * TILE - 2, fy * TILE - 2, 5.4 * TILE + 4, 3.3 * TILE + 4, 6);
        bctx.fill();
        if (archAge >= 3) {
          bctx.strokeStyle = '#d97706';
          bctx.lineWidth = 1;
          bctx.stroke();
        }
      }
      bctx.fillStyle = '#5c3d24';
      bctx.beginPath();
      bctx.roundRect(fx * TILE, fy * TILE, 5.4 * TILE, 3.3 * TILE, 5);
      bctx.fill();
      bctx.strokeStyle = '#3e2714';
      bctx.lineWidth = 1;
      bctx.stroke();

      for (let row = 0; row < 3; row++) {
        const ry = (fy + 0.45 + row * 0.95) * TILE;
        bctx.fillStyle = '#472e19';
        bctx.fillRect((fx + 0.3) * TILE, ry, 4.8 * TILE, 6);
        for (let col = 0; col < 6; col++) {
          const cx = (fx + 0.55 + col * 0.78) * TILE;
          const sway = Math.round(Math.sin(t * 2.8 + col * 0.9 + row) * 0.8);
          if (cropStage < 0.35) {
            bctx.fillStyle = '#86efac';
            bctx.fillRect(cx, ry + 1, 2, 3);
            bctx.fillRect(cx + 2, ry + 2, 2, 2);
          } else if (cropStage < 0.72) {
            bctx.fillStyle = '#22c55e';
            bctx.fillRect(cx + sway, ry - 2, 4, 6);
            bctx.fillStyle = '#86efac';
            bctx.fillRect(cx + 1 + sway, ry - 3, 2, 3);
          } else {
            bctx.fillStyle = '#16a34a';
            bctx.fillRect(cx, ry, 4, 5);
            bctx.fillStyle = row === 1 ? '#fb923c' : '#facc15';
            bctx.fillRect(cx - 1 + sway, ry - 4, 5, 5);
          }
        }
      }
    }

    // Blueprint foundation & live wooden scaffolding for NEXT project!
    const nxt = snapshot && snapshot.state.next_building;
    if (nxt) {
      const targetKey = sites[nxt.id] ? nxt.id : nxt.base;
      const anchor = sites[targetKey];
      const dims = {
        farm: [5.4, 3.2], well: [1.8, 2.0], market: [6.2, 3.0], house2: [4.0, 3.0],
        windmill: [3.2, 3.8], workshop: [4.2, 3.2], tower: [3.0, 4.4],
        dock: [2.2, 2.2], torii: [3.2, 2.4], wonder: [4.2, 4.2],
        academy: [3.2, 3.2], observatory: [3.2, 3.2], airship_dock: [3.2, 5.0],
        citadel: [4.2, 5.5], astral_spire: [4.0, 4.2],
        east_village: [6.0, 4.0], south_village: [6.0, 4.0],
        east_bakery: [4.5, 4.0], south_farm: [4.0, 4.0],
        east_market: [6.0, 3.0], south_workshop: [4.0, 4.0],
      }[targetKey] || [4.0, 3.2];

      if (anchor && anchor.length === 2) {
        const b = [anchor[0], anchor[1], dims[0], dims[1]];
        const prog = (snapshot.state.build_progress || {})[nxt.id] || 0;
        bctx.save();
        bctx.strokeStyle = prog > 0 ? 'rgba(251, 191, 36, 0.88)' : 'rgba(255, 255, 255, 0.34)';
        bctx.fillStyle = prog > 0 ? 'rgba(251, 191, 36, 0.14)' : 'rgba(255, 255, 255, 0.05)';
        bctx.lineWidth = 1;
        bctx.setLineDash([3, 3]);
        bctx.fillRect(b[0] * TILE, b[1] * TILE, b[2] * TILE, b[3] * TILE);
        bctx.strokeRect(b[0] * TILE, b[1] * TILE, b[2] * TILE, b[3] * TILE);
        bctx.setLineDash([]);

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

  function collectWorldObjects(t, dt, state, layout) {
    const built = state.unlocked_buildings || [];
    const felled = state.felled_trees || [];
    const sites = layout.sites || {};
    const treeMix = layout.tree_mix || [48, 48, 0, 144];
    const eraTier = state.era?.tier || 1;
    const archAge = getArchAge(eraTier);
    const list = [];

    // Helper: draw crisp pixel-art Golden Roof Ridge & Imperial Finials on evolved buildings (Age 3+)
    const drawImperialRoofCrest = (px, py, wPx, color = '#facc15', arcane = false) => {
      bctx.save();
      bctx.fillStyle = '#78350f';
      bctx.fillRect(px + 6, py - 1, wPx - 12, 3);
      bctx.fillStyle = color;
      bctx.fillRect(px + 7, py - 1, wPx - 14, 2);
      // Left, Center & Right Golden Spire Finials
      [px + 6, px + Math.round(wPx / 2) - 1, px + wPx - 8].forEach((fx, i) => {
        bctx.fillStyle = '#b45309';
        bctx.fillRect(fx, py - (i === 1 ? 6 : 4), 3, i === 1 ? 6 : 4);
        bctx.fillStyle = '#fef08a';
        bctx.fillRect(fx + 0.5, py - (i === 1 ? 6 : 4), 2, 2);
      });
      if (arcane) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 4.2 + px * 0.05);
        bctx.fillStyle = `rgba(56, 189, 248, ${0.55 + 0.4 * pulse})`;
        bctx.fillRect(px + Math.round(wPx / 2) - 1, py - 10, 3, 3);
      }
      bctx.restore();
    };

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

    // 1. Background Woodland Groves (biome-colored trees!)
    (layout.groves || []).forEach(([gx, gy], i) => {
      const tsx = treeMix[i % treeMix.length];
      addSprite('nature', tsx, 288, 48, 48, gx, gy);
    });

    // Interactive Choppable Forest Trees
    (layout.trees || []).forEach((tr, idx) => {
      treeShake[idx] = (treeShake[idx] || 0) * Math.exp(-12 * dt);
      if (felled.includes(idx)) {
        addSprite('nature', 32, 128, 32, 32, tr.tx + 0.5, tr.ty + 1.0, 28);
      } else {
        const shakePx = Math.round(Math.sin(t * 48) * treeShake[idx]);
        list.push({
          sortY: tr.ty * TILE + 48,
          draw: () => {
            if (IMG.nature.complete && IMG.nature.naturalWidth) {
              bctx.drawImage(IMG.nature, tr.sx, 288, 48, 48, Math.round(tr.tx * TILE + shakePx), Math.round(tr.ty * TILE), 48, 48);
            }
          },
        });
      }
    });

    // 2. ASTRAL STARGATE SANCTUARY (🌀 Portal de Mundos Rediseñado — centrado al píxel cx = dpx + 24!)
    if (sites.portal) {
      const px = sites.portal[0], py = sites.portal[1];
      const travelActive = Boolean(snapshot?.travel?.enabled);
      const resonant = (state.unlocked_techs || []).includes('dimensional_resonance');
      list.push({
        sortY: (py + 3.1) * TILE,
        draw: () => {
          const dpx = Math.round(px * TILE), dpy = Math.round(py * TILE);
          const cx = dpx + 24; // Exact horizontal center of 48px stone arch in house.png (464, 320, 48, 46)
          const cy = dpy + 28; // Exact vertical center of inner archway opening
          const pulse = 0.65 + 0.35 * Math.sin(t * 3.8);
          bctx.save();

          // A. Stepped Carved Stone Sanctuary Pedestal & Runic Threshold (symmetrical around cx = dpx + 24)
          bctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
          bctx.beginPath();
          bctx.ellipse(cx, dpy + 44, 36, 11, 0, 0, Math.PI * 2);
          bctx.fill();

          // Outer stone slab step (68px wide centered at cx)
          bctx.fillStyle = '#475569';
          bctx.fillRect(cx - 34, dpy + 35, 68, 16);
          bctx.fillStyle = '#64748b';
          bctx.fillRect(cx - 32, dpy + 33, 64, 15);
          // Inner sanctuary mosaic floor
          bctx.fillStyle = '#334155';
          bctx.fillRect(cx - 27, dpy + 35, 54, 11);
          // Mortar trim & front steps
          bctx.fillStyle = '#1e293b';
          bctx.fillRect(cx - 34, dpy + 50, 68, 2);
          bctx.fillRect(cx - 13, dpy + 48, 26, 4);
          bctx.fillStyle = '#94a3b8';
          bctx.fillRect(cx - 11, dpy + 47, 22, 2);
          bctx.fillRect(cx - 9, dpy + 50, 18, 1);

          // Glowing engraved Astral Compass Ring on the stone pedestal
          bctx.strokeStyle = travelActive
            ? `rgba(34, 211, 238, ${0.58 + 0.3 * Math.sin(t * 4)})`
            : `rgba(167, 139, 250, ${0.48 + 0.25 * Math.sin(t * 3)})`;
          bctx.lineWidth = 1.2;
          bctx.beginPath();
          bctx.ellipse(cx, dpy + 42, 16, 5, 0, 0, Math.PI * 2);
          bctx.stroke();

          // B. Opaque Abyssal Cosmic Doorway + Swirling Galaxy Vortex INSIDE the Archway (rx=14, ry=15 fits 100% inside stone walls!)
          bctx.save();
          bctx.beginPath();
          bctx.ellipse(cx, cy, 14, 15, 0, 0, Math.PI * 2);
          bctx.clip();

          bctx.fillStyle = '#050818';
          bctx.fillRect(cx - 16, cy - 17, 32, 34);

          const neb = bctx.createRadialGradient(cx, cy - 1, 1, cx, cy - 1, 15);
          if (travelActive || resonant) {
            neb.addColorStop(0, `rgba(224, 242, 254, ${0.96 * pulse})`);
            neb.addColorStop(0.35, 'rgba(34, 211, 238, 0.90)');
            neb.addColorStop(0.70, 'rgba(139, 92, 246, 0.78)');
            neb.addColorStop(1, 'rgba(15, 23, 42, 0.98)');
          } else {
            neb.addColorStop(0, `rgba(196, 181, 253, ${0.90 * pulse})`);
            neb.addColorStop(0.40, 'rgba(99, 102, 241, 0.80)');
            neb.addColorStop(0.76, 'rgba(30, 58, 138, 0.86)');
            neb.addColorStop(1, 'rgba(8, 12, 30, 0.98)');
          }
          bctx.fillStyle = neb;
          bctx.fillRect(cx - 16, cy - 17, 32, 34);

          // Twinkling stars from connected worlds inside the portal mirror
          for (let si = 0; si < 8; si++) {
            const ang = t * (0.7 + (si % 3) * 0.35) + si * 0.78;
            const rad = 2 + ((si * 4.3 + t * 3.5) % 9.5);
            const sx = cx + Math.cos(ang) * rad * 0.85;
            const sy = cy - 1 + Math.sin(ang) * rad * 1.05;
            bctx.fillStyle = si % 2 === 0 ? '#ffffff' : '#67e8f9';
            bctx.fillRect(Math.round(sx), Math.round(sy), 1.5, 1.5);
          }

          // 3 Counter-rotating spiral dimensional vortex arcs
          for (let ring = 0; ring < 3; ring++) {
            const dirSign = ring % 2 === 0 ? 1 : -1;
            const a0 = t * (2.6 + ring * 0.8) * dirSign + ring * 2.1;
            bctx.strokeStyle = ring === 0
              ? 'rgba(224, 242, 254, 0.92)'
              : (travelActive ? 'rgba(34, 211, 238, 0.78)' : 'rgba(192, 132, 252, 0.78)');
            bctx.lineWidth = 1.3;
            bctx.beginPath();
            bctx.ellipse(cx, cy - 1, 3.5 + ring * 3.2, 4.5 + ring * 3.8, 0, a0, a0 + Math.PI * 1.2);
            bctx.stroke();
          }
          bctx.restore();

          // C. Ancient Carved Stone Archway Frame (48x46) + Flanking Jade Guardian Orb Statues symmetrically at cx ± 28!
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 464, 320, 48, 46, dpx, dpy, 48, 46);
            bctx.drawImage(IMG.house, 48, 304, 32, 32, cx - 35, dpy + 22, 20, 20);
            bctx.drawImage(IMG.house, 48, 304, 32, 32, cx + 15, dpy + 22, 20, 20);
          }

          // D. Sequential Pulsing Carved Rune Glyphs centered on the 5 Archway Stones!
          const runePts = [[6, 30], [10, 14], [23, 7], [36, 14], [40, 30]];
          runePts.forEach(([rx, ry], rIdx) => {
            const glow = 0.45 + 0.55 * Math.sin(t * 4.8 - rIdx * 0.9);
            bctx.fillStyle = resonant
              ? `rgba(253, 224, 71, ${glow})`
              : (travelActive ? `rgba(34, 211, 238, ${glow})` : `rgba(192, 132, 252, ${glow})`);
            bctx.fillRect(dpx + rx, dpy + ry, 2, 3);
          });

          // Levitating arcane sparks rising from the flanking guardian orbs
          for (let mi = 0; mi < 4; mi++) {
            const lift = ((t * 14 + mi * 9) % 22);
            const mx = (mi < 2 ? cx - 26 + mi * 5 : cx + 22 + (mi - 2) * 5) + Math.sin(t * 3 + mi) * 1.5;
            const my = dpy + 31 - lift;
            bctx.fillStyle = mi % 2 === 0 ? '#67e8f9' : '#e879f9';
            bctx.globalAlpha = 1 - lift / 22;
            bctx.fillRect(Math.round(mx), Math.round(my), 2, 2);
          }
          bctx.globalAlpha = 1;

          if ((travelActive || resonant) && IMG.aura.complete && IMG.aura.naturalWidth) {
            const af = Math.floor(t * 9) % 6;
            bctx.globalAlpha = resonant ? 0.85 : 0.62;
            bctx.drawImage(IMG.aura, af * 32, 0, 32, 32, cx - 16, dpy + 22, 32, 25);
          }
          bctx.restore();
        },
      });
    }

    // 3. Starting Homestead (house1) & Bakery (oven) — AGE OF EMPIRES ARCHITECTURAL EVOLUTION!
    // Age 1: Thatch Cottage (0,0) + Clay Oven | Age 2: Timber Villa (128,0) + Stone Chimney Oven | Age 3+: 2-Story Noble Manor Keep (464,0,64,64) + Imperial Banners & Finials!
    const h1 = sites.house1 || [11, 3];
    const ov = sites.oven || [15.2, 3.8];
    const tb = sites.table || [14.8, 5.8];
    list.push({
      sortY: (h1[1] + 3.0) * TILE,
      draw: () => {
        const hx = Math.round(h1[0] * TILE), hy = Math.round(h1[1] * TILE);
        if (!IMG.house.complete || !IMG.house.naturalWidth) return;
        if (archAge >= 3) {
          // Stone courtyard foundation apron
          bctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
          bctx.fillRect(hx - 4, hy + 38, 72, 13);
          // 2-Story Noble Manor Keep (64x64 aligned to 48px base footprint via hy - 16)
          bctx.drawImage(IMG.house, 464, 0, 64, 64, hx, hy - 16, 64, 64);
          drawImperialRoofCrest(hx + 2, hy - 15, 60, '#facc15', archAge >= 4);
          // Royal Heraldic Clan Banner flanking Manor doorway
          bctx.drawImage(IMG.house, 448, 320, 16, 32, hx - 12, hy + 18, 13, 26);
        } else if (archAge === 2) {
          bctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
          bctx.fillRect(hx - 2, hy + 40, 68, 10);
          bctx.drawImage(IMG.house, 128, 0, 64, 48, hx, hy, 64, 48);
          if (IMG.nature.complete && IMG.nature.naturalWidth) {
            bctx.drawImage(IMG.nature, 48, 160, 16, 16, hx + 48, hy + 34, 12, 12);
          }
        } else {
          bctx.drawImage(IMG.house, 0, 0, 64, 48, hx, hy, 64, 48);
        }
      },
    });
    if (archAge >= 2) {
      // Upgraded Stone Masonry Bakery Chimney (496, 208, 32, 48) aligned to same base!
      addSprite('house', 496, 208, 32, 48, ov[0], ov[1] - 1.0, 48);
    } else {
      addSprite('house', 464, 176, 32, 32, ov[0], ov[1]);
    }
    addSprite('element', 176, 16, 48, 16, tb[0], tb[1], 14);
    addSprite('element', 192, 0, 16, 16, h1[0] - 1.0, h1[1] + 1.2);
    addSprite('element', 0, 112, 16, 32, h1[0] - 0.7, h1[1] + 0.4);
    if ((state.resources?.wood || 0) >= 4) {
      addSprite('house', 496, 256, 32, 48, h1[0] - 2.2, h1[1]);
    }
    if (archAge >= 3 && IMG.flagYellow.complete) {
      list.push({
        sortY: (h1[1] + 3.1) * TILE,
        draw: () => {
          const ff = Math.floor(t * 7) % 4;
          bctx.drawImage(IMG.flagYellow, ff * 16, 0, 16, 16, Math.round((h1[0] + 3.7) * TILE), Math.round((h1[1] - 1.3) * TILE), 16, 16);
        },
      });
    }
    // Imperial Plaza Armored Golden Knight Statues & Bridge Heraldic Banners (Age 3+)!
    if (archAge >= 3 && sites.plaza_rect && IMG.house.complete) {
      const pr = sites.plaza_rect;
      addSprite('house', 80, 272, 32, 32, pr[0] - 0.6, pr[1] - 0.8, 28);
      addSprite('house', 80, 272, 32, 32, pr[2] + 0.1, pr[1] - 0.8, 28);
    }
    if (archAge >= 3 && sites.bridge && IMG.house.complete) {
      const br = sites.bridge;
      addSprite('house', 368, 320, 16, 32, br[0] - 0.6, br[1] - 1.1, 28);
      addSprite('house', 448, 320, 16, 32, br[0] + 2.7, br[1] - 1.1, 28);
    }

    // 4. Granite & Crystal Quarry
    const qr = sites.quarry || [33, 2.2];
    addSprite('nature', 272, 224, 64, 48, qr[0], qr[1]);
    addSprite('nature', 336, 224, 32, 48, qr[0] + 4.1, qr[1] + 1.1);
    addSprite('element', 32, 48, 32, 32, qr[0] - 1.8, qr[1] + 3.6);
    (layout.rocks || []).forEach((rk, idx) => {
      rockShake[idx] = (rockShake[idx] || 0) * Math.exp(-14 * dt);
      const sxPx = Math.round(Math.sin(t * 55) * rockShake[idx]);
      list.push({
        sortY: rk.ty * TILE + 32,
        draw: () => {
          if (IMG.nature.complete && IMG.nature.naturalWidth) {
            bctx.drawImage(IMG.nature, rk.sx, rk.sy, 32, 32, Math.round(rk.tx * TILE + sxPx), Math.round(rk.ty * TILE), 32, 32);
          }
        },
      });
    });

    // 5. Core Unlocked Buildings & New Landmarks!
    if (built.includes('farm') && sites.farm) {
      const fm = sites.farm;
      addSprite('element', 240, 0, 16, 16, fm[0] + 2.4, fm[1] - 0.9); // Scarecrow
      addSprite('element', 0, 48, 32, 32, fm[0] - 1.6, fm[1] + 1.0);  // Harvest cart
      addSprite('element', 80, 0, 16, 16, fm[0] + 5.4, fm[1] - 0.2);  // Water barrel
    }

    if (built.includes('well') && sites.well) {
      addSprite('element', 112, 16, 16, 32, sites.well[0], sites.well[1]);
      addSprite('element', 80, 0, 16, 16, sites.well[0] - 0.7, sites.well[1] + 1.0);
    }

    if (built.includes('market') && sites.market) {
      const mk = sites.market;
      addSprite('house', 256, 256, 48, 32, mk[0], mk[1], 32, () => {
        if (archAge >= 3) drawImperialRoofCrest(Math.round(mk[0] * TILE), Math.round(mk[1] * TILE), 48, '#facc15', archAge >= 4);
      });
      addSprite('house', 304, 256, 48, 32, mk[0] + 3.4, mk[1], 32, () => {
        if (archAge >= 3) drawImperialRoofCrest(Math.round((mk[0] + 3.4) * TILE), Math.round(mk[1] * TILE), 48, '#facc15', archAge >= 4);
      });
      addSprite('house', 256, 224, 48, 32, mk[0], mk[1] + 1.7, 24);
      addSprite('house', 304, 224, 48, 32, mk[0] + 3.4, mk[1] + 1.7, 24);
      addSprite('house', archAge >= 3 ? 448 : 352, 320, 16, 32, mk[0] - 1.0, mk[1]);
      addSprite('house', archAge >= 3 ? 400 : 368, 320, 16, 32, mk[0] + 6.5, mk[1]);
      if (eraTier >= 3 && IMG.chest.complete) {
        addSprite('chest', 0, 0, 16, 14, mk[0] + 2.8, mk[1] + 2.2, 14, () => {
          if (archAge >= 3) {
            // Gleaming stacked 24K Gold Coins beside Royal Bazaar chest!
            const gx = Math.round((mk[0] + 3.95) * TILE), gy = Math.round((mk[1] + 2.75) * TILE);
            drawPixelGoldCoin(bctx, gx, gy, 3.2, 0);
            drawPixelGoldCoin(bctx, gx + 4, gy + 1, 3.2, 0.5);
          }
        });
      }
      if (archAge >= 3 && IMG.flagYellow.complete) {
        list.push({
          sortY: (mk[1] + 2.1) * TILE,
          draw: () => bctx.drawImage(IMG.flagYellow, (Math.floor(t * 7.5) % 4) * 16, 0, 16, 16, Math.round((mk[0] + 2.8) * TILE), Math.round((mk[1] - 0.8) * TILE), 16, 16),
        });
      }
    }

    if (built.includes('house2') && sites.house2) {
      const h2 = sites.house2;
      addSprite('house', 192, 0, 64, 48, h2[0], h2[1], 48, () => {
        if (archAge >= 3) {
          const hx = Math.round(h2[0] * TILE), hy = Math.round(h2[1] * TILE);
          drawImperialRoofCrest(hx + 2, hy + 1, 60, '#fde047', archAge >= 4);
          if (IMG.house.complete) {
            bctx.drawImage(IMG.house, 368, 320, 16, 32, hx + 62, hy + 18, 12, 24);
          }
        }
      });
      addSprite('element', 224, 32, 32, 32, h2[0] + 4.1, h2[1] + 0.8);
      addSprite('element', 0, 112, 16, 32, h2[0] - 0.7, h2[1] + 0.6);
    }

    if (built.includes('windmill') && sites.windmill) {
      const wm = sites.windmill;
      list.push({
        sortY: (wm[1] + 4) * TILE,
        draw: () => {
          const wx = Math.round(wm[0] * TILE), wy = Math.round(wm[1] * TILE);
          if (archAge >= 2) {
            bctx.fillStyle = archAge >= 3 ? 'rgba(203, 213, 225, 0.65)' : 'rgba(148, 163, 184, 0.5)';
            bctx.fillRect(wx - 3, wy + 52, 54, 13);
          }
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 464, 64, 48, 64, wx, wy, 48, 64);
          }
          if (IMG.windmill.complete && IMG.windmill.naturalWidth) {
            const wf = Math.floor(t * 5.5) % 4;
            bctx.drawImage(IMG.windmill, wf * 64, 0, 64, 64, wx - 8, wy - 12, 64, 64);
          }
          if (archAge >= 3) {
            // Golden Imperial Hub Medallion on Windmill Rotor!
            drawPixelGoldCoin(bctx, wx + 24, wy + 20, 3.2, 0);
          }
        },
      });
      addSprite('element', 64, 48, 32, 32, wm[0] + 2.9, wm[1] + 1.0);
    }

    if (built.includes('workshop') && sites.workshop) {
      const ws = sites.workshop;
      const wmill = sites.watermill || [ws[0] + 4.0, ws[1] + 0.8];
      addSprite('house', 304, 0, 64, 48, ws[0], ws[1], 48, () => {
        if (archAge >= 3) {
          const sx = Math.round(ws[0] * TILE), sy = Math.round(ws[1] * TILE);
          drawImperialRoofCrest(sx + 2, sy + 1, 60, '#f59e0b', archAge >= 4);
        }
      });
      if (archAge >= 2) {
        // Upgraded Stone Blast-Furnace Forge beside the Smithy with glowing embers!
        addSprite('house', 464, 208, 32, 32, ws[0] - 1.7, ws[1] + 1.0, 32, () => {
          const fx = Math.round((ws[0] - 1.7) * TILE) + 14, fy = Math.round((ws[1] + 1.0) * TILE) + 20;
          if (IMG.fire.complete && IMG.fire.naturalWidth) {
            const ff = Math.floor(t * 14) % 8;
            bctx.drawImage(IMG.fire, ff * 8, 0, 8, 12, fx - 3, fy - 5, 6, 8);
          }
        });
      }
      list.push({
        sortY: (wmill[1] + 2.3) * TILE,
        draw: () => {
          if (IMG.watermill.complete && IMG.watermill.naturalWidth) {
            const mf = Math.floor(t * 6) % 3;
            bctx.drawImage(IMG.watermill, mf * 34, 0, 34, 36, Math.round(wmill[0] * TILE), Math.round(wmill[1] * TILE), 34, 36);
          }
        },
      });
      // Streetlamps Evolve: Wood Post (Age 1-2) -> Wrought-Iron & Golden Brass (Age 3) -> Levitating Crystal Orb Lamp (Age 4)!
      getLanternPositions(layout, built).forEach(([ltx, lty], lIdx) => {
        list.push({
          sortY: (lty + 0.8) * TILE,
          draw: () => {
            const lx = Math.round(ltx * TILE), ly = Math.round(lty * TILE);
            const isNight = state.hour >= 19.2 || state.hour < 6.3;
            if (archAge >= 4) {
              bctx.fillStyle = '#334155';
              bctx.fillRect(lx + 6, ly + 8, 4, 7);
              bctx.fillStyle = '#facc15';
              bctx.fillRect(lx + 5, ly + 7, 6, 2);
              const bob = Math.round(Math.sin(t * 4 + lIdx) * 1.2);
              bctx.fillStyle = isNight ? '#67e8f9' : '#c084fc';
              bctx.fillRect(lx + 6, ly + 1 + bob, 4, 5);
              bctx.fillStyle = '#ffffff';
              bctx.fillRect(lx + 7, ly + 2 + bob, 2, 2);
            } else if (archAge === 3) {
              bctx.fillStyle = '#1e293b';
              bctx.fillRect(lx + 7, ly + 4, 2, 11);
              bctx.fillStyle = '#facc15';
              bctx.fillRect(lx + 4, ly + 1, 8, 2.5);
              bctx.fillRect(lx + 6, ly + 14, 4, 2);
              bctx.fillStyle = isNight ? '#fde047' : '#fef3c7';
              bctx.fillRect(lx + 5.5, ly + 3.5, 5, 4.5);
            } else {
              bctx.fillStyle = '#451a03';
              bctx.fillRect(lx + 7, ly + 4, 2, 10);
              bctx.fillStyle = '#78350f';
              bctx.fillRect(lx + 5, ly + 2, 6, 3);
              bctx.fillStyle = isNight ? '#fef08a' : '#cbd5e1';
              bctx.fillRect(lx + 6, ly + 4, 4, 4);
            }
          },
        });
      });
    }

    if (built.includes('tower') && sites.tower) {
      const tw = sites.tower;
      list.push({
        sortY: (tw[1] + 5) * TILE,
        draw: () => {
          const txPx = Math.round(tw[0] * TILE), tyPx = Math.round(tw[1] * TILE);
          if (archAge >= 2 && IMG.towers.complete && IMG.towers.naturalWidth) {
            // Stone / White-Marble Castle Turret Bastion reinforcing the Watchtower base!
            const bastionX = archAge >= 3 ? 192 : 96;
            bctx.drawImage(IMG.towers, bastionX, 64, 32, 32, txPx - 14, tyPx + 46, 28, 28);
          }
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 256, 96, 48, 80, txPx, tyPx, 48, 80);
          }
          if (archAge >= 3) {
            bctx.fillStyle = '#facc15';
            bctx.fillRect(txPx + 4, tyPx + 22, 40, 2.5);
            if (archAge >= 4) {
              bctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
              bctx.lineWidth = 1.2;
              bctx.beginPath();
              bctx.ellipse(txPx + 24, tyPx + 4, 15, 5, 0, t * 2, t * 2 + Math.PI * 1.4);
              bctx.stroke();
            }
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

    // PERIMETER CASTLE WATCH-TURRETS (Age 3+: Crenellated Castle Guard Turrets defending the City Gates!)
    if (archAge >= 3 && IMG.towers.complete && IMG.towers.naturalWidth) {
      const turretSpots = [];
      if (sites.plaza_rect) {
        turretSpots.push([sites.plaza_rect[0] - 2.6, sites.plaza_rect[3] - 0.6]);
      }
      if (built.includes('east_village') && sites.east_village) {
        turretSpots.push([sites.east_village[0] - 2.0, sites.east_village[1] + 1.4]);
      }
      if (built.includes('south_village') && sites.south_village) {
        turretSpots.push([sites.south_village[0] - 2.0, sites.south_village[1] + 1.4]);
      }
      turretSpots.forEach(([ttx, tty]) => {
        list.push({
          sortY: (tty + 2.0) * TILE,
          draw: () => {
            const px = Math.round(ttx * TILE), py = Math.round(tty * TILE);
            const sx = archAge >= 4 ? 288 : 192;
            const sy = archAge >= 4 ? 32 : 0;
            bctx.drawImage(IMG.towers, sx, sy, 32, 32, px, py, 30, 30);
            if (IMG.fire.complete && IMG.fire.naturalWidth && archAge === 3) {
              const ff = Math.floor(t * 11) % 8;
              bctx.drawImage(IMG.fire, ff * 8, 0, 8, 12, px + 11, py - 4, 7, 9);
            }
          },
        });
      });
    }

    // NEW LANDMARK: Dock props (fish baskets, barrels, Official CC0 Harbor Crane & Fishing Nets!)
    if (built.includes('dock') && sites.dock) {
      addSprite('element', 80, 0, 16, 16, sites.dock[0] - 0.9, sites.dock[1] - 0.4);
      addSprite('foodFish', 0, 0, 16, 16, sites.dock[0] - 0.9, sites.dock[1] - 0.8, 12);
      if (archAge >= 2) {
        addSprite('harborCrane', 0, 0, 33, 36, sites.dock[0] - 1.9, sites.dock[1] - 1.5, 34);
        addSprite('fishNet', 0, 0, 33, 25, sites.dock[0] + 1.9, sites.dock[1] - 0.9, 22);
      }
    }

    // OFFICIAL CC0 ROYAL MERCHANT GALLEON (80x32 Hull + 30x43 Mast/Sail + Fluttering Royal Flag + Cargo Chest!)
    const wideLakes = (layout.water_rects || []).filter(r => (r[2] - r[0]) >= 6 && (r[3] - r[1]) >= 4);
    if (built.includes('dock') && built.includes('market') && wideLakes.length && IMG.shipHull.complete && IMG.shipHull.naturalWidth) {
      const bigLake = wideLakes.reduce((best, r) => {
        const area = (r[2] - r[0]) * (r[3] - r[1]);
        const bArea = (best[2] - best[0]) * (best[3] - best[1]);
        return area > bArea ? r : best;
      }, wideLakes[0]);
      const spanW = bigLake[2] - bigLake[0];
      const padTiles = Math.min(3.1, Math.max(2.6, spanW * 0.28));
      const travelSpan = Math.max(0.4, spanW - padTiles * 2 + 1.0);

      if (tradeShip.pause > 0) {
        tradeShip.pause -= dt;
      } else {
        tradeShip.u += tradeShip.dir * dt * 0.045;
        if (tradeShip.u >= 1) {
          tradeShip.u = 1;
          tradeShip.dir = -1;
          tradeShip.pause = 2.6;
          spawnBurst(tradeShip.px || ((bigLake[0] + bigLake[2]) * 0.5 * TILE), (tradeShip.py || ((bigLake[1] + bigLake[3]) * 0.5 * TILE)) - 14, 'coin', 8);
        } else if (tradeShip.u <= 0) {
          tradeShip.u = 0;
          tradeShip.dir = 1;
          tradeShip.pause = 2.2;
        }
      }
      const shipX = Math.round((bigLake[0] + padTiles + travelSpan * tradeShip.u) * TILE);
      const shipY = Math.round(((bigLake[1] + bigLake[3] + 1) * 0.5) * TILE + Math.sin(t * 2.1) * 1.5);
      tradeShip.px = shipX;
      tradeShip.py = shipY;
      tradeShip.active = true;

      list.push({
        sortY: shipY + 14,
        draw: () => {
          bctx.save();
          // Layered foaming water wake rings around the 80px wooden hull
          bctx.strokeStyle = 'rgba(224, 242, 254, 0.48)';
          bctx.lineWidth = 1.2;
          bctx.beginPath();
          bctx.ellipse(shipX - tradeShip.dir * 8, shipY + 8, 38 + Math.sin(t * 4.5) * 2.5, 9.5, 0, 0, Math.PI * 2);
          bctx.stroke();
          if (IMG.ripples.complete && IMG.ripples.naturalWidth) {
            const rf = Math.floor(t * 6) % 4;
            bctx.drawImage(IMG.ripples, rf * 16, 0, 16, 16, shipX - tradeShip.dir * 46 - 8, shipY - 3, 16, 16);
          }

          bctx.translate(shipX, shipY);
          bctx.scale(tradeShip.dir, 1);

          // 1. Official Pixel-Boy & AAA 80x32 Wooden Galleon Hull (1:1 native pixel resolution!)
          bctx.drawImage(IMG.shipHull, 0, 0, 80, 32, -40, -14, 80, 32);

          // 2. Authentic Pixel-Art Treasure Chest & Cargo Barrel on the wide wooden deck!
          if (IMG.element.complete && IMG.element.naturalWidth) {
            bctx.drawImage(IMG.element, 80, 0, 16, 16, -24, -10, 14, 14);
          }
          if (IMG.chest.complete && IMG.chest.naturalWidth) {
            bctx.drawImage(IMG.chest, 0, 0, 16, 14, -11, -8, 16, 14);
          }

          // 3. Official Pixel-Boy & AAA 30x43 Tall Mast, Crow's Nest, Rigging & Billowing Sail (1:1 native pixels!)
          if (IMG.shipSail.complete && IMG.shipSail.naturalWidth) {
            bctx.drawImage(IMG.shipSail, 0, 0, 30, 43, 2, -46, 30, 43);
          }

          // 4. Animated 16x16 Royal Pennant Flag fluttering atop the Crow's Nest!
          const flagSheet = archAge >= 3 ? IMG.flagYellow : IMG.flagRed;
          if (flagSheet && flagSheet.complete && flagSheet.naturalWidth) {
            const ff = Math.floor(t * 7.5) % 4;
            bctx.save();
            bctx.scale(-1, 1);
            bctx.drawImage(flagSheet, ff * 16, 0, 16, 16, -6, -57, 16, 16);
            bctx.restore();
          }
          bctx.restore();
        },
      });
    }

    // NEW LANDMARK: Red Torii Zen Sanctuary!
    if (built.includes('torii') && sites.torii) {
      const tr = sites.torii;
      addSprite('house', 0, 80, 48, 32, tr[0], tr[1]); // Red Torii Gate
      addSprite('nature', 0, 288, 48, 48, tr[0] + 2.8, tr[1] - 1.4); // Sakura Blossom Tree
      addSprite('element', 0, 112, 16, 32, tr[0] - 0.9, tr[1] + 0.2);
    }

    // NEW WONDER: Gran Maravilla Solar (scales visually with Wonder upgrades & Solar Ascension)!
    if (built.includes('wonder') && sites.wonder) {
      const wd = sites.wonder;
      const wonderLevel = 1 + built.filter(id => /^wonder_[0-9]+$/.test(id)).length;
      const solarAsc = (state.unlocked_techs || []).includes('solar_ascension');
      list.push({
        sortY: (wd[1] + 4.2) * TILE,
        draw: () => {
          const wx = Math.round(wd[0] * TILE), wy = Math.round(wd[1] * TILE);
          if (wonderLevel >= 2 || solarAsc) {
            bctx.save();
            const rays = 8;
            for (let ri = 0; ri < rays; ri++) {
              const ang = t * 0.55 + (ri / rays) * Math.PI * 2;
              bctx.strokeStyle = 'rgba(253, 224, 71, 0.34)';
              bctx.lineWidth = 2;
              bctx.beginPath();
              bctx.moveTo(wx + 32, wy + 20);
              bctx.lineTo(wx + 32 + Math.cos(ang) * 42, wy + 20 + Math.sin(ang) * 26);
              bctx.stroke();
            }
            bctx.restore();
          }
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 464, 0, 64, 64, wx, wy, 64, 64);
            if (wonderLevel >= 2) {
              bctx.drawImage(IMG.house, 48, 240, 32, 32, wx - 14, wy + 36, 22, 22);
              bctx.drawImage(IMG.house, 48, 240, 32, 32, wx + 56, wy + 36, 22, 22);
            }
          }
          if (IMG.towers.complete && IMG.towers.naturalWidth) {
            const hover = Math.round(Math.sin(t * 3.8) * 2.5);
            bctx.drawImage(IMG.towers, 320, 64, 32, 32, wx + 16, wy - 16 + hover, 32, 32);
          }
          if (IMG.flagYellow.complete && IMG.flagYellow.naturalWidth) {
            const ff = Math.floor(t * 7.5) % 4;
            bctx.drawImage(IMG.flagYellow, ff * 16, 0, 16, 16, wx - 2, wy - 4, 16, 16);
            bctx.drawImage(IMG.flagYellow, ((ff + 2) % 4) * 16, 0, 16, 16, wx + 50, wy - 4, 16, 16);
          }
        },
      });
    }

    // LATE-ERA CIVILIZATION MONUMENTS (Academy, Observatory, Airship Dock, Imperial Citadel, Cosmic Spire!)
    if (built.includes('academy') && sites.academy) {
      const ac = sites.academy;
      const acLvl = 1 + built.filter(id => /^academy_[0-9]+$/.test(id)).length;
      list.push({
        sortY: (ac[1] + 3.2) * TILE,
        draw: () => {
          const ax = Math.round(ac[0] * TILE), ay = Math.round(ac[1] * TILE);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 256, 0, 48, 48, ax, ay, 48, 48);
            bctx.drawImage(IMG.house, 432, 320, 16, 32, ax - 11, ay + 16, 12, 24);
          }
          if (IMG.element.complete && IMG.element.naturalWidth) {
            bctx.drawImage(IMG.element, 64, 144, 32, 32, ax + 46, ay + 18, 24, 24);
          }
          if (IMG.flagBlue.complete && IMG.flagBlue.naturalWidth) {
            const ff = Math.floor(t * 7) % 4;
            bctx.drawImage(IMG.flagBlue, ff * 16, 0, 16, 16, ax + 36, ay - 6, 16, 16);
          }
          // Floating arcane knowledge glyphs above Academy roof
          for (let gi = 0; gi < Math.min(4, acLvl + 1); gi++) {
            const ang = t * 2.2 + gi * 1.6;
            const gx = ax + 24 + Math.cos(ang) * 14;
            const gy = ay - 4 + Math.sin(ang * 1.4) * 4;
            bctx.fillStyle = gi % 2 === 0 ? '#c084fc' : '#38bdf8';
            bctx.fillRect(Math.round(gx), Math.round(gy), 2, 2);
          }
        },
      });
    }

    if (built.includes('observatory') && sites.observatory) {
      const ob = sites.observatory;
      list.push({
        sortY: (ob[1] + 3.2) * TILE,
        draw: () => {
          const ox = Math.round(ob[0] * TILE), oy = Math.round(ob[1] * TILE);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 368, 0, 48, 48, ox, oy, 48, 48);
          }
          if (IMG.towers.complete && IMG.towers.naturalWidth) {
            const bob = Math.round(Math.sin(t * 3.5) * 2);
            bctx.drawImage(IMG.towers, 192, 32, 32, 32, ox + 10, oy - 16 + bob, 28, 28);
          }
          // Shimmering Starlight Telescope Beam scanning the heavens!
          const isDark = state.hour >= 18.5 || state.hour < 6.5 || state.weather === 'aurora';
          if (isDark) {
            bctx.save();
            const sway = Math.sin(t * 0.8) * 18;
            const grad = bctx.createLinearGradient(ox + 24, oy - 6, ox + 64 + sway, oy - 95);
            grad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
            grad.addColorStop(1, 'rgba(192, 132, 252, 0)');
            bctx.fillStyle = grad;
            bctx.beginPath();
            bctx.moveTo(ox + 21, oy - 6);
            bctx.lineTo(ox + 27, oy - 6);
            bctx.lineTo(ox + 76 + sway, oy - 95);
            bctx.lineTo(ox + 48 + sway, oy - 95);
            bctx.closePath();
            bctx.fill();
            bctx.restore();
          }
        },
      });
    }

    if (built.includes('airship_dock') && sites.airship_dock) {
      const ad = sites.airship_dock;
      list.push({
        sortY: (ad[1] + 5.0) * TILE,
        draw: () => {
          const ax = Math.round(ad[0] * TILE), ay = Math.round(ad[1] * TILE);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 256, 96, 48, 80, ax, ay, 48, 80);
          }
          if (IMG.element.complete && IMG.element.naturalWidth) {
            bctx.drawImage(IMG.element, 64, 48, 32, 32, ax - 18, ay + 48, 24, 24);
          }
          if (IMG.flagRed.complete && IMG.flagRed.naturalWidth) {
            const ff = Math.floor(t * 8) % 4;
            bctx.drawImage(IMG.flagRed, ff * 16, 0, 16, 16, ax + 34, ay - 6, 16, 16);
          }
          // Blinking skyship navigation beacon at mast peak
          if (Math.sin(t * 6) > 0) {
            bctx.fillStyle = '#fde047';
            bctx.fillRect(ax + 22, ay - 5, 4, 4);
          }
        },
      });
    }

    if (built.includes('citadel') && sites.citadel) {
      const ct = sites.citadel;
      list.push({
        sortY: (ct[1] + 5.8) * TILE,
        draw: () => {
          const cx = Math.round(ct[0] * TILE), cy = Math.round(ct[1] * TILE);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 400, 112, 64, 96, cx, cy, 64, 88);
            bctx.drawImage(IMG.house, 368, 320, 16, 32, cx - 10, cy + 54, 14, 28);
            bctx.drawImage(IMG.house, 448, 320, 16, 32, cx + 60, cy + 54, 14, 28);
          }
          if (IMG.towers.complete && IMG.towers.naturalWidth) {
            bctx.drawImage(IMG.towers, 192, 0, 32, 32, cx - 18, cy + 28, 28, 28);
            bctx.drawImage(IMG.towers, 192, 0, 32, 32, cx + 54, cy + 28, 28, 28);
          }
          if (IMG.flagYellow.complete && IMG.flagYellow.naturalWidth) {
            const ff = Math.floor(t * 7.5) % 4;
            bctx.drawImage(IMG.flagYellow, ff * 16, 0, 16, 16, cx + 26, cy - 8, 16, 16);
          }
        },
      });
    }

    if (built.includes('astral_spire') && sites.astral_spire) {
      const as = sites.astral_spire;
      list.push({
        sortY: (as[1] + 4.4) * TILE,
        draw: () => {
          const sx = Math.round(as[0] * TILE), sy = Math.round(as[1] * TILE);
          bctx.save();
          // Obsidian & Gold Astral Sanctuary Dais
          bctx.fillStyle = '#1e1b4b';
          bctx.fillRect(sx + 2, sy + 42, 60, 18);
          bctx.strokeStyle = 'rgba(192, 132, 252, 0.7)';
          bctx.strokeRect(sx + 3, sy + 43, 58, 16);

          // Subtle localized crystal halo instead of tall vertical beam
          const halo = bctx.createRadialGradient(sx + 32, sy + 10, 2, sx + 32, sy + 10, 22);
          halo.addColorStop(0, 'rgba(192, 132, 252, 0.30)');
          halo.addColorStop(1, 'rgba(34, 211, 238, 0)');
          bctx.fillStyle = halo;
          bctx.beginPath();
          bctx.arc(sx + 32, sy + 10, 22, 0, Math.PI * 2);
          bctx.fill();

          if (IMG.towers.complete && IMG.towers.naturalWidth) {
            bctx.drawImage(IMG.towers, 288, 0, 32, 32, sx + 16, sy + 20, 32, 32);
            const hover = Math.round(Math.sin(t * 2.8) * 2.0);
            bctx.drawImage(IMG.towers, 288, 32, 32, 32, sx + 16, sy - 8 + hover, 32, 32);
          }
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 48, 240, 32, 32, sx - 6, sy + 32, 22, 22);
            bctx.drawImage(IMG.house, 48, 240, 32, 32, sx + 48, sy + 32, 22, 22);
          }
          bctx.restore();
        },
      });
    }

    // 5B. OPEN-WORLD WILDERNESS FRONTIER LANDMARKS (Ruins, Crystal Cavern, Ranger Camp, Spirit Shrine!)
    const activeQuests = state.active_quests || [];
    if (sites.ruins) {
      const ru = sites.ruins;
      const hasQuest = activeQuests.some(q => q.poi === 'ruins');
      list.push({
        sortY: (ru[1] + 3.1) * TILE,
        draw: () => {
          const rx = Math.round(ru[0] * TILE), ry = Math.round(ru[1] * TILE);
          bctx.save();
          bctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
          bctx.fillRect(rx + 2, ry + 34, 46, 12);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 16, 304, 32, 48, rx + 10, ry, 32, 46);
            bctx.drawImage(IMG.house, 0, 304, 16, 48, rx - 4, ry + 6, 14, 40);
          }
          if (IMG.nature.complete && IMG.nature.naturalWidth) {
            bctx.drawImage(IMG.nature, 96, 160, 16, 16, rx + 38, ry + 32, 13, 13);
          }
          if (hasQuest) {
            const gl = 0.45 + 0.5 * Math.sin(t * 5);
            bctx.fillStyle = `rgba(34, 211, 238, ${gl})`;
            bctx.fillRect(rx + 24, ry + 18, 4, 4);
          }
          bctx.restore();
        },
      });
    }

    if (sites.crystal_cave) {
      const cc = sites.crystal_cave;
      list.push({
        sortY: (cc[1] + 2.8) * TILE,
        draw: () => {
          const cx = Math.round(cc[0] * TILE), cy = Math.round(cc[1] * TILE);
          if (IMG.nature.complete && IMG.nature.naturalWidth) {
            bctx.drawImage(IMG.nature, 112, 224, 32, 32, cx + 8, cy + 4, 34, 34);
            bctx.drawImage(IMG.nature, 16, 224, 16, 16, cx - 2, cy + 20, 16, 16);
            bctx.drawImage(IMG.nature, 32, 224, 16, 16, cx + 34, cy + 18, 16, 16);
            bctx.drawImage(IMG.nature, 0, 224, 16, 16, cx + 10, cy + 26, 15, 15);
            bctx.drawImage(IMG.nature, 48, 224, 16, 16, cx + 25, cy + 27, 15, 15);
          }
          // Twinkling crystal reflection glint
          const gl = Math.floor(t * 4) % 4;
          const gPts = [[4, 24], [40, 22], [16, 30], [31, 31]][gl];
          bctx.fillStyle = '#ffffff';
          bctx.fillRect(cx + gPts[0], cy + gPts[1], 2, 2);
        },
      });
    }

    if (sites.ranger_camp) {
      const rc = sites.ranger_camp;
      list.push({
        sortY: (rc[1] + 3.0) * TILE,
        draw: () => {
          const rx = Math.round(rc[0] * TILE), ry = Math.round(rc[1] * TILE);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 0, 112, 48, 48, rx, ry, 44, 42);
          }
          if (IMG.element.complete && IMG.element.naturalWidth) {
            bctx.drawImage(IMG.element, 64, 48, 32, 32, rx + 36, ry + 18, 22, 22);
          }
          bctx.fillStyle = '#44403c';
          bctx.beginPath();
          bctx.ellipse(rx + 22, ry + 45, 5.5, 3.2, 0, 0, Math.PI * 2);
          bctx.fill();
          if (IMG.fire.complete && IMG.fire.naturalWidth) {
            const ff = Math.floor(t * 11) % 8;
            bctx.drawImage(IMG.fire, ff * 8, 0, 8, 12, rx + 18, ry + 35, 8, 11);
          }
        },
      });
    }

    if (sites.forest_shrine) {
      const fs = sites.forest_shrine;
      list.push({
        sortY: (fs[1] + 2.8) * TILE,
        draw: () => {
          const fx = Math.round(fs[0] * TILE), fy = Math.round(fs[1] * TILE);
          if (IMG.house.complete && IMG.house.naturalWidth) {
            bctx.drawImage(IMG.house, 48, 336, 32, 32, fx + 8, fy + 8, 28, 28);
            bctx.drawImage(IMG.house, 80, 336, 32, 32, fx + 34, fy + 10, 24, 24);
          }
          if (IMG.nature.complete && IMG.nature.naturalWidth) {
            bctx.drawImage(IMG.nature, 0, 160, 16, 16, fx - 2, fy + 22, 14, 14);
            bctx.drawImage(IMG.nature, 48, 160, 16, 16, fx + 54, fy + 22, 14, 14);
          }
        },
      });
    }

    // ACTIVE OPEN-WORLD QUEST MARKERS (Subtle ground ring on map — full details on hover or sidebar!)
    activeQuests.forEach(q => {
      list.push({
        sortY: (q.ty + 0.6) * TILE,
        draw: () => {
          const qx = Math.round(q.tx * TILE), qy = Math.round(q.ty * TILE);
          const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
          bctx.save();
          bctx.strokeStyle = q.elite
            ? `rgba(251, 191, 36, ${0.32 + 0.24 * pulse})`
            : `rgba(52, 211, 153, ${0.28 + 0.22 * pulse})`;
          bctx.lineWidth = 1.2;
          bctx.beginPath();
          bctx.ellipse(qx, qy + 4, 11 + pulse * 2.5, 5 + pulse * 1.0, 0, 0, Math.PI * 2);
          bctx.stroke();

          if (q.steps_done > 0 && q.steps_needed > 1) {
            bctx.strokeStyle = '#fde047';
            bctx.lineWidth = 1.8;
            bctx.beginPath();
            bctx.arc(qx, qy - 10, 7, -Math.PI / 2, -Math.PI / 2 + (q.steps_done / q.steps_needed) * Math.PI * 2);
            bctx.stroke();
          }
          bctx.restore();
        },
      });
    });

    // EPIC COOPERATIVE WORLD BOSS ENCOUNTER — OFFICIAL CC0 PIXEL-BOY & AAA GIANT ANIMATED BOSSES!
    const wb = state.world_boss;
    if (wb && wb.hp > 0) {
      lastBossPos = { x: wb.tx * TILE, y: wb.ty * TILE };
      list.push({
        sortY: (wb.ty + 0.9) * TILE,
        draw: () => {
          const bx = Math.round(wb.tx * TILE), by = Math.round(wb.ty * TILE);
          const pulse = 0.5 + 0.5 * Math.sin(t * 5.0);
          bctx.save();
          bctx.imageSmoothingEnabled = false;

          // Subtle Pixel-Art Boss Raid Arena Aura & Ground Shadow
          bctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
          bctx.beginPath();
          bctx.ellipse(bx, by + 3, 24, 8, 0, 0, Math.PI * 2);
          bctx.fill();
          bctx.strokeStyle = `rgba(251, 113, 133, ${0.48 + 0.38 * pulse})`;
          bctx.lineWidth = 1.6;
          bctx.beginPath();
          bctx.ellipse(bx, by + 3, 28 + pulse * 3, 10 + pulse * 1.5, 0, 0, Math.PI * 2);
          bctx.stroke();

          let barTopY = by - 66;

          if (wb.kind === 'runic_colossus') {
            // OFFICIAL CC0 GiantRedSamurai (6-frame 96x48 Idle + periodic 4-frame 96x96 Sweeping Dual-Katana Slash!)
            const cycle = t % 3.6;
            if (cycle > 2.8 && IMG.samuraiAttack.complete && IMG.samuraiAttack.naturalWidth) {
              const af = Math.min(3, Math.floor(((cycle - 2.8) / 0.8) * 4));
              bctx.drawImage(IMG.samuraiAttack, af * 96, 0, 96, 96, bx - 48, by - 66, 96, 96);
            } else if (IMG.samuraiIdle.complete && IMG.samuraiIdle.naturalWidth) {
              const f = Math.floor(t * 7) % 6;
              bctx.drawImage(IMG.samuraiIdle, f * 96, 0, 96, 48, bx - 48, by - 42, 96, 48);
            }
            barTopY = by - 54;
          } else if (wb.kind === 'astral_phoenix') {
            // OFFICIAL CC0 TenguRed (6-frame 82x82 Winged Idle + periodic 15-frame 82x82 Aerial Wing-Storm Attack!)
            const cycle = t % 4.4;
            if (cycle > 2.6 && IMG.tenguAttack.complete && IMG.tenguAttack.naturalWidth) {
              const af = Math.min(14, Math.floor(((cycle - 2.6) / 1.8) * 15));
              bctx.drawImage(IMG.tenguAttack, af * 82, 0, 82, 82, bx - 41, by - 56, 82, 82);
            } else if (IMG.tenguIdle.complete && IMG.tenguIdle.naturalWidth) {
              const f = Math.floor(t * 7.5) % 6;
              bctx.drawImage(IMG.tenguIdle, f * 82, 0, 82, 82, bx - 41, by - 56, 82, 82);
            }
            barTopY = by - 64;
          } else {
            // OFFICIAL CC0 Articulated Giant Dragon: DragonBlue ('crystal_dragon') or DragonGreen ('abyssal_leviathan')!
            const isGreen = wb.kind === 'abyssal_leviathan';
            const headImg = isGreen ? IMG.dragonGreenHead : IMG.dragonBlueHead;
            const wingImg = isGreen ? IMG.dragonGreenWing : IMG.dragonBlueWing;
            const b1Img = isGreen ? IMG.dragonGreenBody1 : IMG.dragonBlueBody1;
            const b2Img = isGreen ? IMG.dragonGreenBody2 : IMG.dragonBlueBody2;
            const endImg = isGreen ? IMG.dragonGreenEnd : IMG.dragonBlueEnd;

            const hover = Math.sin(t * 3.6) * 3.0;
            const flap = Math.sin(t * 5.6) * 0.20;

            // 1. Tail Spike (29x40) pivoting from cream ball-joint (14, 10) behind lower blue orb (exact Preview.png!)
            if (endImg.complete && endImg.naturalWidth) {
              const tailSway = Math.sin(t * 3.6 - 1.85) * 3.8;
              bctx.save();
              bctx.translate(Math.round(bx - 31 + tailSway), Math.round(by - 3 + hover * 0.4));
              bctx.rotate(1.12);
              bctx.drawImage(endImg, 0, 0, 29, 40, -14, -10, 29, 40);
              bctx.restore();
            }

            // 2. Lower 3 Articulated Serpentine Body Segments (31x27 each) curving up toward the wings
            const lowerSegs = [
              [b2Img, -26, -8, 1.45],
              [b1Img, -19, -15, 1.05],
              [b2Img, -12, -22, 0.65],
            ];
            lowerSegs.forEach(([sImg, ox, oy, lag]) => {
              if (sImg.complete && sImg.naturalWidth) {
                const sx = Math.round(bx + ox + Math.sin(t * 3.6 - lag) * 3.0);
                const sy = Math.round(by + oy + hover * 0.7);
                bctx.drawImage(sImg, 0, 0, 31, 27, sx - 15, sy - 13, 31, 27);
              }
            });

            // 3. Twin Giant 57x57 Articulated Wings pivoting from shoulder ball-joints (7, 46)!
            if (wingImg.complete && wingImg.naturalWidth) {
              [-1, 1].forEach(side => {
                bctx.save();
                bctx.translate(Math.round(bx + side * 8), Math.round(by - 28 + hover));
                bctx.scale(side, 1);
                bctx.rotate(flap);
                bctx.drawImage(wingImg, 0, 0, 57, 57, -7, -46, 57, 57);
                bctx.restore();
              });
            }

            // 4. Upper Cream Shoulder Segment (31x27) in front of wing roots & tucked behind the horned head!
            if (b1Img.complete && b1Img.naturalWidth) {
              const sx = Math.round(bx - 5 + Math.sin(t * 3.6 - 0.3) * 1.8);
              const sy = Math.round(by - 28 + hover * 0.85);
              bctx.drawImage(b1Img, 0, 0, 31, 27, sx - 15, sy - 13, 31, 27);
            }

            // 5. Horned 44x46 Dragon Head in front of shoulders & wings!
            if (headImg.complete && headImg.naturalWidth) {
              bctx.drawImage(
                headImg, 0, 0, 44, 46,
                Math.round(bx - 21 + Math.sin(t * 3.6) * 1.5),
                Math.round(by - 51 + hover),
                44, 46
              );
            }
            barTopY = Math.round(by - 75 + hover * 0.5);
          }

          // Crisp Overhead Pixel Boss HP Bar!
          const barW = 44, barX = bx - 22, barY = barTopY;
          bctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
          bctx.fillRect(barX - 1, barY - 1, barW + 2, 6);
          bctx.fillStyle = '#e11d48';
          bctx.fillRect(barX, barY, Math.round(barW * Math.max(0, wb.hp / Math.max(1, wb.max_hp))), 4);
          bctx.fillStyle = '#fde047';
          bctx.fillRect(barX, barY, Math.round(barW * Math.max(0, wb.hp / Math.max(1, wb.max_hp))), 1.5);
          bctx.restore();
        },
      });
    }

    // WANDERING MERCHANT OX-CARAVAN cruising the Valley Roads once Market is unlocked!
    if (built.includes('market') && layout.tile_nodes?.west && layout.tile_nodes?.hub && layout.tile_nodes?.east) {
      if (caravan.pause > 0) {
        caravan.pause -= dt;
      } else {
        caravan.u += caravan.dir * dt * 0.032;
        if (caravan.u >= 1) { caravan.u = 1; caravan.dir = -1; caravan.pause = 2.5; }
        if (caravan.u <= 0) { caravan.u = 0; caravan.dir = 1; caravan.pause = 2.5; }
        const hubStop = Math.floor(caravan.u * 20);
        if (hubStop === 10 && caravan.lastCoinStep !== 10) {
          caravan.lastCoinStep = 10;
          caravan.pause = 2.2;
          spawnBurst(layout.tile_nodes.hub[0] * TILE, layout.tile_nodes.hub[1] * TILE - 6, 'coin', 4);
        } else if (hubStop !== 10) {
          caravan.lastCoinStep = hubStop;
        }
      }
      const wPt = layout.tile_nodes.west, hPt = layout.tile_nodes.hub, ePt = layout.tile_nodes.east;
      const segU = caravan.u < 0.5 ? caravan.u * 2 : (caravan.u - 0.5) * 2;
      const pA = caravan.u < 0.5 ? wPt : hPt;
      const pB = caravan.u < 0.5 ? hPt : ePt;
      const cxTile = pA[0] + (pB[0] - pA[0]) * segU;
      const cyTile = pA[1] + (pB[1] - pA[1]) * segU + 0.35;
      const facingDir = (pB[0] - pA[0]) * caravan.dir >= 0 ? 1 : -1;
      list.push({
        sortY: cyTile * TILE + 6,
        draw: () => {
          const cpx = Math.round(cxTile * TILE), cpy = Math.round(cyTile * TILE);
          bctx.save();
          // Pack Ox pulling the laden merchant cart
          if (IMG.cow.complete && IMG.cow.naturalWidth) {
            const wf = caravan.pause > 0 ? 0 : (Math.floor(t * 6) % 2);
            bctx.save();
            bctx.translate(cpx + facingDir * 11, cpy - 12);
            bctx.scale(facingDir, 1);
            bctx.drawImage(IMG.cow, wf * 16, 0, 16, 16, -8, 0, 16, 16);
            bctx.restore();
          }
          if (IMG.element.complete && IMG.element.naturalWidth) {
            bctx.drawImage(IMG.element, 32, 48, 32, 32, cpx - 11 - facingDir * 6, cpy - 18, 22, 22);
          }
          if (IMG.chest.complete && IMG.chest.naturalWidth) {
            bctx.drawImage(IMG.chest, 0, 0, 16, 14, cpx - 6 - facingDir * 6, cpy - 17, 11, 10);
          }
          bctx.restore();
        },
      });
    }

    // 6. Frontier Satellite Settlements (East & South Villages + Multi-Level Expansion!)
    const ev = sites.east_village || [49, 6];
    const sv = sites.south_village || [17, 27];
    const eastLevel = 1 + built.filter(id => /^east_village_[0-9]+$/.test(id)).length;
    const southLevel = 1 + built.filter(id => /^south_village_[0-9]+$/.test(id)).length;

    if (built.includes('east_village')) {
      addSprite('house', archAge >= 3 ? 128 : 0, 0, 64, 48, ev[0], ev[1], 48, () => {
        if (archAge >= 3) drawImperialRoofCrest(Math.round(ev[0] * TILE) + 2, Math.round(ev[1] * TILE) + 1, 60, '#facc15', archAge >= 4);
      });
      addSprite('house', 192, 0, 64, 48, ev[0] + 5.5, ev[1], 48, () => {
        if (archAge >= 3) drawImperialRoofCrest(Math.round((ev[0] + 5.5) * TILE) + 2, Math.round(ev[1] * TILE) + 1, 60, '#fde047', archAge >= 4);
      });
      if (eastLevel >= 2) addSprite('house', 256, 0, 48, 48, ev[0] - 4.2, ev[1] + 0.4);
      if (eastLevel >= 3) addSprite('house', archAge >= 3 ? 416 : 192, 0, archAge >= 3 ? 48 : 64, 48, ev[0] + 10.2, ev[1]);
      if (eastLevel >= 4) addSprite('house', 304, 0, 64, 48, ev[0] + 9.5, ev[1] + 7.2);
      if ((eastLevel >= 6 || archAge >= 3) && IMG.flagRed.complete) {
        list.push({
          sortY: (ev[1] + 3.2) * TILE,
          draw: () => bctx.drawImage(IMG.flagRed, (Math.floor(t * 7) % 4) * 16, 0, 16, 16, Math.round((ev[0] + 4.8) * TILE), Math.round(ev[1] * TILE), 16, 16),
        });
      }
    }

    if (built.includes('south_village')) {
      addSprite('house', archAge >= 3 ? 128 : 0, 0, 64, 48, sv[0], sv[1], 48, () => {
        if (archAge >= 3) drawImperialRoofCrest(Math.round(sv[0] * TILE) + 2, Math.round(sv[1] * TILE) + 1, 60, '#facc15', archAge >= 4);
      });
      addSprite('house', 304, 0, 64, 48, sv[0] + 5.5, sv[1], 48, () => {
        if (archAge >= 3) drawImperialRoofCrest(Math.round((sv[0] + 5.5) * TILE) + 2, Math.round(sv[1] * TILE) + 1, 60, '#f59e0b', archAge >= 4);
      });
      if (southLevel >= 2) addSprite('house', 256, 0, 48, 48, sv[0] + 11.2, sv[1] + 0.2);
      if (southLevel >= 3) addSprite('house', archAge >= 3 ? 416 : 192, 0, archAge >= 3 ? 48 : 64, 48, sv[0] + 10.5, sv[1] + 6.8);
      if (southLevel >= 4) addSprite('house', archAge >= 3 ? 128 : 0, 0, 64, 48, sv[0] - 0.5, sv[1] + 6.8);
      if ((southLevel >= 6 || archAge >= 3) && IMG.flagYellow.complete) {
        list.push({
          sortY: (sv[1] + 3.2) * TILE,
          draw: () => bctx.drawImage(IMG.flagYellow, (Math.floor(t * 7) % 4) * 16, 0, 16, 16, Math.round((sv[0] + 4.8) * TILE), Math.round(sv[1] * TILE), 16, 16),
        });
      }
    }

    if (built.includes('east_bakery') && sites.east_bakery) {
      addSprite('house', 256, 0, 48, 48, sites.east_bakery[0], sites.east_bakery[1]);
      addSprite('house', 464, 176, 32, 32, sites.east_bakery[0] + 3.2, sites.east_bakery[1] + 1.4);
    }
    if (built.includes('south_farm') && sites.south_farm) {
      addSprite('element', 240, 0, 16, 16, sites.south_farm[0], sites.south_farm[1]);
      addSprite('element', 0, 48, 32, 32, sites.south_farm[0] + 1.5, sites.south_farm[1] + 0.8);
      addSprite('house', 304, 224, 48, 32, sites.south_farm[0] - 0.5, sites.south_farm[1] + 2.6);
    }
    if (built.includes('east_market') && sites.east_market) {
      addSprite('house', 256, 256, 48, 32, sites.east_market[0], sites.east_market[1]);
      addSprite('house', 304, 256, 48, 32, sites.east_market[0] + 3.2, sites.east_market[1]);
      addSprite('house', 304, 224, 48, 32, sites.east_market[0] + 1.6, sites.east_market[1] + 1.6);
    }
    if (built.includes('south_workshop') && sites.south_workshop) {
      addSprite('house', 304, 0, 64, 48, sites.south_workshop[0], sites.south_workshop[1]);
      addSprite('element', 64, 48, 32, 32, sites.south_workshop[0] + 4.1, sites.south_workshop[1] + 1.6);
      addSprite('nature', 112, 224, 32, 32, sites.south_workshop[0] - 2.0, sites.south_workshop[1] + 1.8);
    }

    if (state.supply_chest && IMG.chest.complete && IMG.chest.naturalWidth) {
      const hub = layout.tile_nodes?.hub || [19.5, 10.8];
      addSprite('chest', 16, 0, 16, 14, hub[0] - 1.4, hub[1] - 0.2, 14);
    }

    // Interactive Clickable Map Discoveries (Chests, Wild Honey, Golden Fish Schools — clean organic pixel sprites!)
    (state.map_bonuses || []).forEach(mb => {
      list.push({
        sortY: (mb.ty + 0.8) * TILE,
        draw: () => {
          const bx = Math.round(mb.tx * TILE), by = Math.round(mb.ty * TILE);
          const bob = Math.round(Math.sin(t * 3.6 + mb.tx) * 1.5);
          bctx.save();
          if (mb.kind === 'meteorite') {
            bctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
            bctx.beginPath();
            bctx.ellipse(bx, by, 11 + Math.sin(t * 7) * 2, 5, 0, 0, Math.PI * 2);
            bctx.stroke();
            if (IMG.towers.complete && IMG.towers.naturalWidth) {
              bctx.drawImage(IMG.towers, 320, 64, 32, 32, bx - 11, by - 18 + bob, 22, 22);
            }
          } else if (mb.kind === 'fish_school' && IMG.foodFish.complete) {
            bctx.strokeStyle = 'rgba(253, 224, 71, 0.75)';
            bctx.beginPath();
            bctx.ellipse(bx, by, 9 + Math.sin(t * 6) * 2, 4.5, 0, 0, Math.PI * 2);
            bctx.stroke();
            bctx.drawImage(IMG.foodFish, 0, 0, 16, 16, bx - 8, by - 12 + bob, 15, 15);
          } else if (mb.kind === 'honey' && IMG.foodHoney.complete) {
            bctx.drawImage(IMG.foodHoney, 0, 0, 16, 16, bx - 8, by - 12 + bob, 16, 16);
          } else if (IMG.chest.complete) {
            bctx.drawImage(IMG.chest, 0, 0, 16, 14, bx - 8, by - 11 + bob, 16, 14);
          }
          // Tiny golden '!' indicator above interactive discovery
          bctx.fillStyle = '#fef08a';
          bctx.fillRect(bx - 1, by - 20 + bob, 2, 5);
          bctx.fillRect(bx - 1, by - 13 + bob, 2, 2);
          bctx.restore();
        },
      });
    });

    // Festival Banquet Table & Colorful Bunting Garlands across Plazas!
    if (state.weather === 'festival') {
      if (IMG.foodOnigiri.complete && sites.table) {
        addSprite('foodOnigiri', 0, 0, 16, 16, tb[0] + 0.2, tb[1] - 0.35, 20);
        addSprite('foodMeat', 0, 0, 16, 16, tb[0] + 1.1, tb[1] - 0.38, 20);
        addSprite('foodHoney', 0, 0, 16, 16, tb[0] + 2.0, tb[1] - 0.35, 20);
      }
      const pr = sites.plaza_rect || [17, 9, 21, 12];
      const garlandSpans = [[[pr[0] - 1.2, pr[1] - 0.8], [pr[2] + 2.2, pr[1] - 0.8]], [[pr[0] - 1.2, pr[3] + 0.8], [pr[2] + 2.2, pr[3] + 0.8]]];
      if (built.includes('east_village') && layout.tile_nodes?.east_village) {
        const evn = layout.tile_nodes.east_village;
        garlandSpans.push([[evn[0] - 3.0, evn[1] - 1.2], [evn[0] + 3.0, evn[1] - 1.2]]);
      }
      if (built.includes('south_village') && layout.tile_nodes?.south_village) {
        const svn = layout.tile_nodes.south_village;
        garlandSpans.push([[svn[0] - 3.0, svn[1] - 1.2], [svn[0] + 3.0, svn[1] - 1.2]]);
      }
      const pennantColors = ['#fb7185', '#fbbf24', '#34d399', '#38bdf8', '#c084fc'];
      garlandSpans.forEach(([p0, p1], gIdx) => {
        list.push({
          sortY: Math.max(p0[1], p1[1]) * TILE + 24,
          draw: () => {
            const x0 = p0[0] * TILE, y0 = p0[1] * TILE - 12;
            const x1 = p1[0] * TILE, y1 = p1[1] * TILE - 12;
            bctx.save();
            // Wooden festival poles
            bctx.fillStyle = '#78350f';
            bctx.fillRect(Math.round(x0 - 1), Math.round(y0), 2, 15);
            bctx.fillRect(Math.round(x1 - 1), Math.round(y1), 2, 15);
            // Swaying string + colorful triangle pennants + glowing lanterns
            const steps = 10;
            bctx.strokeStyle = 'rgba(254, 240, 138, 0.7)';
            bctx.lineWidth = 0.9;
            bctx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const u = i / steps;
              const sag = Math.sin(u * Math.PI) * (5 + Math.sin(t * 3.5 + gIdx) * 1.3);
              const px = x0 + (x1 - x0) * u;
              const py = y0 + (y1 - y0) * u + sag;
              if (i === 0) bctx.moveTo(px, py); else bctx.lineTo(px, py);
            }
            bctx.stroke();
            for (let i = 1; i < steps; i++) {
              const u = i / steps;
              const sag = Math.sin(u * Math.PI) * (5 + Math.sin(t * 3.5 + gIdx) * 1.3);
              const px = Math.round(x0 + (x1 - x0) * u);
              const py = Math.round(y0 + (y1 - y0) * u + sag);
              bctx.fillStyle = pennantColors[(i + gIdx) % pennantColors.length];
              bctx.beginPath();
              bctx.moveTo(px - 3, py);
              bctx.lineTo(px + 3, py);
              bctx.lineTo(px + Math.sin(t * 5 + i) * 1, py + 6);
              bctx.closePath();
              bctx.fill();
              if (i % 2 === 0) {
                bctx.fillStyle = '#fef08a';
                bctx.fillRect(px - 1, py - 1, 2, 2);
              }
            }
            bctx.restore();
          },
        });
      });
    }

    // 7. Roaming Ambient Animals anchored to procedural districts
    animals.forEach(an => {
      if (an.req && !built.includes(an.req)) return;
      const center = layout.tile_nodes?.[an.anchor];
      if (center && !an.inited) {
        an.x = center[0] + an.ox;
        an.y = center[1] + an.oy;
        an.tx = an.x + 0.8;
        an.ty = an.y;
        an.inited = true;
      }
      const cx = center ? center[0] + an.ox : an.x;
      const cy = center ? center[1] + an.oy : an.y;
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
        an.tx = Math.max(2, Math.min(MAP_W - 3, cx + (Math.random() - 0.5) * an.r * 2));
        an.ty = Math.max(2, Math.min(MAP_H - 3, cy + (Math.random() - 0.5) * an.r * 1.4));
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

  function drawToolInHand(act, px, py, dir, swingPhase, t) {
    if (act === 'fish') {
      // Fishing rod + line + bobbing red/white float in water!
      const castX = dir === 2 ? -18 : 18;
      const tipX = dir === 2 ? -12 : 12;
      const bob = Math.sin(t * 6) * 1.5;
      bctx.save();
      bctx.strokeStyle = '#92400e';
      bctx.lineWidth = 1.5;
      bctx.beginPath();
      bctx.moveTo(px + (dir === 2 ? -4 : 4), py - 6);
      bctx.lineTo(px + tipX, py - 15);
      bctx.stroke();
      bctx.strokeStyle = 'rgba(226, 232, 240, 0.75)';
      bctx.lineWidth = 0.8;
      bctx.beginPath();
      bctx.moveTo(px + tipX, py - 15);
      bctx.lineTo(px + castX, py + 2 + bob);
      bctx.stroke();
      bctx.fillStyle = '#ef4444';
      bctx.fillRect(Math.round(px + castX - 1), Math.round(py + 1 + bob), 3, 2);
      bctx.fillStyle = '#f8fafc';
      bctx.fillRect(Math.round(px + castX - 1), Math.round(py + 3 + bob), 3, 1);
      bctx.restore();
      return;
    }

    const toolMap = { chop: 'axeHand', mine: 'pickaxeHand', build: 'hammerHand', farm: 'forkHand' };
    const tImg = IMG[toolMap[act]];
    if (!tImg || !tImg.complete || !tImg.naturalWidth) return;

    const swing = Math.sin(swingPhase * Math.PI);
    let ox = 0, oy = -5, rot = 0, flipX = 1;
    if (dir === 2) {
      ox = -7; oy = -6; flipX = -1; rot = -0.5 + swing * 1.35;
    } else if (dir === 3) {
      ox = 7; oy = -6; rot = -0.5 + swing * 1.35;
    } else if (dir === 1) {
      ox = 5; oy = -10; rot = -0.8 + swing * 1.2;
    } else {
      ox = 5; oy = -3; rot = -0.3 + swing * 1.3;
    }

    bctx.save();
    bctx.translate(Math.round(px + ox), Math.round(py + oy));
    bctx.scale(flipX, 1);
    bctx.rotate(rot);
    bctx.drawImage(tImg, -4, -6);
    bctx.restore();
  }

  function drawNpcSprite(npc, idx, t, dt, layout) {
    const sm = smoothNpcs[npc.npc_id] || {
      x: npc.x * VW,
      y: npc.y * VH,
      dir: npc.facing || 0,
      phase: Math.random() * 4,
      workClock: 0,
      lastStrike: -1,
      moving: false,
      stepSparkle: 0,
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

    if (sm.moving) {
      sm.phase += dt * (npc.boost_ticks > 0 ? 13.0 : 8.8);
      if ((npc.rank_tier || 0) >= 5) {
        sm.stepSparkle += dt;
        if (sm.stepSparkle > 1.2) {
          sm.stepSparkle = 0;
          spawnBurst(sm.x, sm.y - 1, 'gold', 1);
        }
      }
    }
    smoothNpcs[npc.npc_id] = sm;

    const sprKey = (npc.sprite && IMG[npc.sprite]) ? npc.sprite : DEFAULT_SPRITE_ORDER[idx % DEFAULT_SPRITE_ORDER.length];
    const spr = IMG[sprKey];
    const act = npc.current_action;
    const px = Math.round(sm.x);
    const py = Math.round(sm.y);
    const isForeign = (npc.origin_world_id && npc.origin_world_id !== snapshot.world.world_id);

    // Loyal Pet Companion trotting behind high-rank villagers (Nv.25+ / Leyenda)!
    if (npc.pet && IMG[npc.pet] && IMG[npc.pet].complete) {
      const pet = petFollowers[npc.npc_id] || { x: sm.x - 14, y: sm.y + 4, facing: 1, ph: 0 };
      const backX = sm.dir === 2 ? 15 : (sm.dir === 3 ? -15 : -10);
      const backY = sm.dir === 1 ? 12 : (sm.dir === 0 ? -10 : 3);
      const pdx = (sm.x + backX) - pet.x;
      const pdy = (sm.y + backY) - pet.y;
      const pdist = Math.hypot(pdx, pdy);
      if (pdist > 2.0) {
        pet.x += pdx * (1 - Math.exp(-6.5 * dt));
        pet.y += pdy * (1 - Math.exp(-6.5 * dt));
        if (Math.abs(pdx) > 0.5) pet.facing = pdx >= 0 ? 1 : -1;
        pet.ph += dt * 9;
      }
      petFollowers[npc.npc_id] = pet;
      const pf = pdist > 2.5 ? (Math.floor(pet.ph) % 2) : 0;
      bctx.save();
      bctx.translate(Math.round(pet.x), Math.round(pet.y - 11));
      bctx.scale(pet.facing, 1);
      bctx.drawImage(IMG[npc.pet], pf * 16, 0, 16, 16, -7, 0, 13, 13);
      bctx.restore();
    }

    // Foreign visitor cyan halo ring or selection gold ring
    if (isForeign) {
      bctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.ellipse(px, py - 1, 8.5, 4, 0, 0, Math.PI * 2);
      bctx.stroke();
    }
    if (npc.npc_id === selectedNpcId) {
      bctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
      bctx.lineWidth = 1.2;
      bctx.beginPath();
      bctx.ellipse(px, py - 1, 10 + Math.sin(t * 5) * 1, 5, 0, 0, Math.PI * 2);
      bctx.stroke();
    }
    if (npc.celebrate_ticks > 0 && IMG.aura.complete && IMG.aura.naturalWidth) {
      const af = Math.floor(t * 10) % 6;
      bctx.drawImage(IMG.aura, af * 32, 0, 32, 32, px - 16, py - 18, 32, 32);
    }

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

    let col = sm.dir;
    let row = 0;
    let bobY = 0;
    let swingCycle = 0;

    if (npc.celebrate_ticks > 0) {
      col = 1; row = 6;
      bobY = -Math.abs(Math.round(Math.sin(t * 11) * 2.5));
    } else if (npc.working && act === 'sleep') {
      col = 0; row = 6;
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 1.4) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 1.4);
        spawnBurst(px + 4, py - 14, 'zzz', 1);
      }
    } else if (npc.working && act === 'eat') {
      col = 2; row = 6;
      bobY = Math.round(Math.sin(t * 10) * 0.8);
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 2.0) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 2.0);
        const ov = layout?.sites?.oven || [15.2, 3.8];
        spawnSmoke((ov[0] + 0.9) * TILE, (ov[1] - 0.2) * TILE, 0.65);
        spawnBurst(px, py - 15, 'heart', 1);
      }
    } else if (npc.working && (act === 'chat' || act === 'trade')) {
      col = (Math.floor(t * 3.5) % 2 === 0) ? 3 : 0;
      row = col === 3 ? 6 : 0;
      sm.workClock += dt;
      if (act === 'trade' && Math.floor(sm.workClock * 2.2) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 2.2);
        spawnBurst(px, py - 15, 'coin', 1);
        SFX.coin();
      }
    } else if (npc.working && act === 'boss') {
      col = (Math.floor(t * 7) % 2 === 0) ? 3 : sm.dir;
      row = col === 3 ? 6 : 4;
      bobY = -Math.abs(Math.round(Math.sin(t * 11) * 2.0));
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 2.8) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 2.8);
        const wb = snapshot?.state?.world_boss;
        if (wb) {
          heroBolts.push({
            x0: px,
            y0: py - 9,
            x1: wb.tx * TILE + (Math.random() - 0.5) * 10,
            y1: wb.ty * TILE - 18 + (Math.random() - 0.5) * 8,
            t: 0,
            dur: 0.26,
            color: idx % 2 === 0 ? '#38bdf8' : '#fde047',
          });
        }
        SFX.hammer();
      }
    } else if (npc.working && (act === 'quest' || act === 'explore')) {
      col = (Math.floor(t * 3.8) % 2 === 0) ? 3 : 1;
      row = col === 3 ? 6 : 0;
      bobY = Math.round(Math.sin(t * 8) * 1.0);
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 2.2) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 2.2);
        spawnBurst(px, py - 15, act === 'quest' ? 'gold' : 'crop', 2);
      }
    } else if (npc.working && act === 'research') {
      col = (Math.floor(t * 3.0) % 2 === 0) ? 3 : 1;
      row = col === 3 ? 6 : 0;
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 2.0) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 2.0);
        spawnBurst(px, py - 15, 'portal', 2);
      }
    } else if (npc.working && act === 'fish') {
      col = sm.dir;
      row = 0;
      sm.workClock += dt;
      if (Math.floor(sm.workClock * 1.6) !== sm.lastStrike) {
        sm.lastStrike = Math.floor(sm.workClock * 1.6);
        spawnBurst(px + (sm.dir === 2 ? -18 : 18), py + 2, 'portal', 3);
        SFX.splash();
      }
    } else if (npc.working && (act === 'chop' || act === 'mine' || act === 'farm' || act === 'build')) {
      sm.workClock += dt * 3.2;
      const strikeIdx = Math.floor(sm.workClock);
      swingCycle = sm.workClock - strikeIdx;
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
      // Subtle idle breathing / looking around so villagers never look frozen between tasks
      bobY = Math.round(Math.sin(t * 3.4 + idx * 1.9) * 0.6);
      if (Math.sin(t * 1.3 + idx * 2.1) > 0.86) col = (sm.dir + 1) % 4;
    }

    const hasTool = npc.working && (act === 'chop' || act === 'mine' || act === 'farm' || act === 'build' || act === 'fish');
    if (hasTool && sm.dir === 1) drawToolInHand(act, px, py + bobY, sm.dir, swingCycle, t);

    if (spr && spr.complete && spr.naturalWidth) {
      bctx.drawImage(spr, col * 16, row * 16, 16, 16, px - 8, py - 14 + bobY, 16, 16);
    }

    if (hasTool && sm.dir !== 1) drawToolInHand(act, px, py + bobY, sm.dir, swingCycle, t);

    if (npc.working && act === 'eat') {
      const fImg = IMG[FOODS[idx % FOODS.length]];
      if (fImg && fImg.complete && fImg.naturalWidth) {
        bctx.drawImage(fImg, 0, 0, 16, 16, px - 5, py - 4, 11, 11);
      }
    }
    if (npc.working && act === 'fish' && npc.action_progress > 0.68 && IMG.foodFish.complete) {
      const jumpY = Math.round(Math.sin(t * 14) * 3);
      bctx.drawImage(IMG.foodFish, 0, 0, 16, 16, px + (sm.dir === 2 ? -18 : 10), py - 12 + jumpY, 12, 12);
    }

    if (npc.working && (act === 'quest' || act === 'explore' || act === 'boss')) {
      // Glowing Golden Explorer Lantern + Royal Adventurer Buckler Shield (+ Radiant Solar Sword vs Bosses)!
      const ly = py - 7 + Math.round(Math.sin(t * 7) * 1);
      if (act === 'boss') {
        const slashY = py - 12 + Math.round(Math.sin(t * 14) * 3);
        bctx.fillStyle = '#fef08a';
        bctx.fillRect(px + 6, slashY - 5, 2, 9);
        bctx.fillStyle = '#f59e0b';
        bctx.fillRect(px + 5, slashY + 2, 4, 2);
      } else {
        bctx.fillStyle = '#92400e';
        bctx.fillRect(px + 5, ly - 2, 4, 2);
        bctx.fillStyle = '#fde047';
        bctx.fillRect(px + 5, ly, 4, 4);
      }
      if (act === 'quest' || act === 'boss') {
        bctx.fillStyle = act === 'boss' ? '#991b1b' : '#1e3a8a';
        bctx.fillRect(px - 8, py - 8 + bobY, 5, 6);
        bctx.fillStyle = '#facc15';
        bctx.fillRect(px - 7, py - 7 + bobY, 3, 4);
      }
    }

    // RPG Hero Crown on Legendary Villagers (rank_tier >= 4: Leyenda, Campeón Mítico, Arconte Astral)!
    if ((npc.rank_tier || 0) >= 4 && !(npc.working && act === 'sleep')) {
      const cy = py - 17 + bobY;
      bctx.fillStyle = '#78350f';
      bctx.fillRect(px - 4, cy, 8, 4);
      bctx.fillStyle = '#facc15';
      bctx.fillRect(px - 3, cy + 1, 6, 2);
      bctx.fillStyle = '#fef08a';
      bctx.fillRect(px - 3, cy - 1, 1.5, 2);
      bctx.fillRect(px - 0.5, cy - 2, 1.5, 3);
      bctx.fillRect(px + 2, cy - 1, 1.5, 2);
    }

    if (npc.working && act === 'research') {
      // Open glowing pixel Arcane Tome in hands!
      const bookY = py - 5 + Math.round(Math.sin(t * 6) * 1);
      bctx.fillStyle = '#581c87';
      bctx.fillRect(px - 5, bookY, 10, 5);
      bctx.fillStyle = '#fef3c7';
      bctx.fillRect(px - 4, bookY + 1, 3, 3);
      bctx.fillRect(px + 1, bookY + 1, 3, 3);
      bctx.fillStyle = '#38bdf8';
      bctx.fillRect(px - 1, bookY - 2, 2, 2);
    }

    if (npc.working && npc.action_progress > 0) {
      bctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      bctx.fillRect(px - 8, py + 2, 16, 3);
      bctx.fillStyle = act === 'build' ? '#fbbf24' : '#34d399';
      bctx.fillRect(px - 7, py + 3, Math.round(14 * Math.min(1, npc.action_progress)), 1);
    }

    return sm;
  }

  function updateAndDrawPortalTransits(t, dt) {
    portalAnimations = portalAnimations.filter(pa => pa.t < pa.dur);
    portalAnimations.forEach(pa => {
      pa.t += dt;
      const u = Math.min(1, pa.t / pa.dur);
      const px = pa.portalX, py = pa.portalY;

      if (pa.kind === 'depart') {
        // Phase 1 (0..0.65): villager dashes in cyan stardust trail into Stone Portal Archway
        // Phase 2 (0.65..1.0): vertical lightning beam & aura flash!
        if (u < 0.68) {
          const k = u / 0.68;
          const cx = pa.fromX + (px - pa.fromX) * k;
          const cy = pa.fromY + (py - pa.fromY) * k;
          if (Math.random() < 0.65) spawnBurst(cx, cy - 6, 'portal', 2);
          const spr = IMG[pa.sprite] || IMG.villager1;
          if (spr && spr.complete && spr.naturalWidth) {
            const f = Math.floor(t * 16) % 4;
            const dir = Math.abs(px - pa.fromX) > Math.abs(py - pa.fromY) ? (px < pa.fromX ? 2 : 3) : (py < pa.fromY ? 1 : 0);
            bctx.save();
            bctx.globalAlpha = 0.92;
            bctx.drawImage(spr, dir * 16, f * 16, 16, 16, Math.round(cx - 8), Math.round(cy - 14), 16, 16);
            bctx.restore();
          }
        } else {
          const bu = (u - 0.68) / 0.32;
          bctx.save();
          bctx.fillStyle = `rgba(34, 211, 238, ${(1 - bu) * 0.7})`;
          bctx.fillRect(Math.round(px - 6 * (1 - bu)), 0, Math.max(2, Math.round(12 * (1 - bu))), Math.round(py));
          if (IMG.thunder.complete && IMG.thunder.naturalWidth) {
            const tf = Math.min(7, Math.floor(bu * 8));
            bctx.drawImage(IMG.thunder, tf * 20, 0, 20, 28, Math.round(px - 10), Math.round(py - 28), 20, 28);
          }
          bctx.restore();
        }
      } else {
        // Arrival beam striking the Stone Portal Archway!
        const bu = u;
        bctx.save();
        bctx.fillStyle = `rgba(56, 189, 248, ${(1 - bu) * 0.65})`;
        bctx.fillRect(Math.round(px - 7 * (1 - bu)), 0, Math.max(2, Math.round(14 * (1 - bu))), Math.round(py));
        if (IMG.thunder.complete && IMG.thunder.naturalWidth) {
          const tf = Math.min(7, Math.floor(bu * 8));
          bctx.drawImage(IMG.thunder, tf * 20, 0, 20, 28, Math.round(px - 10), Math.round(py - 28), 20, 28);
        }
        bctx.restore();
      }
    });
  }

  function updateAndDrawFX(t, dt, state, layout) {
    updateAndDrawPortalTransits(t, dt);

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

    ringBursts = ringBursts.filter(rb => rb.t < rb.dur);
    ringBursts.forEach(rb => {
      rb.t += dt;
      if (IMG.smokeRing.complete && IMG.smokeRing.naturalWidth) {
        const f = Math.min(5, Math.floor((rb.t / rb.dur) * 6));
        bctx.drawImage(IMG.smokeRing, f * 40, 0, 40, 14, Math.round(rb.x - 20), Math.round(rb.y - 7), 40, 14);
      }
    });

    particles = particles.filter(p => p.life > 0);
    particles.forEach(p => {
      p.life -= dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const al = Math.max(0, Math.min(1, p.life / p.maxLife));
      bctx.save();
      bctx.globalAlpha = al;
      if (p.kind === 'coin') {
        drawPixelGoldCoin(bctx, p.x, p.y, 3.3, t * 9 + p.x * 0.2);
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

    const weather = state.weather || 'sunny';
    const isCherryBiome = snapshot?.world?.biome === 'cherry_blossom';
    const leafImg = (snapshot?.world?.biome === 'golden_autumn' && IMG.leaf.complete) ? IMG.leaf : IMG.leafPink;

    // Ground-level weather details (cloud shadows, puddle splashes, drifting petals) BEFORE lightmap
    if (weather === 'rain') {
      if (IMG.clouds.complete && IMG.clouds.naturalWidth) {
        const cx = ((t * 20) % (VW + 220)) - 140;
        bctx.save();
        bctx.globalAlpha = 0.26;
        bctx.drawImage(IMG.clouds, Math.round(cx), 24, 185, 78);
        bctx.drawImage(IMG.clouds, Math.round((cx + 390) % (VW + 220) - 120), 205, 200, 86);
        bctx.drawImage(IMG.clouds, Math.round((cx + 760) % (VW + 220) - 120), 425, 185, 80);
        bctx.restore();
      }
      rainSplashes.forEach((sp, idx) => {
        sp.t = (sp.t + dt * 9.0) % 3;
        const f = Math.floor(sp.t);
        if (IMG.rainSplash.complete && IMG.rainSplash.naturalWidth) {
          bctx.globalAlpha = 0.9;
          bctx.drawImage(IMG.rainSplash, f * 8, 0, 8, 8, Math.round(sp.x), Math.round(sp.y), 10, 10);
        }
        if (idx % 2 === 0) {
          bctx.strokeStyle = `rgba(186, 230, 253, ${(1 - sp.t / 3) * 0.7})`;
          bctx.lineWidth = 1.1;
          bctx.beginPath();
          bctx.ellipse(sp.x + 4, sp.y + 6, 2 + sp.t * 3.0, 1 + sp.t * 1.4, 0, 0, Math.PI * 2);
          bctx.stroke();
        }
      });
      bctx.globalAlpha = 1;
    } else if (leafImg.complete && leafImg.naturalWidth) {
      const count = weather === 'festival' ? petals.length : (isCherryBiome ? 26 : 12);
      for (let i = 0; i < count; i++) {
        const pt = petals[i];
        const mult = weather === 'festival' ? 1.75 : 1.0;
        pt.x += pt.vx * mult * dt;
        pt.y += pt.vy * mult * dt + Math.sin(t * 2.2 + pt.x * 0.06) * 4 * dt;
        if (pt.x > VW + 10) pt.x = -8;
        if (pt.y > VH + 10) pt.y = -8;
        const f = Math.floor(t * 4.5 + pt.frame) % 6;
        bctx.globalAlpha = pt.a * (weather === 'festival' ? 0.95 : 0.62);
        bctx.drawImage(leafImg, f * 12, 0, 12, 7, Math.round(pt.x), Math.round(pt.y), 10, 6);
      }
      bctx.globalAlpha = 1;
    }

    if (weather !== 'rain' && IMG.clouds.complete && IMG.clouds.naturalWidth) {
      const cx = ((t * 9) % (VW + 180)) - 120;
      bctx.save();
      bctx.globalAlpha = 0.09;
      bctx.drawImage(IMG.clouds, Math.round(cx), 42, 120, 54);
      bctx.drawImage(IMG.clouds, Math.round((cx + 420) % (VW + 180) - 90), 285, 130, 56);
      bctx.restore();
    }

    // Dynamic Day / Sunset / Starry Night / Storm & Festival Twilight Lightmap
    const h = state.hour != null ? state.hour : 12;
    const built = state.unlocked_buildings || [];
    const sites = layout.sites || {};
    let nightAlpha = 0;

    if (weather === 'rain') {
      bctx.fillStyle = 'rgba(12, 32, 64, 0.30)';
      bctx.fillRect(0, 0, VW, VH);
    } else if (weather === 'festival') {
      bctx.fillStyle = 'rgba(88, 28, 135, 0.16)';
      bctx.fillRect(0, 0, VW, VH);
    } else if (weather === 'aurora') {
      bctx.fillStyle = 'rgba(15, 23, 66, 0.28)';
      bctx.fillRect(0, 0, VW, VH);
    }

    if (h >= 18.5 && h < 21.0) {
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
    if (weather === 'rain') nightAlpha = Math.max(nightAlpha, 0.34);
    if (weather === 'festival') nightAlpha = Math.max(nightAlpha, 0.30);
    if (weather === 'aurora') nightAlpha = Math.max(nightAlpha, 0.46);

    if (nightAlpha > 0.03) {
      lctx.clearRect(0, 0, VW, VH);
      lctx.fillStyle = `rgba(12, 20, 42, ${nightAlpha})`;
      lctx.fillRect(0, 0, VW, VH);

      const punchLight = (lx, ly, r, warmAlpha = 0.24, rgb = '253, 224, 71') => {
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

        const wg = bctx.createRadialGradient(lx, ly, 2, lx, ly, r * 0.85);
        wg.addColorStop(0, `rgba(${rgb}, ${warmAlpha * (nightAlpha / 0.56)})`);
        wg.addColorStop(1, `rgba(${rgb}, 0)`);
        bctx.fillStyle = wg;
        bctx.beginPath();
        bctx.arc(lx, ly, r * 0.85, 0, Math.PI * 2);
        bctx.fill();
      };

      const flicker = Math.sin(t * 9) * 2;
      const h1 = sites.house1 || [11, 3];
      const ov = sites.oven || [15.2, 3.8];
      const cf = sites.campfire || [19.5, 10.3];
      punchLight((h1[0] + 2.0) * TILE, (h1[1] + 2.1) * TILE, 44);
      punchLight((ov[0] + 0.9) * TILE, (ov[1] + 1.1) * TILE, 28 + flicker * 0.5);
      punchLight(cf[0] * TILE, cf[1] * TILE, 50 + flicker, 0.28, getArchAge(state.era?.tier || 1) >= 3 ? '186, 230, 253' : '253, 224, 71');
      if (tradeShip.active) punchLight(tradeShip.px, tradeShip.py - 2, 34, 0.26);

      if (sites.portal) punchLight((sites.portal[0] + 1.5) * TILE, (sites.portal[1] + 1.8) * TILE, 42, 0.30, '56, 189, 248');
      if (built.includes('house2') && sites.house2) punchLight((sites.house2[0] + 2.0) * TILE, (sites.house2[1] + 2.1) * TILE, 44);
      if (built.includes('market') && sites.market) punchLight((sites.market[0] + 3.0) * TILE, (sites.market[1] + 1.4) * TILE, 38);
      if (built.includes('windmill') && sites.windmill) punchLight((sites.windmill[0] + 1.5) * TILE, (sites.windmill[1] + 2.5) * TILE, 34);
      if (built.includes('tower') && sites.tower) punchLight((sites.tower[0] + 1.5) * TILE, (sites.tower[1] + 0.4) * TILE, 42, 0.28);
      if (built.includes('torii') && sites.torii) punchLight((sites.torii[0] + 1.5) * TILE, (sites.torii[1] + 1.0) * TILE, 34);
      if (built.includes('wonder') && sites.wonder) punchLight((sites.wonder[0] + 2.0) * TILE, (sites.wonder[1] + 1.2) * TILE, 68, 0.36);
      if (built.includes('academy') && sites.academy) punchLight((sites.academy[0] + 1.5) * TILE, (sites.academy[1] + 1.8) * TILE, 46, 0.28, '192, 132, 252');
      if (built.includes('observatory') && sites.observatory) punchLight((sites.observatory[0] + 1.5) * TILE, (sites.observatory[1] + 1.0) * TILE, 48, 0.30, '56, 189, 248');
      if (built.includes('airship_dock') && sites.airship_dock) punchLight((sites.airship_dock[0] + 1.5) * TILE, (sites.airship_dock[1] + 1.0) * TILE, 44);
      if (built.includes('citadel') && sites.citadel) punchLight((sites.citadel[0] + 2.0) * TILE, (sites.citadel[1] + 2.5) * TILE, 62, 0.34);
      if (built.includes('astral_spire') && sites.astral_spire) punchLight((sites.astral_spire[0] + 2.0) * TILE, (sites.astral_spire[1] + 1.5) * TILE, 72, 0.38, '192, 132, 252');
      if (sites.ranger_camp) punchLight((sites.ranger_camp[0] + 1.4) * TILE, (sites.ranger_camp[1] + 2.6) * TILE, 38, 0.28);
      if (sites.crystal_cave) punchLight((sites.crystal_cave[0] + 1.5) * TILE, (sites.crystal_cave[1] + 1.5) * TILE, 36, 0.24, '192, 132, 252');
      if (sites.forest_shrine) punchLight((sites.forest_shrine[0] + 1.5) * TILE, (sites.forest_shrine[1] + 1.5) * TILE, 32, 0.22, '52, 211, 153');
      (state.active_quests || []).forEach(q => punchLight(q.tx * TILE, q.ty * TILE, 42, 0.28, q.elite ? '253, 224, 71' : '52, 211, 153'));
      if (state.world_boss && state.world_boss.hp > 0) {
        punchLight(state.world_boss.tx * TILE, state.world_boss.ty * TILE - 10, 62, 0.36, '251, 113, 133');
      }
      if (built.includes('east_village') && sites.east_village) punchLight((sites.east_village[0] + 3.0) * TILE, (sites.east_village[1] + 2.5) * TILE, 58);
      if (built.includes('south_village') && sites.south_village) punchLight((sites.south_village[0] + 3.0) * TILE, (sites.south_village[1] + 2.5) * TILE, 58);
      if (built.includes('workshop') && sites.workshop) {
        punchLight((sites.workshop[0] + 2.0) * TILE, (sites.workshop[1] + 2.2) * TILE, 42);
        getLanternPositions(layout, built).forEach(([ltx, lty]) => punchLight((ltx + 0.5) * TILE, (lty + 0.4) * TILE, 32, 0.22));
      }

      bctx.drawImage(lightBuf, 0, 0);

      fireflies.forEach(ff => {
        ff.x += Math.cos(t * 0.9 + ff.ph) * ff.sp * dt;
        ff.y += Math.sin(t * 1.2 + ff.ph) * ff.sp * dt;
        const glow = 0.4 + 0.6 * Math.sin(t * 4.5 + ff.ph);
        bctx.fillStyle = `rgba(190, 242, 100, ${glow * (nightAlpha / 0.56)})`;
        bctx.fillRect(Math.round(ff.x), Math.round(ff.y), 2, 2);
      });
    }

    // HIGH-CONTRAST SKY FX LAYER (rendered ABOVE lightBuf so rain streaks, lightning, sky lanterns & fireworks glow vividly!)
    if (weather === 'rain') {
      // Concentric raindrop rings directly on the surface of lakes & rivers!
      const wrects = layout.water_rects || [];
      if (wrects.length) {
        for (let i = 0; i < 16; i++) {
          const r = wrects[i % wrects.length];
          const phase = (t * 1.9 + i * 0.41) % 1;
          const rx = ((r[0] + r[2]) * 0.5 + Math.sin(i * 3.7) * Math.max(0.5, (r[2] - r[0]) * 0.35)) * TILE;
          const ry = ((r[1] + r[3]) * 0.5 + Math.cos(i * 2.3) * Math.max(0.5, (r[3] - r[1]) * 0.35)) * TILE;
          bctx.strokeStyle = `rgba(224, 242, 254, ${(1 - phase) * 0.65})`;
          bctx.lineWidth = 1.0;
          bctx.beginPath();
          bctx.ellipse(rx, ry, 2 + phase * 9, 1 + phase * 4.5, 0, 0, Math.PI * 2);
          bctx.stroke();
        }
      }
      const gust = Math.sin(t * 1.5) * 0.09;
      raindrops.forEach(rd => {
        rd.x -= rd.speed * (0.36 + gust) * dt;
        rd.y += rd.speed * dt;
        if (rd.y > VH + 18) { rd.y = -18; rd.x = Math.random() * (VW + 150); }
        if (rd.x < -24) rd.x += VW + 130;
        const len = rd.fg ? 19 : 11;
        const dx = rd.fg ? -7 : -4;
        bctx.strokeStyle = rd.fg ? 'rgba(224, 242, 254, 0.88)' : 'rgba(148, 196, 232, 0.48)';
        bctx.lineWidth = rd.fg ? 1.5 : 1.0;
        bctx.beginPath();
        bctx.moveTo(Math.round(rd.x), Math.round(rd.y));
        bctx.lineTo(Math.round(rd.x + dx), Math.round(rd.y + len));
        bctx.stroke();
      });

      nextThunderAt -= dt;
      if (nextThunderAt <= 0) {
        nextThunderAt = 5.5 + Math.random() * 5.0;
        lightningFlash = 0.38;
        const qPos = layout.sites?.tower || layout.sites?.quarry || [32, 6];
        lightningBolt = { x: (qPos[0] + 1.5) * TILE, y: (qPos[1] + 1.2) * TILE, t: 0, dur: 0.45 };
        SFX.thunder();
      }
      if (lightningBolt) {
        lightningBolt.t += dt;
        if (lightningBolt.t < lightningBolt.dur && IMG.thunder.complete && IMG.thunder.naturalWidth) {
          const tf = Math.min(7, Math.floor((lightningBolt.t / lightningBolt.dur) * 8));
          bctx.drawImage(IMG.thunder, tf * 20, 0, 20, 28, Math.round(lightningBolt.x - 16), Math.round(lightningBolt.y - 36), 32, 44);
        } else if (lightningBolt.t >= lightningBolt.dur) {
          lightningBolt = null;
        }
      }
    }

    if (lightningFlash > 0.01) {
      bctx.fillStyle = `rgba(224, 242, 254, ${lightningFlash})`;
      bctx.fillRect(0, 0, VW, VH);
      lightningFlash *= Math.exp(-7.0 * dt);
    }

    if (weather === 'festival') {
      // Fluttering festive confetti ribbons across the whole sky!
      const confettiPalette = ['#fb7185', '#fbbf24', '#34d399', '#38bdf8', '#e879f9'];
      for (let i = 0; i < 36; i++) {
        const cx = ((i * 97 + t * (16 + (i % 5) * 4) + Math.sin(t * 2.4 + i) * 18) % VW + VW) % VW;
        const cy = ((i * 61 + t * (24 + (i % 4) * 5)) % VH);
        bctx.fillStyle = confettiPalette[i % confettiPalette.length];
        bctx.fillRect(Math.round(cx), Math.round(cy), (i + Math.floor(t * 6)) % 2 ? 3 : 2, 2);
      }

      const spawnRate = fireworks.length < 3 ? 7.5 : 3.2;
      if (Math.random() < dt * spawnRate) {
        const palette = ['#fb7185', '#fbbf24', '#22d3ee', '#34d399', '#e879f9', '#fde047'];
        const lx = 110 + Math.random() * (VW - 220);
        const ly = 210 + Math.random() * (VH - 270);
        fireworks.push({
          x: lx,
          y: ly,
          targetY: Math.max(58, ly - 110 - Math.random() * 75),
          vy: -220 - Math.random() * 55,
          vx: (Math.random() - 0.5) * 30,
          color: palette[Math.floor(Math.random() * palette.length)],
          exploded: false,
          flash: 0,
          sparks: [],
        });
      }
      if (Math.random() < dt * 2.6 && skyLanterns.length < 24) {
        skyLanterns.push({
          x: 50 + Math.random() * (VW - 100),
          y: VH - 14,
          vy: -22 - Math.random() * 14,
          ph: Math.random() * 6.28,
          life: 1.0,
        });
      }
    }

    skyLanterns = skyLanterns.filter(sl => sl.y > -20 && sl.life > 0.05);
    skyLanterns.forEach(sl => {
      sl.y += sl.vy * dt;
      sl.x += Math.sin(t * 1.6 + sl.ph) * 9 * dt;
      if (weather !== 'festival') sl.life -= dt * 0.4;
      bctx.save();
      bctx.globalAlpha = Math.min(1, sl.life);
      const rg = bctx.createRadialGradient(sl.x, sl.y, 1, sl.x, sl.y, 13);
      rg.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      rg.addColorStop(0.45, 'rgba(251, 146, 60, 0.45)');
      rg.addColorStop(1, 'rgba(251, 146, 60, 0)');
      bctx.fillStyle = rg;
      bctx.beginPath();
      bctx.arc(sl.x, sl.y, 13, 0, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = '#ea580c';
      bctx.fillRect(Math.round(sl.x - 3), Math.round(sl.y - 4), 6, 7);
      bctx.fillStyle = '#fef08a';
      bctx.fillRect(Math.round(sl.x - 2), Math.round(sl.y - 2.5), 4, 4);
      bctx.restore();
    });

    fireworks = fireworks.filter(fw => !fw.exploded || fw.sparks.length > 0);
    fireworks.forEach(fw => {
      if (!fw.exploded) {
        fw.x += fw.vx * dt;
        fw.y += fw.vy * dt;
        bctx.fillStyle = '#fef08a';
        bctx.fillRect(Math.round(fw.x - 1.5), Math.round(fw.y - 1.5), 3, 5);
        bctx.fillStyle = 'rgba(251, 191, 36, 0.45)';
        bctx.fillRect(Math.round(fw.x - 1), Math.round(fw.y + 4), 2, 7);
        if (fw.y <= fw.targetY) {
          fw.exploded = true;
          fw.flash = 1.0;
          SFX.firework();
          const count = 30;
          for (let i = 0; i < count; i++) {
            const inner = i % 3 === 0;
            const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.1;
            const spd = inner ? (28 + Math.random() * 20) : (58 + Math.random() * 46);
            fw.sparks.push({
              x: fw.x,
              y: fw.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              life: 0.95 + Math.random() * 0.35,
              maxLife: 1.25,
              color: inner ? '#fef08a' : fw.color,
            });
          }
        }
      } else {
        if (fw.flash > 0.04) {
          bctx.save();
          const bg = bctx.createRadialGradient(fw.x, fw.y, 2, fw.x, fw.y, 44);
          bg.addColorStop(0, `rgba(255, 255, 255, ${fw.flash * 0.65})`);
          bg.addColorStop(0.4, `rgba(253, 224, 71, ${fw.flash * 0.25})`);
          bg.addColorStop(1, 'rgba(253, 224, 71, 0)');
          bctx.fillStyle = bg;
          bctx.beginPath();
          bctx.arc(fw.x, fw.y, 44, 0, Math.PI * 2);
          bctx.fill();
          bctx.restore();
          fw.flash *= Math.exp(-6.5 * dt);
        }
        fw.sparks = fw.sparks.filter(sp => sp.life > 0);
        fw.sparks.forEach(sp => {
          sp.life -= dt;
          sp.vy += 36 * dt;
          sp.vx *= (1 - 0.85 * dt);
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          const al = Math.max(0, sp.life / sp.maxLife);
          bctx.save();
          bctx.globalAlpha = al;
          bctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
          bctx.fillRect(Math.round(sp.x - 2), Math.round(sp.y - 2), 5, 5);
          bctx.fillStyle = sp.color;
          bctx.fillRect(Math.round(sp.x - 1.5), Math.round(sp.y - 1.5), 3.5, 3.5);
          bctx.globalAlpha = al * 0.45;
          bctx.fillRect(Math.round(sp.x - sp.vx * 0.045), Math.round(sp.y - sp.vy * 0.045), 2.5, 2.5);
          bctx.restore();
        });
      }
    });

    // CRUISING ROYAL PIXEL-ART SKYSHIP (calm: at most 1 leisurely dirigible high in the sky!)
    const techs = state.unlocked_techs || [];
    const eraTier = state.era?.tier || 1;
    const shipCount = (built.includes('airship_dock') || techs.includes('imperial_airships') || eraTier >= 6) ? 1 : 0;
    for (let si = 0; si < shipCount; si++) {
      const sh = airships[si];
      sh.x += sh.dir * sh.spd * dt;
      if (sh.dir > 0 && sh.x > VW + 90) sh.x = -90;
      if (sh.dir < 0 && sh.x < -90) sh.x = VW + 90;
      const bobY = Math.sin(t * 1.4 + si * 2.4) * 2.5;
      const sx = Math.round(sh.x);
      const sy = Math.round(sh.y + bobY);

      sh.puffTimer -= dt;
      if (sh.puffTimer <= 0) {
        sh.puffTimer = 0.95;
        spawnSmoke(sx - sh.dir * 26, sy + 5, 0.34);
      }

      bctx.save();
      // 1. Soft gliding ground shadow 34px below to convey majestic altitude!
      bctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
      bctx.beginPath();
      bctx.ellipse(sx, sy + 36, 24, 7, 0, 0, Math.PI * 2);
      bctx.fill();

      // 2. Warm night/aurora searchlight sweeping gently below the gondola!
      if (nightAlpha > 0.2) {
        const lg = bctx.createLinearGradient(sx + sh.dir * 8, sy + 13, sx + sh.dir * 28, sy + 42);
        lg.addColorStop(0, 'rgba(254, 240, 138, 0.32)');
        lg.addColorStop(1, 'rgba(254, 240, 138, 0)');
        bctx.fillStyle = lg;
        bctx.beginPath();
        bctx.moveTo(sx + sh.dir * 6, sy + 13);
        bctx.lineTo(sx + sh.dir * 34, sy + 42);
        bctx.lineTo(sx + sh.dir * 12, sy + 42);
        bctx.closePath();
        bctx.fill();
      }

      bctx.translate(sx, sy);
      bctx.scale(sh.dir, 1);

      // Tail stabilizer fins
      bctx.fillStyle = sh.palette[2];
      bctx.fillRect(-26, -7, 8, 14);
      bctx.fillStyle = sh.palette[1];
      bctx.fillRect(-25, -5, 5, 3);
      bctx.fillRect(-25, 2, 5, 3);

      // Striped Dirigible Balloon Envelope (crisp 16-bit pixel shading)
      bctx.fillStyle = '#0f172a';
      bctx.beginPath();
      bctx.ellipse(0, 0, 24, 10, 0, 0, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = sh.palette[0];
      bctx.beginPath();
      bctx.ellipse(0, 0, 22.5, 8.6, 0, 0, Math.PI * 2);
      bctx.fill();
      // Gold/Silver equatorial band & vertical ribs
      bctx.fillStyle = sh.palette[1];
      bctx.fillRect(-19, -2, 38, 3);
      bctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      bctx.fillRect(-13, -6, 26, 2);
      [-10, 0, 10].forEach(rx => {
        bctx.fillStyle = sh.palette[2];
        bctx.fillRect(rx, -8, 1.5, 16);
      });

      // Rigging cables & wooden passenger gondola with glowing windows
      bctx.fillStyle = '#cbd5e1';
      bctx.fillRect(-9, 8, 1, 5);
      bctx.fillRect(8, 8, 1, 5);
      bctx.fillStyle = '#78350f';
      bctx.fillRect(-11, 12, 22, 6);
      bctx.fillStyle = '#451a03';
      bctx.fillRect(-12, 11, 24, 2);
      bctx.fillStyle = '#fef08a';
      [-7, -2, 3, 7].forEach(wx => bctx.fillRect(wx, 14, 2, 2));

      // Spinning rear pixel propeller!
      const propH = Math.floor(t * 24) % 2 === 0 ? 7 : 3;
      bctx.fillStyle = '#e2e8f0';
      bctx.fillRect(-14, 15 - Math.floor(propH / 2), 2, propH);
      bctx.restore();
    }

    // AURORA BOREALIS CURTAINS, STARFIELD & BLAZING METEOR SHOWER (🌌 weather === 'aurora')
    if (weather === 'aurora') {
      // Twinkling cosmos starfield
      cosmosStars.forEach(st => {
        const tw = 0.35 + 0.65 * Math.sin(t * 3.2 + st.ph);
        bctx.fillStyle = st.big ? `rgba(254, 240, 138, ${tw * 0.9})` : `rgba(224, 242, 254, ${tw * 0.75})`;
        const sz = st.big ? 2 : 1.5;
        bctx.fillRect(st.x, st.y, sz, sz);
      });

      // Flowing Multi-Band Northern Lights (Aurora Borealis Curtains)
      const auroraColors = [
        ['52, 211, 153', 0.22, 0.011, 18, 115],
        ['34, 211, 238', 0.19, 0.014, 42, 130],
        ['192, 132, 252', 0.18, 0.009, 8, 95],
      ];
      bctx.save();
      auroraColors.forEach(([rgb, alpha, freq, baseY, height], bIdx) => {
        for (let x = 0; x < VW; x += 12) {
          const wave = Math.sin(x * freq + t * (1.2 + bIdx * 0.35)) * 22 + Math.cos(x * 0.025 - t * 0.9) * 10;
          const topY = baseY + wave;
          const ag = bctx.createLinearGradient(x, topY, x, topY + height);
          ag.addColorStop(0, `rgba(${rgb}, 0)`);
          ag.addColorStop(0.35, `rgba(${rgb}, ${alpha * (0.7 + 0.3 * Math.sin(t * 2 + x * 0.02))})`);
          ag.addColorStop(1, `rgba(${rgb}, 0)`);
          bctx.fillStyle = ag;
          bctx.fillRect(x, topY, 13, height);
        }
      });

      // Subtle emerald-cyan aurora shimmer reflected on lakes & rivers!
      (layout.water_rects || []).forEach((r, wi) => {
        const wx = r[0] * TILE, wy = r[1] * TILE;
        const ww = (r[2] - r[0] + 1) * TILE, wh = (r[3] - r[1] + 1) * TILE;
        bctx.fillStyle = wi % 2 === 0 ? 'rgba(52, 211, 153, 0.10)' : 'rgba(168, 85, 247, 0.09)';
        bctx.fillRect(wx, wy, ww, wh);
      });
      bctx.restore();

      // Spawn diagonal Shooting Stars / Meteors!
      if (Math.random() < dt * 3.4 && meteors.length < 7) {
        meteors.push({
          x: 160 + Math.random() * (VW - 120),
          y: -10 + Math.random() * 140,
          vx: -290 - Math.random() * 130,
          vy: 155 + Math.random() * 85,
          life: 0.75 + Math.random() * 0.35,
          maxLife: 1.05,
          color: Math.random() < 0.5 ? '#67e8f9' : '#fde047',
        });
      }
    }

    meteors = meteors.filter(m => m.life > 0);
    meteors.forEach(m => {
      m.life -= dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      const al = Math.max(0, m.life / m.maxLife);
      bctx.save();
      const mg = bctx.createLinearGradient(m.x, m.y, m.x - m.vx * 0.14, m.y - m.vy * 0.14);
      mg.addColorStop(0, `rgba(255, 255, 255, ${al})`);
      mg.addColorStop(0.4, m.color === '#fde047' ? `rgba(253, 224, 71, ${al * 0.75})` : `rgba(34, 211, 238, ${al * 0.75})`);
      mg.addColorStop(1, 'rgba(34, 211, 238, 0)');
      bctx.strokeStyle = mg;
      bctx.lineWidth = 2.2;
      bctx.beginPath();
      bctx.moveTo(m.x, m.y);
      bctx.lineTo(m.x - m.vx * 0.14, m.y - m.vy * 0.14);
      bctx.stroke();
      bctx.fillStyle = '#ffffff';
      bctx.fillRect(Math.round(m.x - 1.5), Math.round(m.y - 1.5), 3, 3);
      bctx.restore();
    });

    // SOARING DAYTIME BIRD FLOCKS & DAWN WATERFALL MIST (Open-World Atmosphere!)
    if (weather !== 'rain' && h >= 6.0 && h <= 19.5) {
      birdFlocks.forEach(bf => {
        bf.x += bf.vx * dt;
        bf.y += bf.vy * dt;
        if (bf.x > VW + 50) { bf.x = -40; bf.y = 55 + Math.random() * (VH - 150); }
        if (bf.y < 35 || bf.y > VH - 55) bf.vy *= -1;
        for (let bi = 0; bi < 3; bi++) {
          const bx = Math.round(bf.x - bi * 9);
          const by = Math.round(bf.y + (bi === 1 ? -6 : bi * 4));
          const wing = Math.sin(t * 9.5 + bf.ph + bi) > 0 ? -2 : 1;
          // Tiny soft bird shadow on meadow below
          bctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
          bctx.fillRect(bx - 2, by + 26, 4, 2);
          // Crisp pixel bird V-wings
          bctx.fillStyle = '#f8fafc';
          bctx.fillRect(bx - 2, by + wing, 2, 1.5);
          bctx.fillRect(bx + 1, by + wing, 2, 1.5);
          bctx.fillStyle = '#475569';
          bctx.fillRect(bx - 0.5, by, 2, 1.5);
        }
      });
    }
    if (h >= 5.2 && h <= 9.2 && sites.waterfall) {
      const wfx = (sites.waterfall[0] + 1.5) * TILE;
      const wfy = (sites.waterfall[1] + 2.8) * TILE;
      for (let mi = 0; mi < 3; mi++) {
        const mx = wfx + Math.sin(t * 0.7 + mi * 2.1) * 18;
        const my = wfy + Math.cos(t * 0.5 + mi) * 5;
        bctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
        bctx.beginPath();
        bctx.ellipse(mx, my, 16, 6, 0, 0, Math.PI * 2);
        bctx.fill();
      }
    }

    // HERO ARCANE & SOLAR COMBAT PROJECTILES flying into Epic World Bosses!
    heroBolts = heroBolts.filter(hb => hb.t < hb.dur);
    heroBolts.forEach(hb => {
      hb.t += dt;
      const u = Math.min(1, hb.t / hb.dur);
      const bx = hb.x0 + (hb.x1 - hb.x0) * u;
      const by = hb.y0 + (hb.y1 - hb.y0) * u - Math.sin(u * Math.PI) * 11;
      bctx.save();
      bctx.strokeStyle = hb.color;
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.moveTo(bx, by);
      bctx.lineTo(bx - (hb.x1 - hb.x0) * 0.16, by - (hb.y1 - hb.y0) * 0.16);
      bctx.stroke();
      bctx.fillStyle = '#ffffff';
      bctx.fillRect(Math.round(bx - 1.5), Math.round(by - 1.5), 3.5, 3.5);
      bctx.restore();
      if (hb.t >= hb.dur) {
        spawnBurst(hb.x1, hb.y1, 'spark', 6);
        cam.shake = Math.max(cam.shake, 1.8);
      }
    });

    // CELESTIAL SOLAR MIRACLE BEAM descending upon the Central Plaza!
    if (state.miracle_active && miracleAnim < 0.4) miracleAnim = 1.6;
    if (miracleAnim > 0) {
      miracleAnim = Math.max(0, miracleAnim - dt);
      const al = Math.min(1, miracleAnim / 1.1);
      const hubPt = layout.tile_nodes?.hub || [19.5, 10.8];
      const mx = hubPt[0] * TILE, my = hubPt[1] * TILE;
      bctx.save();
      const pil = bctx.createLinearGradient(mx, my + 8, mx, 0);
      pil.addColorStop(0, `rgba(254, 240, 138, ${0.55 * al})`);
      pil.addColorStop(0.5, `rgba(250, 204, 21, ${0.28 * al})`);
      pil.addColorStop(1, 'rgba(250, 204, 21, 0)');
      bctx.fillStyle = pil;
      bctx.fillRect(mx - 24 * al, 0, 48 * al, my + 10);
      bctx.strokeStyle = `rgba(254, 240, 138, ${0.8 * al})`;
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.ellipse(mx, my + 2, 34 * (1.7 - al * 0.7), 14 * (1.7 - al * 0.7), 0, 0, Math.PI * 2);
      bctx.stroke();
      bctx.restore();
    }

    // CIVILIZATION VI GOLDEN AGE CREPUSCULAR SUNBEAMS (only during active temporary Golden Age!)
    if (state.golden_age?.active) {
      bctx.save();
      for (let bi = 0; bi < 3; bi++) {
        const bx0 = 120 + bi * 340 + Math.sin(t * 0.3 + bi) * 28;
        const beamG = bctx.createLinearGradient(bx0, 0, bx0 + 170, VH * 0.72);
        beamG.addColorStop(0, 'rgba(254, 240, 138, 0.10)');
        beamG.addColorStop(0.55, 'rgba(251, 191, 36, 0.04)');
        beamG.addColorStop(1, 'rgba(251, 191, 36, 0)');
        bctx.fillStyle = beamG;
        bctx.beginPath();
        bctx.moveTo(bx0 - 34, 0);
        bctx.lineTo(bx0 + 36, 0);
        bctx.lineTo(bx0 + 215, VH * 0.75);
        bctx.lineTo(bx0 + 110, VH * 0.75);
        bctx.closePath();
        bctx.fill();
      }
      for (let gi = 0; gi < 8; gi++) {
        const gx = ((gi * 157 + Math.sin(t * 0.7 + gi) * 22) % VW + VW) % VW;
        const gy = ((VH - ((t * 13 + gi * 67) % VH)) + VH) % VH;
        bctx.fillStyle = 'rgba(253, 224, 71, 0.65)';
        bctx.fillRect(Math.round(gx), Math.round(gy), 2, 2);
      }
      bctx.restore();
    }
  }

  function drawMinimap(rect, layout) {
    if (!mctx || !minimapOpen || !snapshot || !layout) return;
    const mw = miniCanvas.width, mh = miniCanvas.height;
    mctx.imageSmoothingEnabled = false;
    mctx.clearRect(0, 0, mw, mh);
    mctx.drawImage(terrainBuf, 0, 0, mw, mh);

    const sx = mw / VW, sy = mh / VH;
    // Portal beacon & Active Open-World Quest beacons on minimap!
    if (layout.tile_nodes?.portal) {
      mctx.fillStyle = '#22d3ee';
      mctx.fillRect(Math.round(layout.tile_nodes.portal[0] * TILE * sx) - 2, Math.round(layout.tile_nodes.portal[1] * TILE * sy) - 2, 4, 4);
    }
    const pulseMini = 0.5 + 0.5 * Math.sin(performance.now() * 0.007);
    if (snapshot.state?.world_boss && snapshot.state.world_boss.hp > 0) {
      const bmx = Math.round(snapshot.state.world_boss.tx * TILE * sx);
      const bmy = Math.round(snapshot.state.world_boss.ty * TILE * sy);
      mctx.strokeStyle = `rgba(244, 63, 94, ${0.6 + 0.4 * pulseMini})`;
      mctx.lineWidth = 1.5;
      mctx.beginPath();
      mctx.arc(bmx, bmy, 4.5 + pulseMini * 2.5, 0, Math.PI * 2);
      mctx.stroke();
      mctx.fillStyle = '#fb7185';
      mctx.fillRect(bmx - 2, bmy - 2, 4, 4);
    }
    (snapshot.state?.active_quests || []).forEach(q => {
      const qmx = Math.round(q.tx * TILE * sx);
      const qmy = Math.round(q.ty * TILE * sy);
      mctx.strokeStyle = q.elite ? `rgba(251, 191, 36, ${0.5 + 0.5 * pulseMini})` : `rgba(52, 211, 153, ${0.5 + 0.5 * pulseMini})`;
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.arc(qmx, qmy, 3.5 + pulseMini * 2, 0, Math.PI * 2);
      mctx.stroke();
      mctx.fillStyle = q.elite ? '#fde047' : '#34d399';
      mctx.fillRect(qmx - 1.5, qmy - 1.5, 3, 3);
    });

    // Villager & visitor dots on minimap
    snapshot.npcs.forEach(n => {
      const sm = smoothNpcs[n.npc_id] || { x: n.x * VW, y: n.y * VH };
      const isForeign = n.origin_world_id && n.origin_world_id !== snapshot.world.world_id;
      const isSel = n.npc_id === selectedNpcId;
      mctx.fillStyle = isSel ? '#fde047' : (isForeign ? '#22d3ee' : (n.color || '#f8fafc'));
      const r = isSel ? 3 : 2;
      mctx.beginPath();
      mctx.arc(sm.x * sx, sm.y * sy, r, 0, Math.PI * 2);
      mctx.fill();
    });

    // Camera viewport rectangle when zoomed in
    if (cam.zoom > 1.04) {
      const vx0 = ((rect.leftPad - rect.x) / rect.scale) * sx;
      const vy0 = ((rect.topPad - rect.y) / rect.scale) * sy;
      const vw = (rect.availW / rect.scale) * sx;
      const vh = (rect.availH / rect.scale) * sy;
      mctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      mctx.lineWidth = 1;
      mctx.strokeRect(vx0, vy0, vw, vh);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.06, Math.max(0.008, (now - lastMs) * 0.001));
    lastMs = now;
    const t = now * 0.001;
    if (!snapshot) return;

    const layout = getLayout();
    if (!layout) return;
    const st = snapshot.state;
    const built = st.unlocked_buildings || [];

    // Smooth camera tracking when Follow-Cam or Classroom Cinema Showcase Mode is active!
    if (cam.cinema && !cam.dragging) {
      cam.cinemaClock += dt;
      const { baseScale } = getStageMetrics();
      const targetZoom = 1.42;
      cam.zoom += (targetZoom - cam.zoom) * (1 - Math.exp(-3 * dt));
      const scale = baseScale * cam.zoom;
      const poiList = [];
      if (st.world_boss && st.world_boss.hp > 0) poiList.push([st.world_boss.tx * TILE, st.world_boss.ty * TILE]);
      if (layout.tile_nodes?.hub) poiList.push([layout.tile_nodes.hub[0] * TILE, layout.tile_nodes.hub[1] * TILE]);
      (st.active_quests || []).forEach(q => poiList.push([q.tx * TILE, q.ty * TILE]));
      if (built.includes('wonder') && layout.sites?.wonder) poiList.push([(layout.sites.wonder[0] + 2) * TILE, (layout.sites.wonder[1] + 2) * TILE]);
      if (poiList.length) {
        const focus = poiList[Math.floor(cam.cinemaClock / 6.5) % poiList.length];
        cam.panX += ((VW * 0.5 - focus[0]) * scale - cam.panX) * (1 - Math.exp(-1.8 * dt));
        cam.panY += ((VH * 0.5 - focus[1]) * scale - cam.panY) * (1 - Math.exp(-1.8 * dt));
      }
    } else if (cam.followNpc && selectedNpcId && smoothNpcs[selectedNpcId]) {
      const sm = smoothNpcs[selectedNpcId];
      const { baseScale } = getStageMetrics();
      if (cam.zoom < 1.45) cam.zoom = 1.65;
      const scale = baseScale * cam.zoom;
      const targetPanX = (VW * 0.5 - sm.x) * scale;
      const targetPanY = (VH * 0.5 - sm.y) * scale;
      cam.panX += (targetPanX - cam.panX) * (1 - Math.exp(-8 * dt));
      cam.panY += (targetPanY - cam.panY) * (1 - Math.exp(-8 * dt));
    }

    drawWaterAndGroundFX(t, dt, built, st.crop_stage || 0.4, layout);

    const drawList = collectWorldObjects(t, dt, st, layout);
    const projected = [];
    snapshot.npcs.forEach((n, idx) => {
      const sm = smoothNpcs[n.npc_id] || { x: n.x * VW, y: n.y * VH };
      drawList.push({
        sortY: sm.y,
        draw: () => {
          const updated = drawNpcSprite(n, idx, t, dt, layout);
          projected.push({ n, sm: updated });
        },
      });
    });

    drawList.sort((a, b) => a.sortY - b.sortY);
    drawList.forEach(item => item.draw());
    updateAndDrawFX(t, dt, st, layout);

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
    const shakeX = cam.shake > 0.05 ? Math.round((Math.random() - 0.5) * 2 * cam.shake) : 0;
    const shakeY = cam.shake > 0.05 ? Math.round((Math.random() - 0.5) * 2 * cam.shake) : 0;
    cam.shake *= Math.exp(-11 * dt);
    ctx.drawImage(buf, Math.round(rect.x) + shakeX, Math.round(rect.y) + shakeY, Math.round(rect.w), Math.round(rect.h));
    drawMinimap(rect, layout);

    // Smart Decluttered Zone Signs: clean map by default; show on mouse hover, active construction, or 🏷️ toggle!
    const sites = layout.sites || {};
    const tn = layout.tile_nodes || {};
    const buildingLevel = base => 1 + built.filter(id => new RegExp(`^${base}_[0-9]+$`).test(id)).length;

    const signs = [
      { label: '🪵 Bosque', sub: 'Clic dcho. → talar madera', task: 'chop', tx: tn.forest[0] - 1.2, ty: Math.max(1.4, tn.forest[1] - 3.6), r: 4.5 },
      { label: '🏠 Casa', sub: 'Comedor y descanso', task: 'sleep', tx: sites.house1[0] + 2.0, ty: sites.house1[1] + 0.6, r: 3.6 },
      { label: '🔥 Plaza Central', sub: 'Clic dcho. → charlar', task: 'chat', tx: tn.hub[0], ty: tn.hub[1] - 1.6, r: 3.5 },
      { label: '🌀 Portal de Mundos', sub: 'Viajes entre aldeas', task: 'chat', tx: sites.portal[0] + 1.5, ty: sites.portal[1] + 0.5, r: 3.0, cyan: Boolean(snapshot.travel?.enabled) },
      { label: '🪨 Cantera', sub: 'Clic dcho. → picar mineral', task: 'mine', tx: sites.quarry[0] + 2.0, ty: Math.max(1.4, sites.quarry[1] + 1.0), r: 4.5 },
    ];
    if (built.includes('farm')) signs.push({ label: `🌾 Huerto Nv.${buildingLevel('farm')}`, sub: 'Clic dcho. → cosechar', task: 'farm', tx: sites.farm[0] + 2.7, ty: sites.farm[1] + 0.6, r: 4.0 });
    if (built.includes('market')) signs.push({ label: `🏪 Mercado Nv.${buildingLevel('market')}`, sub: 'Clic dcho. → comerciar 🪙', task: 'trade', tx: sites.market[0] + 3.2, ty: sites.market[1] + 0.6, r: 4.2 });
    if (built.includes('house2')) signs.push({ label: '🏠 Posada', sub: '+75⚡ descanso rápido', task: 'sleep', tx: sites.house2[0] + 2.0, ty: sites.house2[1] + 0.6, r: 3.5 });
    if (built.includes('windmill')) signs.push({ label: '⚙️ Molino', sub: '+2 comida por cosecha', task: 'farm', tx: sites.windmill[0] + 1.5, ty: sites.windmill[1] + 0.5, r: 3.2 });
    if (built.includes('workshop')) signs.push({ label: `⚒️ Forja Nv.${buildingLevel('workshop')}`, sub: 'Herramientas mejoradas', task: 'build', tx: sites.workshop[0] + 2.0, ty: sites.workshop[1] + 0.6, r: 3.8 });
    if (built.includes('tower')) signs.push({ label: '📡 Torre IoT', sub: 'Antena /api/stimulus (+XP)', task: 'chat', tx: sites.tower[0] + 1.5, ty: Math.max(1.2, sites.tower[1] + 0.6), r: 3.2 });
    if (built.includes('dock')) signs.push({ label: '🎣 Embarcadero', sub: 'Clic dcho. → pescar en laguna', task: 'fish', tx: sites.dock[0] + 1.0, ty: sites.dock[1] - 0.2, r: 3.2 });
    if (built.includes('torii')) signs.push({ label: '⛩️ Santuario Torii', sub: '-28% fatiga y +ánimo', task: 'chat', tx: sites.torii[0] + 1.5, ty: sites.torii[1] + 0.2, r: 3.2 });
    if (built.includes('academy') && sites.academy) signs.push({ label: `📚 Gran Academia Nv.${buildingLevel('academy')}`, sub: 'Clic dcho. → investigar Ciencia 🔮', task: 'research', tx: sites.academy[0] + 1.5, ty: sites.academy[1] + 0.4, r: 3.5, cyan: true });
    if (built.includes('wonder')) signs.push({ label: `✨ Maravilla Solar Nv.${buildingLevel('wonder')}`, sub: '+50% XP global', task: 'chat', tx: sites.wonder[0] + 2.0, ty: sites.wonder[1] + 0.4, r: 3.8, gold: true });
    if (built.includes('observatory') && sites.observatory) signs.push({ label: '🔭 Observatorio Astral', sub: 'Ciencia ×2 y Meteoritos Estelares', task: 'research', tx: sites.observatory[0] + 1.5, ty: sites.observatory[1] + 0.4, r: 3.5, cyan: true });
    if (built.includes('airship_dock') && sites.airship_dock) signs.push({ label: '🎈 Puerto de Dirigibles', sub: 'Flota aérea real y +comercio', task: 'trade', tx: sites.airship_dock[0] + 1.5, ty: sites.airship_dock[1] + 0.5, r: 3.8, gold: true });
    if (built.includes('citadel') && sites.citadel) signs.push({ label: '🏯 Ciudadela Imperial', sub: '+4 recursos por trabajo', task: 'chat', tx: sites.citadel[0] + 2.0, ty: sites.citadel[1] + 0.5, r: 4.2, gold: true });
    if (built.includes('astral_spire') && sites.astral_spire) signs.push({ label: '☄️ Obelisco Cósmico', sub: '+75% XP global y pilar astral', task: 'research', tx: sites.astral_spire[0] + 2.0, ty: sites.astral_spire[1] + 0.4, r: 4.0, cyan: true });
    if (built.includes('east_village')) signs.push({ label: `🏘️ Aldea Este Nv.${buildingLevel('east_village')}`, sub: 'Asentamiento y mercado', task: 'trade', tx: sites.east_village[0] + 4.0, ty: sites.east_village[1] + 0.5, r: 5.2 });
    if (built.includes('south_village')) signs.push({ label: `🏘️ Aldea Sur Nv.${buildingLevel('south_village')}`, sub: 'Asentamiento agrícola y cantera', task: 'farm', tx: sites.south_village[0] + 4.0, ty: sites.south_village[1] + 0.5, r: 5.2 });
    if (sites.ruins) signs.push({ label: '🗿 Ruinas Ancestrales', sub: 'Clic dcho. → explorar frontera', tx: sites.ruins[0] + 1.5, ty: sites.ruins[1] + 0.3, r: 3.4, cyan: true });
    if (sites.crystal_cave) signs.push({ label: '💎 Gruta de Cristales', sub: 'Clic dcho. → explorar geodas', tx: sites.crystal_cave[0] + 1.5, ty: sites.crystal_cave[1] + 0.3, r: 3.4, cyan: true });
    if (sites.ranger_camp) signs.push({ label: '⛺ Campamento Fronterizo', sub: 'Puesto salvaje de exploradores', tx: sites.ranger_camp[0] + 1.5, ty: sites.ranger_camp[1] + 0.3, r: 3.4 });
    if (sites.forest_shrine) signs.push({ label: '🐸 Altar del Espíritu', sub: 'Santuario antiguo del bosque', tx: sites.forest_shrine[0] + 1.5, ty: sites.forest_shrine[1] + 0.3, r: 3.4 });

    const nxt = st.next_building;
    const bProg = nxt && (st.build_progress || {})[nxt.id];
    if (nxt && bProg > 0) {
      const sk = sites[nxt.id] ? nxt.id : nxt.base;
      const anc = sites[sk];
      if (anc && anc.length === 2) {
        signs.push({ label: `🏗️ ${nxt.name} ${Math.round(bProg * 100)}%`, tx: anc[0] + 2.0, ty: anc[1] - 0.4, r: 3.5, gold: true, always: true });
      }
    }
    (st.map_bonuses || []).forEach(mb => {
      signs.push({ label: mb.label, sub: 'Clic para recoger', tx: mb.tx, ty: mb.ty - 1.5, r: 2.8, gold: true, bonusId: mb.id });
    });
    if (st.world_boss && st.world_boss.hp > 0) {
      const wb = st.world_boss;
      const bHeroes = (wb.assigned_npcs && wb.assigned_npcs.length) ? `⚔️ ${wb.assigned_npcs.join(', ')} · ` : '¡Clic para convocar! · ';
      signs.push({
        label: `${wb.icon} ${wb.name} (♥ ${wb.hp}/${wb.max_hp})`,
        sub: `${bHeroes}${wb.reward_summary}`,
        tx: wb.tx,
        ty: wb.ty - 5.1,
        r: 4.2,
        crimson: true,
        boss: true,
        always: true,
      });
    }
    (st.active_quests || []).forEach(q => {
      const heroTag = (q.assigned_npcs && q.assigned_npcs.length) ? ` · 🏃${q.assigned_npcs.join(',')}` : ' · ¡clic!';
      signs.push({
        label: `⚔️ ${q.icon} ${q.title} (${q.steps_done}/${q.steps_needed})${heroTag}`,
        sub: `${q.reward_summary}`,
        tx: q.tx,
        ty: q.ty - 1.9,
        r: 3.4,
        gold: Boolean(q.elite),
        cyan: !q.elite,
        questId: q.id,
      });
    });

    let hoveredSign = null;
    if (hoverWorld) {
      let bestDist = 999;
      signs.forEach(s => {
        const d = Math.hypot(hoverWorld.tx - s.tx, hoverWorld.ty - (s.ty + 1.2));
        if (d < (s.r || 3.4) && d < bestDist) {
          bestDist = d;
          hoveredSign = s;
        }
      });
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const placedSigns = [];
    signs.forEach(s => {
      const isHov = hoveredSign === s;
      if (!showAllLabels && !s.always && !isHov) return;
      const text = isHov && s.sub ? `${s.label} · ${s.sub}` : s.label;
      ctx.font = isHov ? '700 10.5px -apple-system, sans-serif' : '700 9.5px -apple-system, sans-serif';
      const sw = ctx.measureText(text).width + 12;
      const rawSx = rect.x + s.tx * TILE * rect.scale;
      const rawSy = rect.y + (s.ty - (isHov ? 0.5 : 0)) * TILE * rect.scale;
      const sx = Math.max(rect.leftPad + sw / 2 + 4, Math.min(rect.leftPad + rect.availW - sw / 2 - 6, rawSx));
      let sy = Math.max(rect.topPad + 10, Math.min(rect.topPad + rect.availH - 12, rawSy));
      for (const ps of placedSigns) {
        if (Math.abs(ps.x - sx) < (ps.w + sw) * 0.5 + 4 && Math.abs(ps.y - sy) < 18) {
          sy = Math.max(rect.topPad + 10, ps.y - 19);
        }
      }
      placedSigns.push({ x: sx, y: sy, w: sw });
      ctx.fillStyle = s.crimson ? 'rgba(127, 29, 29, 0.94)' : (s.gold ? 'rgba(69, 26, 3, 0.92)' : (s.cyan ? 'rgba(8, 51, 68, 0.92)' : 'rgba(15, 23, 42, 0.86)'));
      ctx.strokeStyle = isHov ? '#fbbf24' : (s.crimson ? '#fb7185' : (s.gold ? 'rgba(251, 191, 36, 0.82)' : (s.cyan ? 'rgba(34, 211, 238, 0.72)' : 'rgba(255, 255, 255, 0.2)')));
      ctx.lineWidth = (isHov || s.crimson) ? 1.4 : 1;
      ctx.beginPath();
      ctx.roundRect(sx - sw / 2, sy - 8, sw, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = s.crimson ? '#ffe4e6' : (s.gold ? '#fde68a' : (s.cyan ? '#a5f3fc' : '#f1f5f9'));
      ctx.fillText(text, sx, sy + 0.5);
    });

    // Clean, Non-Overlapping Villager Nameplates & Contextual Bubbles
    const placedLabels = [];
    projected.forEach(({ n, sm }) => {
      const sx = rect.x + sm.x * rect.scale;
      const sy = rect.y + sm.y * rect.scale;
      const headY = sy - 15.5 * rect.scale;
      const isSel = n.npc_id === selectedNpcId;
      const isHovNpc = hoverWorld && Math.hypot(hoverWorld.tx * TILE - sm.x, hoverWorld.ty * TILE - sm.y) < 18;
      const origin = n.origin_world_id || snapshot.world.world_id;
      const isForeign = origin !== snapshot.world.world_id;
      const rankPrefix = (n.rank_tier || 0) >= 2 ? `${n.rank_badge} ` : '';
      const shortName = (isSel || isHovNpc) ? n.name : String(n.name || '').split(' ')[0];
      const label = isForeign ? `🌍 ${rankPrefix}${shortName} · ${origin}` : `${rankPrefix}${shortName}`;

      ctx.font = (isSel || isForeign) ? '800 10px -apple-system, sans-serif' : '700 9.5px -apple-system, sans-serif';
      const nw = ctx.measureText(label).width + 10;
      let labelY = sy + 4;
      for (const pl of placedLabels) {
        if (Math.abs(pl.x - sx) < (pl.w + nw) * 0.48 && Math.abs(pl.y - labelY) < 15) {
          labelY = pl.y + 15;
        }
      }
      placedLabels.push({ x: sx, y: labelY, w: nw });

      ctx.fillStyle = isSel ? 'rgba(120, 53, 15, 0.94)' : (isForeign ? 'rgba(8, 51, 68, 0.92)' : 'rgba(2, 6, 23, 0.68)');
      ctx.strokeStyle = isSel ? '#fbbf24' : (isForeign ? '#22d3ee' : 'rgba(255,255,255,0.12)');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx - nw / 2, labelY, nw, 14, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isSel ? '#fef3c7' : (isForeign ? '#cffafe' : '#f1f5f9');
      ctx.fillText(label, sx, labelY + 7.4);

      const isMilestone = /[🏆🏗️⭐👑🏺]/.test(String(n.reward_text || ''));
      if (n.reward_ticks > 0 && n.reward_text && (isSel || isMilestone)) {
        const lift = (20 - Math.min(20, n.reward_ticks)) * 1.05;
        const ry = headY - 26 - lift;
        const hasCoin = String(n.reward_text).includes('🪙');
        const cleanReward = String(n.reward_text)
          .replaceAll('🪙', '')
          .replaceAll('🎣', '')
          .replaceAll('🐟', '🌾')
          .replace(/\s+/g, ' ')
          .trim();
        ctx.font = '800 10px -apple-system, sans-serif';
        const tw = ctx.measureText(cleanReward).width;
        const pillW = tw + (hasCoin ? 28 : 18);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(sx - pillW / 2, ry - 8.5, pillW, 16, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.fillText(cleanReward, sx + (hasCoin ? -5 : 0), ry + 0.3);
        if (hasCoin) {
          drawPixelGoldCoin(ctx, sx - 5 + tw * 0.5 + 8, ry - 0.3, 3.8, t * 7);
        }
      }

      const festNote = (st.weather === 'festival' && (n.current_action === 'chat' || n.celebrate_ticks > 0)) ? (Math.floor(t * 3 + n.slot) % 2 ? '♪' : '♫') : '';
      const actEmoji = festNote || (n.current_action === 'eat' ? '🍙'
        : n.current_action === 'sleep' ? '💤'
        : n.current_action === 'chop' ? '🪓'
        : n.current_action === 'mine' ? '⛏️'
        : n.current_action === 'farm' ? '🌾'
        : n.current_action === 'fish' ? '🎣'
        : n.current_action === 'research' ? '🔮'
        : n.current_action === 'quest' ? '⚔️'
        : n.current_action === 'boss' ? '🐉'
        : n.current_action === 'explore' ? '🧭'
        : n.current_action === 'build' ? '🏗️'
        : n.current_action === 'trade' ? '🪙'
        : (n.boost_ticks > 0 ? '⚡' : (n.slow ? '😩' : '')));

      const showBubble = Boolean(n.working || isSel || isHovNpc || n.boost_ticks > 0 || n.slow || festNote);
      if (n.speech_ticks > 0 && n.speech && (isSel || isForeign || st.weather === 'festival')) {
        ctx.font = '700 10.5px -apple-system, sans-serif';
        const sw = ctx.measureText(n.speech).width + 13;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(sx - sw / 2, headY - 22, sw, 18, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.fillText(n.speech, sx, headY - 12.5);
      } else if (actEmoji && showBubble) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, headY - 9, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '11px sans-serif';
        ctx.fillStyle = '#fef08a';
        if (actEmoji === '🪙') {
          drawPixelGoldCoin(ctx, sx, headY - 9, 4.5, t * 6 + n.slot);
        } else {
          ctx.fillText(actEmoji, sx, headY - 8.5);
        }
      }
    });

    ripples = ripples.filter(r => r.a > 0.04);
    ripples.forEach(r => {
      ctx.strokeStyle = r.green ? `rgba(52, 211, 153, ${r.a})` : `rgba(251, 191, 36, ${r.a})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      r.r += 2.4;
      r.a *= 0.9;
    });
  }
  requestAnimationFrame(frame);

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
    if (kind === 'festival' && snapshot) {
      ['#fb7185', '#fbbf24', '#22d3ee', '#e879f9'].forEach((c, idx) => {
        const lx = (14 + idx * 17) * TILE;
        const ly = (21 + (idx % 2) * 5) * TILE;
        fireworks.push({ x: lx, y: ly, targetY: Math.max(60, ly - 95 - idx * 18), vy: -215 - idx * 18, vx: (idx - 1.5) * 10, color: c, exploded: false, flash: 0, sparks: [] });
      });
    } else if (kind === 'rain') {
      nextThunderAt = 0.7;
    } else if (kind === 'aurora') {
      SFX.aurora();
      for (let i = 0; i < 4; i++) {
        meteors.push({ x: 300 + i * 210, y: 20 + i * 25, vx: -320, vy: 170, life: 0.9, maxLife: 1.0, color: i % 2 ? '#fde047' : '#67e8f9' });
      }
    }
    try {
      const res = await fetch('/api/stimulus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'panel-clase', kind }),
      });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  async function startTravelTo(npcId, destination) {
    if (!npcId || !destination) return;
    try {
      const response = await fetch(`/api/npcs/${encodeURIComponent(npcId)}/travel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination }),
      });
      if (!response.ok) {
        const error = await response.json();
        alert(error.detail || 'No se ha podido iniciar el viaje');
      }
    } catch {
      alert('No se puede contactar con la aldea');
    }
  }

  async function rallyAllToBoss(sx = null, sy = null) {
    if (sx != null) ripples.push({ x: sx, y: sy, r: 8, a: 1.0 });
    try {
      const res = await fetch('/api/boss/rally', { method: 'POST' });
      if (res.ok) {
        SFX.fanfare();
        updateHud(await res.json());
      }
    } catch {}
  }

  async function spawnEpicBoss() {
    try {
      const res = await fetch('/api/boss/spawn', { method: 'POST' });
      if (res.ok) {
        SFX.thunder();
        cam.shake = 4.0;
        updateHud(await res.json());
      }
    } catch {}
  }

  async function assignQuestToNpc(questId, npcId = null, sx = null, sy = null) {
    if (sx != null) ripples.push({ x: sx, y: sy, r: 7, a: 1.0, green: true });
    try {
      const res = await fetch(`/api/quests/${encodeURIComponent(questId)}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ npc_id: npcId }),
      });
      if (res.ok) {
        SFX.fanfare();
        updateHud(await res.json());
      }
    } catch {}
  }

  async function sendExploreCmd(npcId, tx, ty, sx = null, sy = null) {
    if (sx != null) ripples.push({ x: sx, y: sy, r: 6, a: 1.0, green: true });
    try {
      const res = await fetch(`/api/npcs/${encodeURIComponent(npcId)}/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: 'explore', tx, ty }),
      });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  async function claimMapBonus(bonus, sx, sy) {
    if (sx != null) ripples.push({ x: sx, y: sy, r: 6, a: 1.0 });
    spawnBurst(bonus.tx * TILE, bonus.ty * TILE, 'coin', 14);
    spawnBurst(bonus.tx * TILE, bonus.ty * TILE, 'gold', 18);
    SFX.treasure();
    try {
      const res = await fetch(`/api/bonuses/${encodeURIComponent(bonus.id)}/claim`, { method: 'POST' });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  // Mouse pan, hover inspection, clickable map bonuses, RTS right-click command, and villager select
  canvas.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    cam.dragging = true;
    cam.dragMoved = false;
    cam.sx = e.clientX;
    cam.sy = e.clientY;
    cam.spx = cam.panX;
    cam.spy = cam.panY;
  });
  window.addEventListener('mousemove', e => {
    if (e.target === canvas && snapshot) {
      const rect = getScreenRect();
      const tx = (e.clientX - rect.x) / (TILE * rect.scale);
      const ty = (e.clientY - rect.y) / (TILE * rect.scale);
      hoverWorld = (tx >= 0 && tx <= MAP_W && ty >= 0 && ty <= MAP_H) ? { tx, ty } : null;
      const overBonus = hoverWorld && (
        (snapshot.state?.map_bonuses || []).some(mb => Math.hypot(mb.tx - tx, mb.ty - ty) < 2.2)
        || (snapshot.state?.active_quests || []).some(q => Math.hypot(q.tx - tx, q.ty - ty) < 2.8)
        || (snapshot.state?.world_boss && Math.hypot(snapshot.state.world_boss.tx - tx, snapshot.state.world_boss.ty - ty) < 3.4)
      );
      canvas.style.cursor = cam.dragging ? 'grabbing' : (overBonus ? 'pointer' : 'grab');
    } else if (!cam.dragging) {
      hoverWorld = null;
    }
    if (!cam.dragging) return;
    const dx = e.clientX - cam.sx;
    const dy = e.clientY - cam.sy;
    if (Math.hypot(dx, dy) > 5) {
      cam.dragMoved = true;
      if (cam.followNpc) {
        cam.followNpc = false;
        document.getElementById('btnFollow').classList.remove('active');
      }
    }
    cam.panX = cam.spx + dx;
    cam.panY = cam.spy + dy;
  });
  window.addEventListener('mouseup', e => {
    if (e.button !== 0) return;
    const wasDrag = cam.dragMoved;
    cam.dragging = false;
    if (wasDrag || e.target !== canvas || !snapshot) return;
    const rect = getScreenRect();
    const tx = (e.clientX - rect.x) / (TILE * rect.scale);
    const ty = (e.clientY - rect.y) / (TILE * rect.scale);

    // 1. Check clickable Epic World Boss, map treasures, or active quest beacons first!
    const wbHit = snapshot.state?.world_boss;
    if (wbHit && wbHit.hp > 0 && Math.hypot(wbHit.tx - tx, (wbHit.ty - 1.2) - ty) < 3.6) {
      rallyAllToBoss(e.clientX, e.clientY);
      return;
    }
    const hitBonus = (snapshot.state?.map_bonuses || []).find(mb => Math.hypot(mb.tx - tx, mb.ty - ty) < 2.4);
    if (hitBonus) {
      claimMapBonus(hitBonus, e.clientX, e.clientY);
      return;
    }
    const hitQuest = (snapshot.state?.active_quests || []).find(q => Math.hypot(q.tx - tx, (q.ty - 0.6) - ty) < 2.9);
    if (hitQuest) {
      assignQuestToNpc(hitQuest.id, selectedNpcId, e.clientX, e.clientY);
      return;
    }

    // 2. Select villager (and greet if clicking an already-selected villager)
    let best = null, bestD = 42;
    snapshot.npcs.forEach(n => {
      const sm = smoothNpcs[n.npc_id] || { x: n.x * VW, y: n.y * VH };
      const sx = rect.x + sm.x * rect.scale;
      const sy = rect.y + (sm.y - 8) * rect.scale;
      const d = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (d < bestD) { bestD = d; best = { id: n.npc_id, x: sx, y: sy }; }
    });
    if (best) {
      const already = selectedNpcId === best.id;
      selectedNpcId = best.id;
      ripples.push({ x: best.x, y: best.y, r: 7, a: 0.9 });
      if (already) sendNpcCmd(best.id, 'greet', null, best.x, best.y);
      else updateHud(snapshot);
    }
  });
  // RTS Right-Click: dispatch to Quest, Town District job, OR Free Open-World Wilderness Exploration!
  canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (!snapshot || !selectedNpcId) return;
    const layout = getLayout();
    const tn = layout?.tile_nodes || {};
    const rect = getScreenRect();
    const tx = (e.clientX - rect.x) / (TILE * rect.scale);
    const ty = (e.clientY - rect.y) / (TILE * rect.scale);

    // Priority 0: Right-click near an Epic World Boss rallies all heroes!
    const wbNear = snapshot.state?.world_boss;
    if (wbNear && wbNear.hp > 0 && Math.hypot(wbNear.tx - tx, wbNear.ty - ty) < 4.0) {
      rallyAllToBoss(e.clientX, e.clientY);
      return;
    }

    // Priority 1: Right-click near an active Open-World Quest!
    const nearQuest = (snapshot.state?.active_quests || []).find(q => Math.hypot(q.tx - tx, q.ty - ty) < 3.6);
    if (nearQuest) {
      assignQuestToNpc(nearQuest.id, selectedNpcId, e.clientX, e.clientY);
      return;
    }

    // Priority 2: Right-click near a town work district
    const targets = [
      ['forest', 'chop'], ['quarry', 'mine'], ['farm', 'farm'],
      ['dock', 'fish'], ['market', 'trade'], ['workshop', 'build'],
      ['tower', 'research'], ['wonder', 'research'],
      ['house1', 'sleep'], ['house2', 'sleep'], ['hub', 'chat'], ['torii', 'chat'],
    ];
    let bestTask = 'chat', bestD = 999;
    targets.forEach(([nodeKey, task]) => {
      const pt = tn[nodeKey];
      if (!pt) return;
      const d = Math.hypot(pt[0] - tx, pt[1] - ty);
      if (d < bestD) { bestD = d; bestTask = task; }
    });
    if (bestD <= 6.2) {
      ripples.push({ x: e.clientX, y: e.clientY, r: 6, a: 1.0, green: true });
      sendNpcCmd(selectedNpcId, 'assign', bestTask);
    } else if (tx >= 2 && tx <= MAP_W - 2 && ty >= 2 && ty <= MAP_H - 2) {
      // Priority 3: Free off-road Open-World Wilderness Exploration!
      sendExploreCmd(selectedNpcId, tx, ty, e.clientX, e.clientY);
    }
  });
  canvas.addEventListener('dblclick', () => {
    cam.zoom = 1.0; cam.panX = 0; cam.panY = 0; cam.followNpc = false;
    document.getElementById('btnFollow').classList.remove('active');
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    cam.zoom = Math.max(1.0, Math.min(2.8, cam.zoom * factor));
  }, { passive: false });

  if (miniCanvas) {
    miniCanvas.addEventListener('click', e => {
      const r = miniCanvas.getBoundingClientRect();
      const ux = (e.clientX - r.left) / r.width;
      const uy = (e.clientY - r.top) / r.height;
      cam.followNpc = false;
      document.getElementById('btnFollow').classList.remove('active');
      if (cam.zoom < 1.35) cam.zoom = 1.55;
      const { baseScale } = getStageMetrics();
      const scale = baseScale * cam.zoom;
      cam.panX = (0.5 - ux) * VW * scale;
      cam.panY = (0.5 - uy) * VH * scale;
    });
  }

  document.getElementById('btnZoomIn').onclick = () => { cam.zoom = Math.min(2.8, cam.zoom * 1.2); };
  document.getElementById('btnZoomOut').onclick = () => { cam.zoom = Math.max(1.0, cam.zoom / 1.2); };
  document.getElementById('btnZoomReset').onclick = () => {
    cam.zoom = 1.0; cam.panX = 0; cam.panY = 0; cam.followNpc = false;
    document.getElementById('btnFollow').classList.remove('active');
  };
  document.getElementById('btnMinimap').onclick = () => {
    minimapOpen = !minimapOpen;
    document.getElementById('minimapWrap').classList.toggle('hidden', !minimapOpen);
    document.getElementById('btnMinimap').classList.toggle('active', minimapOpen);
  };
  function toggleCinemaMode(force) {
    cam.cinema = force != null ? force : !cam.cinema;
    document.body.classList.toggle('cinema-mode', cam.cinema);
    document.getElementById('btnCinema')?.classList.toggle('active', cam.cinema);
    const wm = document.getElementById('cinemaWatermark');
    if (wm) wm.style.display = cam.cinema ? 'flex' : 'none';
    if (!cam.cinema) {
      cam.zoom = 1.0;
      cam.panX = 0;
      cam.panY = 0;
    }
  }
  document.getElementById('btnCinema').onclick = () => toggleCinemaMode();
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && cam.cinema) toggleCinemaMode(false);
  });

  document.getElementById('btnLabels').onclick = () => {
    showAllLabels = !showAllLabels;
    document.getElementById('btnLabels').classList.toggle('active', showAllLabels);
  };
  document.getElementById('btnFollow').onclick = () => {
    cam.followNpc = !cam.followNpc;
    document.getElementById('btnFollow').classList.toggle('active', cam.followNpc);
  };
  function switchSidebarTab(key) {
    const normalized = key === 'tech' ? 'empire' : key;
    document.querySelectorAll('.side-tab').forEach(t => t.classList.toggle('active', t.dataset.stab === normalized));
    document.getElementById('paneNpcs')?.classList.toggle('active', normalized === 'npcs');
    document.getElementById('paneEmpire')?.classList.toggle('active', normalized === 'empire');
    document.getElementById('paneEvents')?.classList.toggle('active', normalized === 'events');
  }
  document.querySelectorAll('.side-tab').forEach(tab => {
    tab.onclick = () => switchSidebarTab(tab.dataset.stab);
  });
  let showAllTechs = false;
  document.getElementById('btnShowAllTechs').onclick = () => {
    showAllTechs = !showAllTechs;
    if (snapshot) updateHud(snapshot);
  };
  document.getElementById('nextBuildWrap').onclick = () => {
    if (document.body.classList.contains('side-collapsed')) {
      document.body.classList.remove('side-collapsed');
      document.getElementById('btnToggleSide').textContent = '▸';
    }
    switchSidebarTab('empire');
  };
  const summonDemoBtn = document.getElementById('btnSummonBossDemo');
  if (summonDemoBtn) summonDemoBtn.onclick = () => spawnEpicBoss();
  document.getElementById('btnSpawnQuest').onclick = async () => {
    try {
      const res = await fetch('/api/quests/spawn', { method: 'POST' });
      if (res.ok) {
        SFX.treasure();
        updateHud(await res.json());
      }
    } catch {}
  };
  document.getElementById('btnBoostBuild').onclick = async () => {
    try {
      const res = await fetch('/api/projects/boost', { method: 'POST' });
      if (res.ok) {
        SFX.fanfare();
        updateHud(await res.json());
      }
    } catch {}
  };
  document.getElementById('btnMiracle').onclick = async () => {
    try {
      const res = await fetch('/api/miracle', { method: 'POST' });
      if (res.ok) {
        miracleAnim = 1.9;
        const hubPt = getLayout()?.tile_nodes?.hub || [19.5, 10.8];
        spawnBurst(hubPt[0] * TILE, hubPt[1] * TILE - 10, 'coin', 28);
        spawnBurst(hubPt[0] * TILE, hubPt[1] * TILE - 10, 'gold', 24);
        SFX.aurora();
        updateHud(await res.json());
      }
    } catch {}
  };
  document.getElementById('btnBossEvent').onclick = async () => {
    if (document.body.classList.contains('side-collapsed')) {
      document.body.classList.remove('side-collapsed');
      document.getElementById('btnToggleSide').textContent = '▸';
    }
    switchSidebarTab('empire');
    if (snapshot?.state?.world_boss && snapshot.state.world_boss.hp > 0) {
      await rallyAllToBoss();
    } else {
      await spawnEpicBoss();
    }
  };
  document.getElementById('btnBanquet').onclick = async () => {
    try {
      const res = await fetch('/api/projects/banquet', { method: 'POST' });
      if (res.ok) {
        ['#fb7185', '#fbbf24', '#22d3ee', '#34d399'].forEach((c, idx) => {
          const lx = (15 + idx * 16) * TILE;
          const ly = (22 + (idx % 2) * 4) * TILE;
          fireworks.push({ x: lx, y: ly, targetY: Math.max(60, ly - 100 - idx * 16), vy: -220 - idx * 15, vx: (idx - 1.5) * 12, color: c, exploded: false, flash: 0, sparks: [] });
        });
        SFX.fanfare();
        updateHud(await res.json());
      }
    } catch {}
  };

  function updateHud(data) {
    const layout = data.world.layout || getLayout();
    const sites = layout?.sites || {};
    const built = data.state.unlocked_buildings || [];

    if (prevUnlocked !== null && built.length > prevUnlocked.length) {
      const newId = built.find(id => !prevUnlocked.includes(id));
      const baseKey = sites[newId] ? newId : (newId || '').replace(/_[0-9]+$/, '');
      const bPos = sites[baseKey] || layout?.tile_nodes?.hub || [19.5, 10.6];
      ringBursts.push({ x: (bPos[0] + 1.5) * TILE, y: (bPos[1] + 1.5) * TILE, t: 0, dur: 0.75 });
      spawnBurst((bPos[0] + 1.5) * TILE, (bPos[1] + 1.0) * TILE, 'gold', 24);
      SFX.fanfare();
    }
    prevUnlocked = built.slice();

    const qDone = Number(data.state.quests_completed) || 0;
    if (prevQuestsDone !== null && qDone > prevQuestsDone) {
      const hubPos = layout?.tile_nodes?.hub || [19.5, 10.6];
      spawnBurst(hubPos[0] * TILE, hubPos[1] * TILE, 'gold', 8);
    }
    prevQuestsDone = qDone;

    const bDone = Number(data.state.bosses_defeated) || 0;
    if (prevBossesDone !== null && bDone > prevBossesDone) {
      const burstPt = lastBossPos || { x: (layout?.tile_nodes?.hub?.[0] || 19.5) * TILE, y: (layout?.tile_nodes?.hub?.[1] || 10.6) * TILE };
      ringBursts.push({ x: burstPt.x, y: burstPt.y, t: 0, dur: 1.1 });
      spawnBurst(burstPt.x, burstPt.y - 10, 'coin', 34);
      spawnBurst(burstPt.x, burstPt.y - 10, 'gold', 38);
      spawnBurst(burstPt.x, burstPt.y - 10, 'portal', 22);
      cam.shake = 5.5;
      SFX.fanfare();
    }
    prevBossesDone = bDone;

    // Trigger cinematic Portal departure & arrival beams!
    (data.travel?.transits || []).forEach(tr => {
      if (seenTransits.has(tr.id)) return;
      seenTransits.add(tr.id);
      const px = tr.portal_x * VW, py = tr.portal_y * VH;
      portalAnimations.push({
        kind: tr.kind,
        sprite: tr.sprite,
        fromX: tr.from_x * VW,
        fromY: tr.from_y * VH,
        portalX: px,
        portalY: py,
        t: 0,
        dur: tr.kind === 'depart' ? 1.25 : 0.95,
      });
      ringBursts.push({ x: px, y: py, t: 0, dur: 0.85 });
      spawnBurst(px, py - 8, 'portal', 18);
      SFX.portal();
    });

    const banner = data.state.stimulus_banner;
    const toast = document.getElementById('stimToast');
    if (banner) {
      toast.style.display = 'flex';
      document.getElementById('stimToastText').innerHTML = richIcons(escapeHtml(banner.message));
      if (banner.ts !== lastStimTs) {
        lastStimTs = banner.ts;
        const tw = sites.tower || layout?.tile_nodes?.hub || [19.5, 10.4];
        const origin = built.includes('tower') ? [(tw[0] + 1.5) * TILE, (tw[1] + 1.0) * TILE] : [tw[0] * TILE, tw[1] * TILE];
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
    const cTitle = document.getElementById('cinemaTitle');
    if (cTitle) cTitle.textContent = `${data.world.name} · Era ${data.state.era?.tier || 1} (${data.state.era?.name || ''}) · Día ${data.state.day_count}`;

    const era = data.state.era || { icon: '🌱', name: 'Asentamiento', tier: 1, arch_label: 'Edad de la Madera' };
    const archLblEra = era.arch_label || (getArchAge(era.tier) >= 4 ? 'Edad Arcana y Astral' : getArchAge(era.tier) === 3 ? 'Edad Imperial Dorada' : getArchAge(era.tier) === 2 ? 'Edad de la Piedra' : 'Edad de la Madera');
    document.getElementById('eraBadge').textContent = `${era.icon} Era ${era.tier} · ${era.name}`;
    document.getElementById('eraBadge').title = `${era.icon} Era ${era.tier} · ${era.name} (${archLblEra})`;

    // Trigger Cinematic Age of Empires Era-Up Heraldic Banner & Shockwave when Era advances!
    if (prevEraTier !== null && era.tier > prevEraTier) {
      const bannerEl = document.getElementById('ageUpBanner');
      if (bannerEl) {
        document.getElementById('ageUpTitle').textContent = `⚔️ ¡NUEVA EDAD: ERA ${era.tier} · ${era.name.toUpperCase()}!`;
        document.getElementById('ageUpSub').textContent = `${archLblEra} · Edificios y calzadas evolucionados`;
        bannerEl.style.display = 'flex';
        if (ageUpTimer) clearTimeout(ageUpTimer);
        ageUpTimer = setTimeout(() => { bannerEl.style.display = 'none'; }, 5600);
      }
      const hubPos = layout?.tile_nodes?.hub || [19.5, 10.6];
      ringBursts.push({ x: hubPos[0] * TILE, y: hubPos[1] * TILE, t: 0, dur: 1.1 });
      spawnBurst(hubPos[0] * TILE, hubPos[1] * TILE, 'coin', 20);
      spawnBurst(hubPos[0] * TILE, hubPos[1] * TILE, 'gold', 30);
      SFX.fanfare();
    }
    prevEraTier = era.tier;

    // Golden Age subtle feedback on Era badge when active
    const ga = data.state.golden_age || { active: false, points: 0, ticks_left: 0, count: 0 };
    if (ga.active) {
      document.getElementById('eraBadge').textContent = `🌟 Era ${era.tier} · ¡Edad de Oro!`;
      if (!prevGoldenActive) {
        const hubPos = layout?.tile_nodes?.hub || [19.5, 10.6];
        spawnBurst(hubPos[0] * TILE, hubPos[1] * TILE, 'coin', 14);
        SFX.aurora();
      }
    }
    prevGoldenActive = Boolean(ga.active);
    const archLbl = data.world.archetype_label && data.world.layout?.mode === 'procedural'
      ? ` · ${data.world.archetype_label}`
      : '';
    document.getElementById('biomeBadge').textContent = `${data.world.biome_label || 'Valle Esmeralda'}${archLbl}`;
    document.getElementById('biomeBadge').title = `${data.world.biome_label || 'Valle Esmeralda'}${archLbl}`;

    const h = data.state.hour != null ? data.state.hour : 12;
    const skyIcon = data.state.weather === 'rain' ? '🌧️'
      : data.state.weather === 'festival' ? '🌸'
      : data.state.weather === 'aurora' ? '☄️'
      : (h >= 21 || h < 5.5) ? '🌙' : (h >= 18.5 ? '🌇' : '☀️');
    document.getElementById('dayBadge').textContent = `Día ${data.state.day_count} · ${data.state.clock || '08:30'} ${skyIcon}`;

    const dbBadge = document.getElementById('dbBadge');
    dbBadge.textContent = data.state.db_mode;
    dbBadge.className = 'db-badge ' + data.state.db_mode;
    dbBadge.title = `${data.state.db_mode.toUpperCase()} · ${data.state.total_events || 0} eventos registrados`;
    document.getElementById('evCountBadge').textContent = `${data.state.total_events || 0} ev`;

    const res = data.state.resources || { wood: 0, stone: 0, food: 0, science: 0 };
    const sciVal = Number(res.science) || 0;
    const totalCoins = data.state.total_credits ?? data.npcs.reduce((acc, n) => acc + (Number(n.credits) || 0), 0);
    document.getElementById('resWood').textContent = fmtNum(res.wood);
    document.getElementById('resStone').textContent = fmtNum(res.stone);
    document.getElementById('resFood').textContent = fmtNum(res.food);
    document.getElementById('resCoins').textContent = fmtNum(totalCoins);
    document.getElementById('resScience').textContent = fmtNum(sciVal);
    const setTip = (id, label, val) => { const el = document.getElementById(id); if (el) el.title = `${label}: ${Number(val || 0).toLocaleString('es-ES')}`; };
    setTip('pillWood', 'Madera', res.wood);
    setTip('pillStone', 'Piedra', res.stone);
    setTip('pillFood', 'Comida', res.food);
    setTip('pillCoins', 'Oro total de los habitantes', totalCoins);
    setTip('pillScience', 'Ciencia', sciVal);

    const boostBtn = document.getElementById('btnBoostBuild');
    if (boostBtn) boostBtn.disabled = totalCoins < 120;
    const miracleBtn = document.getElementById('btnMiracle');
    if (miracleBtn) miracleBtn.disabled = totalCoins < 150;
    const banquetBtn = document.getElementById('btnBanquet');
    if (banquetBtn) banquetBtn.disabled = totalCoins < 200;
    const bossRibbonBtn = document.getElementById('btnBossEvent');
    const bossRibbonLbl = document.getElementById('bossRibbonLbl');
    const liveBoss = data.state.world_boss;
    if (bossRibbonBtn && bossRibbonLbl) {
      const hasB = Boolean(liveBoss && liveBoss.hp > 0);
      bossRibbonBtn.style.display = hasB ? 'inline-flex' : 'none';
      if (hasB) bossRibbonLbl.textContent = `¡${liveBoss.name} ♥${liveBoss.hp}/${liveBoss.max_hp}!`;
    }

    const feedButton = document.querySelector('[data-cmd="feed"]');
    feedButton.disabled = res.food < 2;
    feedButton.title = feedButton.disabled ? 'Necesitas 2 de comida para una ración' : 'Dar una ración: -2 comida, -55 hambre y +12 ánimo';

    const nb = data.state.next_building;
    if (nb) {
      const wHave = Math.min(res.wood, nb.wood);
      const sHave = Math.min(res.stone, nb.stone);
      const totalNeed = Math.max(1, nb.wood + nb.stone);
      const pct = Math.min(100, Math.round(((wHave + sHave) / totalNeed) * 100));
      document.getElementById('nextBuildPill').innerHTML =
        `🏗️ ${escapeHtml(nb.name)} · ${fmtNum(res.wood)}/${fmtNum(nb.wood)} ${ICON_SVG.wood} · ${fmtNum(res.stone)}/${fmtNum(nb.stone)} ${ICON_SVG.stone}`;
      document.getElementById('nextBuildWrap').title =
        `${nb.name}: ${res.wood}/${nb.wood} madera y ${res.stone}/${nb.stone} piedra (${pct}%) · ${nb.bonus || ''} (clic para abrir Aldea)`;
      document.getElementById('nextBuildFill').style.width = `${pct}%`;
    } else {
      document.getElementById('nextBuildPill').textContent = '★ Todas las maravillas completadas';
      document.getElementById('nextBuildFill').style.width = '100%';
    }

    document.getElementById('btnPause').textContent = data.state.paused ? '▶' : '⏸';
    document.getElementById('btnSpeed').textContent = data.state.speed + '×';

    document.querySelectorAll('.stim-btn').forEach(btn => {
      const k = btn.dataset.stim;
      btn.classList.toggle('active', (k === 'sun' && data.state.weather === 'sunny') || k === data.state.weather);
    });

    // Update Selected Villager RPG Inspector
    if (!data.npcs.some(n => n.npc_id === selectedNpcId)) selectedNpcId = data.npcs[0]?.npc_id || null;
    const sel = data.npcs.find(n => n.npc_id === selectedNpcId);
    const travel = data.travel || { enabled: false, peers: [], away: [] };

    if (sel) {
      const sprKey = sel.sprite || DEFAULT_SPRITE_ORDER[sel.slot % DEFAULT_SPRITE_ORDER.length];
      const faceSrc = `/static/assets/chars/${sprKey}_face.png`;
      const faceEl = document.getElementById('inspFace');
      if (!faceEl.src.endsWith(faceSrc)) faceEl.src = faceSrc;

      const isForeign = sel.origin_world_id && sel.origin_world_id !== data.world.world_id;
      const pBox = document.getElementById('inspPortraitBox');
      pBox.className = 'portrait-box' + (isForeign ? ' visitor' : ((sel.rank_tier || 0) >= 4 ? ' legend' : ''));

      document.getElementById('inspLevel').textContent = `Nv.${fmtNum(sel.level || 1)}`;
      document.getElementById('inspLevel').title = `Nivel total ${sel.level || 1}`;
      document.getElementById('inspName').textContent = sel.name;
      document.getElementById('inspCoins').innerHTML = `${escapeHtml(fmtNum(sel.credits))} ${ICON_SVG.gold}`;
      document.getElementById('inspCoins').title = `${Number(sel.credits || 0).toLocaleString('es-ES')} monedas de oro`;
      document.getElementById('inspRank').textContent = sel.rank_title || '🌱 Aprendiz';
      document.getElementById('inspRole').textContent = sel.role;
      const traitEl = document.getElementById('inspTrait');
      if (traitEl) {
        traitEl.textContent = `${sel.trait_icon || '🔥'} ${sel.trait_name || 'Valiente'}`;
        traitEl.title = `${sel.trait_icon || '🔥'} ${sel.trait_name || 'Valiente'}: ${sel.trait_desc || ''}`;
      }

      const trips = sel.trips_count || 0;
      const visited = (sel.visited_worlds || []).join(', ');
      const petTag = sel.pet ? ' · 🐾' : '';
      const originTxt = (isForeign ? `🌍 ${sel.origin_world_id}` : '') + (trips > 0 ? `${isForeign ? ' · ' : '· '}${trips} viaje${trips > 1 ? 's' : ''}` : '') + petTag;
      document.getElementById('inspOrigin').textContent = originTxt;
      document.getElementById('inspOrigin').title = visited ? `Origen: ${sel.origin_world_id} · Visitados: ${visited}` : `Origen: ${sel.origin_world_id || data.world.world_id}`;
      document.getElementById('inspTask').textContent = sel.task_label || sel.role;

      const progWrap = document.getElementById('inspProgWrap');
      if (sel.working && sel.action_progress > 0) {
        progWrap.style.display = 'block';
        document.getElementById('inspProgFill').style.width = `${Math.round(sel.action_progress * 100)}%`;
      } else {
        progWrap.style.display = 'none';
      }

      const hPct = Math.round(sel.hunger);
      const ePct = Math.round(sel.energy);
      const mPct = Math.round(sel.mood);
      document.getElementById('inspHungerVal').textContent = `${hPct}%`;
      document.getElementById('inspEnergyVal').textContent = `${ePct}%`;
      document.getElementById('inspMoodVal').textContent = `${mPct}%`;
      document.getElementById('inspHungerBar').style.width = `${hPct}%`;
      document.getElementById('inspEnergyBar').style.width = `${ePct}%`;
      document.getElementById('inspMoodBar').style.width = `${mPct}%`;

      const sk = sel.skills || {};
      const topSk = sel.top_skill || 'tala';
      document.getElementById('inspSkills').innerHTML = [
        ['🪓', 'tala', 'Tala', sk.tala || 1],
        ['⛏️', 'canteria', 'Mina', sk.canteria || 1],
        [ICON_SVG.food, 'agricultura', 'Agro', sk.agricultura || 1],
        ['🎣', 'pesca', 'Pesca', sk.pesca || 1],
        [ICON_SVG.gold, 'comercio', 'Merc', sk.comercio || 1],
        ['🏗️', 'construccion', 'Obra', sk.construccion || 1],
        [ICON_SVG.science, 'ciencia', 'Cien', sk.ciencia || 1],
      ].map(([ic, key, lb, lv]) => `<div class="sk-chip ${key === topSk ? 'top' : ''}" title="${lb}: nivel ${lv}"><span>${ic}</span>${lb} ${fmtNum(lv)}</div>`).join('');

      const btnHome = document.getElementById('btnReturnHome');
      if (isForeign && travel.enabled && travel.peers.includes(sel.origin_world_id)) {
        btnHome.style.display = 'inline-block';
        btnHome.textContent = `🏠 ${sel.origin_world_id}`;
        btnHome.onclick = () => startTravelTo(sel.npc_id, sel.origin_world_id);
      } else {
        btnHome.style.display = 'none';
      }
    }

    document.getElementById('travelControls').style.display = travel.enabled ? 'flex' : 'none';
    const destination = document.getElementById('travelDestination');
    const currentDestination = destination.value;
    if (JSON.stringify([...destination.options].map(option => option.value)) !== JSON.stringify(travel.peers)) {
      destination.replaceChildren(...travel.peers.map(peer => {
        const option = document.createElement('option');
        option.value = peer;
        option.textContent = peer;
        return option;
      }));
      if (travel.peers.includes(currentDestination)) destination.value = currentDestination;
    }
    const awayCount = (travel.away || []).length;
    const strandedList = travel.stranded || [];
    const awayTooltip = (travel.away || []).map(item => `${item.name} → ${item.destination}`).join(' · ');
    const chipsHtml = [];
    if (awayCount > 0) {
      chipsHtml.push(`<span class="travel-mini-chip" title="${escapeHtml(awayTooltip)}">🌀 ${awayCount} de viaje</span>`);
    }
    strandedList.forEach(item => {
      chipsHtml.push(`<span class="travel-mini-chip warn">⚠️ ${escapeHtml(item.name)} sin red</span>`);
    });
    document.getElementById('travelStatus').innerHTML = chipsHtml.join('');

    // Clean, Scannable Villager Roster Cards — reconciled IN-PLACE so clicks & Playwright locators never race SSE ticks!
    const npcListEl = document.getElementById('npcList');
    const rosterIds = data.npcs.map(n => n.npc_id).join('|');
    if (npcListEl.dataset.rosterIds !== rosterIds) {
      npcListEl.dataset.rosterIds = rosterIds;
      npcListEl.innerHTML = data.npcs.map(n => `
        <div class="npc-row" data-npc="${escapeHtml(n.npc_id)}">
          <img class="npc-mini-face" src="" alt="" />
          <div class="npc-row-main">
            <div class="npc-row-top">
              <span class="npc-name"></span>
              <span class="npc-lvl-tag"></span>
            </div>
            <div class="npc-task-sub"></div>
            <div class="npc-vitals-strip">
              <div class="vital-col"><span class="vital-lbl"><span>🍖 Hambre</span><b class="v-h-txt"></b></span><div class="mini-bar"><div class="v-h-bar" style="background:#fb923c"></div></div></div>
              <div class="vital-col"><span class="vital-lbl"><span>⚡ Energía</span><b class="v-e-txt"></b></span><div class="mini-bar"><div class="v-e-bar" style="background:#38bdf8"></div></div></div>
              <div class="vital-col"><span class="vital-lbl"><span>😊 Ánimo</span><b class="v-m-txt"></b></span><div class="mini-bar"><div class="v-m-bar" style="background:#34d399"></div></div></div>
            </div>
          </div>
        </div>`).join('');
      npcListEl.querySelectorAll('.npc-row').forEach(row => {
        row.onclick = () => {
          selectedNpcId = row.dataset.npc;
          if (snapshot) updateHud(snapshot);
        };
      });
    }

    const rowEls = npcListEl.querySelectorAll('.npc-row');
    data.npcs.forEach((n, idx) => {
      const row = rowEls[idx];
      if (!row) return;
      const origin = n.origin_world_id || data.world.world_id;
      const isForeign = origin !== data.world.world_id;
      const badge = (n.rank_tier || 0) >= 2 ? `${n.rank_badge} ` : '';
      const sprKey = n.sprite || DEFAULT_SPRITE_ORDER[(n.slot || 0) % DEFAULT_SPRITE_ORDER.length];
      const faceUrl = `/static/assets/chars/${sprKey}_face.png`;
      const hPct = Math.round(n.hunger);
      const ePct = Math.round(n.energy);
      const mPct = Math.round(n.mood);

      row.className = `npc-row${n.npc_id === selectedNpcId ? ' selected' : ''}${isForeign ? ' visitor' : ''}`;
      row.title = `Hambre ${hPct}% · Energía ${ePct}% · Ánimo ${mPct}%`;
      const img = row.querySelector('.npc-mini-face');
      if (img && !img.src.endsWith(faceUrl)) img.src = faceUrl;
      row.querySelector('.npc-name').innerHTML = `${badge}${escapeHtml(n.name)}${isForeign ? ` <small style="color:#67e8f9">· ${escapeHtml(origin)}</small>` : ''}`;
      row.querySelector('.npc-lvl-tag').textContent = `Nv.${fmtNum(Number(n.level) || 1)}`;
      row.querySelector('.npc-task-sub').textContent = n.task_label || n.role;
      row.querySelector('.v-h-txt').textContent = `${hPct}%`;
      row.querySelector('.v-e-txt').textContent = `${ePct}%`;
      row.querySelector('.v-m-txt').textContent = `${mPct}%`;
      row.querySelector('.v-h-bar').style.width = `${hPct}%`;
      row.querySelector('.v-e-bar').style.width = `${ePct}%`;
      row.querySelector('.v-m-bar').style.width = `${mPct}%`;
    });

    // Unified, Calm Aldea Progress Tab (shows only next 2 unresearched techs; hides completed tech wall & calm boss noise!)
    const techTree = data.state.tech_tree || [];
    const unlockedTechs = data.state.unlocked_techs || [];
    const pendingTechs = techTree.filter(t => !unlockedTechs.includes(t.id));
    const canAffordAnyTech = pendingTechs.some(t => sciVal >= t.cost);
    const hasActiveBoss = Boolean(liveBoss && liveBoss.hp > 0);
    const alertDot = document.getElementById('aldeaAlertDot');
    if (alertDot) alertDot.style.display = (canAffordAnyTech || hasActiveBoss) ? 'inline-block' : 'none';
    const techCountEl = document.getElementById('techCountLbl');
    if (techCountEl) techCountEl.textContent = `${unlockedTechs.length}/${techTree.length || 8}`;

    const eraScore = era.score ?? (built.length + unlockedTechs.length * 2);
    const eraNext = era.next_at;
    const eraPct = eraNext ? Math.min(100, Math.round((eraScore / eraNext) * 100)) : 100;
    document.getElementById('eraProgressCard').innerHTML = `
      <div class="era-prog-top">
        <span>${escapeHtml(era.icon)} Era ${era.tier}/8 · ${escapeHtml(era.name)}</span>
        <span>🌟 ${ga.active ? '¡Edad de Oro ×1.5!' : `${ga.points || 0}/100`}</span>
      </div>
      <div class="mini-bar" style="height:5px"><div style="width:${eraPct}%;background:linear-gradient(90deg,#c084fc,#38bdf8)"></div></div>
      <div class="era-prog-sub">🏛️ <strong>${escapeHtml(archLblEra)}</strong> · ${eraNext ? `Avance ${eraScore}/${eraNext} hacia Era ${era.tier + 1}` : 'Máxima Era alcanzada'}${nb ? ` · Siguiente: <strong>${escapeHtml(nb.name)}</strong>` : ''}</div>
    `;

    const techActiveBox = document.getElementById('techActiveBox');
    const techListEl = document.getElementById('techList');
    if (techActiveBox && techListEl) {
      if (techTree.length > 0) {
        techActiveBox.style.display = 'flex';
        const toggle = document.getElementById('btnShowAllTechs');
        toggle.textContent = showAllTechs ? 'Ver menos' : 'Ver todas las tecnologías';
        toggle.setAttribute('aria-expanded', String(showAllTechs));
        const visibleTechs = showAllTechs ? techTree : pendingTechs.slice(0, 2);
        const techSig = `${sciVal}|${unlockedTechs.join(',')}|${visibleTechs.map(t => t.id).join(',')}`;
        if (techListEl.dataset.sig !== techSig) {
          techListEl.dataset.sig = techSig;
          techListEl.innerHTML = visibleTechs.map(tc => {
            const done = unlockedTechs.includes(tc.id);
            const afford = !done && sciVal >= tc.cost;
            return `
              <div class="tech-card ${done ? 'unlocked' : (afford ? 'affordable' : '')}">
                <div class="tech-head">
                  <span>${escapeHtml(tc.icon)} ${escapeHtml(tc.name)}</span>
                  ${done ? '<span class="tech-done-pill">✓ Activa</span>' : `<button class="tech-action-btn" data-tech="${escapeHtml(tc.id)}" ${afford ? '' : 'disabled'}>${ICON_SVG.science} ${fmtNum(tc.cost)}</button>`}
                </div>
                <div class="tech-desc">${richIcons(escapeHtml(tc.bonus))}</div>
              </div>`;
          }).join('');
          techListEl.querySelectorAll('.tech-action-btn').forEach(btn => {
            btn.onclick = async () => {
              const tid = btn.dataset.tech;
              try {
                const resp = await fetch(`/api/tech/${encodeURIComponent(tid)}/research`, { method: 'POST' });
                if (resp.ok) {
                  SFX.aurora();
                  const hubPt = layout?.tile_nodes?.hub || [19.5, 10.8];
                  ringBursts.push({ x: hubPt[0] * TILE, y: hubPt[1] * TILE, t: 0, dur: 0.9 });
                  spawnBurst(hubPt[0] * TILE, hubPt[1] * TILE, 'portal', 16);
                  updateHud(await resp.json());
                }
              } catch {}
            };
          });
        }
      } else {
        techActiveBox.style.display = 'none';
      }
    }

    // Epic World Boss Raid Card — ONLY visible when an actual Boss is active!
    const bossCardEl = document.getElementById('bossRaidCard');
    if (bossCardEl) {
      if (liveBoss && liveBoss.hp > 0) {
        bossCardEl.style.display = 'flex';
        const bSig = `${liveBoss.id}:${liveBoss.hp}:${(liveBoss.assigned_npcs || []).join(',')}`;
        if (bossCardEl.dataset.sig !== bSig) {
          bossCardEl.dataset.sig = bSig;
          const hpPct = Math.max(0, Math.min(100, Math.round((liveBoss.hp / Math.max(1, liveBoss.max_hp)) * 100)));
          const bHeroes = (liveBoss.assigned_npcs && liveBoss.assigned_npcs.length)
            ? `⚔️ ${escapeHtml(liveBoss.assigned_npcs.join(', '))}`
            : 'Sin héroes aún';
          const bossFaceMap = {
            crystal_dragon: '/static/assets/bosses/dragon_blue_face.png',
            runic_colossus: '/static/assets/bosses/samurai_red_face.png',
            abyssal_leviathan: '/static/assets/bosses/dragon_green_face.png',
            astral_phoenix: '/static/assets/bosses/tengu_red_face.png',
          };
          const faceUrl = liveBoss.face || bossFaceMap[liveBoss.kind] || '/static/assets/bosses/dragon_blue_face.png';
          bossCardEl.className = 'boss-raid-card';
          bossCardEl.innerHTML = `
            <div class="boss-head-row">
              <div class="boss-title-left">
                <img class="boss-face-img" src="${escapeHtml(faceUrl)}" alt="" />
                <span>${escapeHtml(liveBoss.name)} <small style="color:#fda4af">(♥ ${liveBoss.hp}/${liveBoss.max_hp})</small></span>
              </div>
              <button class="boss-rally-btn" id="btnRallyBossNow" type="button">📯 ¡Convocar!</button>
            </div>
            <div class="boss-hp-track"><div class="boss-hp-fill" style="width:${hpPct}%"></div></div>
            <div class="quest-meta">
              <span>${richIcons(escapeHtml(liveBoss.reward_summary || ''))}</span>
              <span class="quest-heroes">${bHeroes}</span>
            </div>`;
          document.getElementById('btnRallyBossNow').onclick = () => rallyAllToBoss();
        }
      } else {
        bossCardEl.style.display = 'none';
        bossCardEl.dataset.sig = 'calm';
      }
    }

    const relicCatalog = data.state.relic_catalog || [];
    const unlockedRelics = data.state.unlocked_relics || [];
    const relicShelfEl = document.getElementById('relicShelf');
    const relicCountEl = document.getElementById('relicCountLbl');
    if (relicCountEl) relicCountEl.textContent = `${unlockedRelics.length}/${relicCatalog.length || 8}`;
    if (relicShelfEl) {
      const rSig = unlockedRelics.join(',');
      if (relicShelfEl.dataset.sig !== rSig) {
        relicShelfEl.dataset.sig = rSig;
        relicShelfEl.innerHTML = relicCatalog.map(r => {
          const has = unlockedRelics.includes(r.id);
          return `<div class="relic-slot ${has ? 'unlocked' : ''}" title="${escapeHtml(r.icon)} ${escapeHtml(r.name)} · ${escapeHtml(r.bonus)}">${escapeHtml(r.icon)}<small>${escapeHtml(r.name.split(' ')[0])}</small></div>`;
        }).join('');
      }
    }

    const achievs = data.state.achievements || [];
    const achievStripEl = document.getElementById('achievStrip');
    const achievCountEl = document.getElementById('achievCountLbl');
    if (achievCountEl) achievCountEl.textContent = `${achievs.filter(a => a.unlocked).length}/${achievs.length || 8}`;
    if (achievStripEl) {
      const aSig = achievs.map(a => (a.unlocked ? '1' : '0')).join('');
      if (achievStripEl.dataset.sig !== aSig) {
        achievStripEl.dataset.sig = aSig;
        achievStripEl.innerHTML = achievs.map(a =>
          `<div class="achiev-slot ${a.unlocked ? 'unlocked' : ''}" title="${escapeHtml(a.icon)} ${escapeHtml(a.name)}: ${escapeHtml(a.desc)}">${escapeHtml(a.icon)}<small>${escapeHtml(a.name.split(' ')[0])}</small></div>`
        ).join('');
      }
    }

    // Open-World Quest Board (clean, calm: displays up to 2 quests)
    const activeQuests = data.state.active_quests || [];
    const questReadyEl = document.getElementById('questReadyBadge');
    if (questReadyEl) questReadyEl.textContent = `${activeQuests.length}`;
    document.getElementById('questDoneLbl').textContent = `${fmtNum(qDone)} completada${qDone === 1 ? '' : 's'}`;
    document.getElementById('btnSpawnQuest').disabled = activeQuests.length >= 2;

    const questListEl = document.getElementById('questList');
    const qSig = `${selectedNpcId}|` + activeQuests.map(q => `${q.id}:${q.steps_done}:${(q.assigned_npcs || []).join(',')}`).join('|');
    if (questListEl.dataset.sig !== qSig) {
      questListEl.dataset.sig = qSig;
      if (!activeQuests.length) {
        questListEl.innerHTML = '<div style="font-size:9.5px;color:#94a3b8;padding:4px">Explorando nuevos rumores en el valle…</div>';
      } else {
        const selFirst = sel ? sel.name.split(' ')[0] : 'Héroe';
        questListEl.innerHTML = activeQuests.map(q => {
          const pct = Math.min(100, Math.round((q.steps_done / Math.max(1, q.steps_needed)) * 100));
          const heroes = (q.assigned_npcs && q.assigned_npcs.length) ? `🏃 ${escapeHtml(q.assigned_npcs.join(', '))}` : 'Sin asignar';
          return `
            <div class="quest-card ${q.elite ? 'elite' : ''}">
              <div class="quest-top">
                <span>${escapeHtml(q.icon)} ${escapeHtml(q.title)} <small style="color:#94a3b8">(${q.steps_done}/${q.steps_needed})</small></span>
                <button class="quest-send-btn" data-qid="${escapeHtml(q.id)}" title="Enviar a ${escapeHtml(selFirst)} a esta misión">🎯 ${escapeHtml(selFirst)}</button>
              </div>
              <div class="quest-desc">${escapeHtml(q.desc)}</div>
              <div class="mini-bar"><div style="width:${pct}%;background:${q.elite ? '#fbbf24' : '#34d399'}"></div></div>
              <div class="quest-meta">
                <span>${richIcons(escapeHtml(q.reward_summary))}</span>
                <span class="quest-heroes">${heroes}</span>
              </div>
            </div>`;
        }).join('');
        questListEl.querySelectorAll('.quest-send-btn').forEach(btn => {
          btn.onclick = () => assignQuestToNpc(btn.dataset.qid, selectedNpcId);
        });
      }
    }

    const allB = [...(data.state.all_buildings || [])];
    if (nb && !allB.some(b => b.id === nb.id)) allB.push(nb);
    document.getElementById('buildCountLbl').textContent = `${built.length}`;
    const collLbl = document.getElementById('collectionSummaryLbl');
    if (collLbl) {
      const achievUnlocked = achievs.filter(a => a.unlocked).length;
      collLbl.textContent = `${built.length} obras · ${unlockedRelics.length}/8 reliquias · ${achievUnlocked}/8 logros`;
    }
    document.getElementById('buildStrip').innerHTML = allB.map(b => {
      const isDone = built.includes(b.id);
      const isNext = nb && nb.id === b.id;
      const cls = isDone ? 'done' : (isNext ? 'next' : '');
      return `<div class="b-pip ${cls}" title="${escapeHtml(b.name)} (${b.wood}🪵 ${b.stone}🪨) · ${escapeHtml(b.bonus)}">${BUILD_ICONS[b.id] || BUILD_ICONS[b.base] || '🏗️'}${b.base && /_[0-9]+$/.test(b.id) ? `<small>${b.level || 2}</small>` : ''}</div>`;
    }).join('');

    const awayDetailEl = document.getElementById('awayDetailList');
    if (awayDetailEl) {
      awayDetailEl.innerHTML = (travel.away || []).map(item =>
        `<div class="ev-item travel_depart">🌀 <strong>${escapeHtml(item.name)}</strong> · ${item.status === 'outgoing' ? 'viajando a' : 'en'} ${escapeHtml(item.destination)}</div>`
      ).join('');
    }

    document.getElementById('eventList').innerHTML = (data.events || []).map(ev =>
      `<div class="ev-item ${escapeHtml(ev.action)}">${richIcons(escapeHtml(ev.emoji))} ${richIcons(escapeHtml(ev.message || ev.action))}</div>`
    ).join('');
  }

  document.getElementById('btnTravel').onclick = () => {
    if (!selectedNpcId) return;
    startTravelTo(selectedNpcId, document.getElementById('travelDestination').value);
  };
  document.querySelectorAll('.act-btn[data-cmd]').forEach(btn => {
    btn.onclick = () => { if (selectedNpcId) sendNpcCmd(selectedNpcId, btn.dataset.cmd); };
  });
  const orderSel = document.getElementById('orderTaskSelect');
  if (orderSel) {
    orderSel.onchange = () => {
      if (selectedNpcId && orderSel.value) {
        sendNpcCmd(selectedNpcId, 'assign', orderSel.value);
      }
      orderSel.value = '';
    };
  }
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
            <code class="inline-code">"rain"</code> · <code class="inline-code">"festival"</code> · <code class="inline-code">"aurora"</code> · <code class="inline-code">"golden_age"</code> · <code class="inline-code">"boss"</code> · <code class="inline-code">"supply"</code> · <code class="inline-code">"sun"</code> · <code class="inline-code">"iot"</code>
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
      const ths = cols.map(c => `<th>${escapeHtml(c)}</th>`).join('');
      const trs = rows.map(r => `<tr>${cols.map(c => `<td title="${escapeHtml(r[c] ?? '')}">${escapeHtml(r[c] ?? 'NULL')}</td>`).join('')}</tr>`).join('');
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

  let lastPacketMs = performance.now();
  let activeEs = null;

  function setConnOnline(online) {
    const dot = document.getElementById('connDot');
    const banner = document.getElementById('connBanner');
    if (dot) dot.classList.toggle('off', !online);
    if (banner) banner.style.display = online ? 'none' : 'flex';
  }

  function connect() {
    if (activeEs) {
      try { activeEs.close(); } catch {}
    }
    const es = new EventSource('/events');
    activeEs = es;
    es.onopen = () => {
      lastPacketMs = performance.now();
      setConnOnline(true);
    };
    es.onmessage = ev => {
      lastPacketMs = performance.now();
      setConnOnline(true);
      try { updateHud(JSON.parse(ev.data)); } catch (err) { console.error('HUD update error:', err); }
    };
    es.onerror = () => {
      setConnOnline(false);
    };
  }
  connect();

  // Watchdog: if SSE drops (e.g. VM IP/network interruption), show live warning banner,
  // poll /api/state as fallback, and re-open EventSource automatically when reachable!
  setInterval(async () => {
    const stale = performance.now() - lastPacketMs > 4500;
    if (!stale) return;
    setConnOnline(false);
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        lastPacketMs = performance.now();
        setConnOnline(true);
        updateHud(data);
        if (!activeEs || activeEs.readyState === EventSource.CLOSED) connect();
      }
    } catch {
      if (activeEs && activeEs.readyState === EventSource.CLOSED) connect();
    }
  }, 2200);
})();
