// RealmHunt — playful 3D touches for the landing page.
//
//  1. Tilt: phone frames and pet cards lean toward the pointer with a glare (CSS 3D, no WebGL).
//  2. Hero stickers: the floating stickers around the gameplay clip become 3D die-cut stickers
//     with a paper back, a moving shine and the site's hard drop shadow. They follow the pointer,
//     drift on scroll and flip when tapped.
//  3. Treasure bursts: tapping a sticker, a pet or "Join the beta" throws toon-shaded coins, gems
//     and stars with ink outlines that match the site's chunky style.
//
// three.js loads with a dynamic import, so if the CDN is unreachable the page stays exactly as it
// was (CSS floaties, no bursts). Everything follows the day/dusk theme set by theme.js, and motion
// is skipped for visitors who prefer reduced motion.

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const root = document.documentElement;
const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();

/* ------------------------------------------------------------------ */
/* 1. Tilt                                                             */
/* ------------------------------------------------------------------ */

function initTilt() {
  if (reducedMotion || !canHover) return;
  document.querySelectorAll('.clip, .shot, .phone, .pets .card').forEach((el) => {
    el.classList.add('tilt');
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--rx', `${((0.5 - y) * 12).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${((x - 0.5) * 14).toFixed(2)}deg`);
      el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  });
}

initTilt();

/* ------------------------------------------------------------------ */
/* three.js                                                            */
/* ------------------------------------------------------------------ */

function makeRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

function onThemeChange(fn) {
  new MutationObserver(fn).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  fn();
}

/* ------------------------------------------------------------------ */
/* 3. Treasure bursts                                                  */
/* ------------------------------------------------------------------ */

function initBursts() {
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-burst';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  // Orthographic camera in CSS pixels: x right, y up (we negate screen y).
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -1000, 1000);
  camera.position.z = 500;

  // Intensities are scaled by PI: three.js lights divide by it, and we want CSS-true colours
  // on faces turned toward the light.
  scene.add(new THREE.AmbientLight(0xffffff, 0.62 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.55 * Math.PI);
  sun.position.set(-0.6, 1, 0.9);
  scene.add(sun);

  // Three-step ramp for a flat, cel-shaded look.
  const ramp = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;

  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.45 : 1;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
  }
  const coinGeo = new THREE.CylinderGeometry(1, 1, 0.28, 28).rotateX(Math.PI / 2);
  const gemGeo = new THREE.OctahedronGeometry(1, 0).scale(0.85, 1.15, 0.85);
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.38, bevelEnabled: false }).center();

  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x23402f, side: THREE.BackSide });
  const KINDS = {
    coin: { geo: coinGeo, outline: 0.16, colors: () => [css('--reward')] },
    gem: { geo: gemGeo, outline: 0.2, colors: () => [css('--special'), css('--sky'), css('--violet')] },
    star: { geo: starGeo, outline: 0.2, colors: () => [css('--reward'), css('--warm')] },
  };
  const CAP = 160;
  for (const kind of Object.values(KINDS)) {
    kind.mesh = new THREE.InstancedMesh(kind.geo, new THREE.MeshToonMaterial({ gradientMap: ramp }), CAP);
    kind.hull = new THREE.InstancedMesh(kind.geo, outlineMat, CAP);
    for (const m of [kind.mesh, kind.hull]) {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      scene.add(m);
    }
    kind.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    kind.free = Array.from({ length: CAP }, (_, i) => CAP - 1 - i);
  }

  onThemeChange(() => outlineMat.color.setStyle(css('--outline') || '#23402F'));

  let W = 1;
  let H = 1;
  const resize = () => {
    W = window.innerWidth;
    H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.right = W;
    camera.bottom = -H;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  const live = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const color = new THREE.Color();
  let raf = 0;
  let last = 0;

  function spawn(x, y, mix, count) {
    const kinds = Object.keys(mix);
    const total = kinds.reduce((a, k) => a + mix[k], 0);
    for (let i = 0; i < count; i++) {
      let pick = Math.random() * total;
      const name = kinds.find((k) => (pick -= mix[k]) < 0) || kinds[0];
      const kind = KINDS[name];
      const slot = kind.free.pop();
      if (slot === undefined) continue;
      // A fountain normally; near the top of the screen (the nav logo), spray all around
      // and slower so the treasure stays in view.
      const room = THREE.MathUtils.clamp((y - 40) / 260, 0, 1);
      const angle = THREE.MathUtils.degToRad(Math.random() < room ? 25 + Math.random() * 130 : Math.random() * 360);
      const speed = (380 + Math.random() * 480) * (0.55 + 0.45 * room);
      const colors = kind.colors();
      color.setStyle(colors[(Math.random() * colors.length) | 0] || '#F2B100');
      kind.mesh.setColorAt(slot, color);
      kind.mesh.instanceColor.needsUpdate = true;
      live.push({
        kind, slot,
        x, y: -y, z: (Math.random() - 0.5) * 120,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        wx: (Math.random() - 0.5) * 14, wy: (Math.random() - 0.5) * 14, wz: (Math.random() - 0.5) * 6,
        size: (name === 'coin' ? 11 : 10) + Math.random() * 6,
        age: 0,
        life: 1.3 + Math.random() * 0.7,
      });
    }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      b.age += dt;
      b.vy -= 1500 * dt;
      b.vx *= 1 - 0.6 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rx += b.wx * dt; b.ry += b.wy * dt; b.rz += b.wz * dt;
      const fade = THREE.MathUtils.clamp((b.life - b.age) / 0.3, 0, 1);
      const pop = THREE.MathUtils.clamp(b.age / 0.08, 0, 1);
      const size = b.size * fade * (0.4 + 0.6 * pop);
      q.setFromEuler(e.set(b.rx, b.ry, b.rz));
      p.set(b.x, b.y, b.z);
      b.kind.mesh.setMatrixAt(b.slot, m4.compose(p, q, s.setScalar(size)));
      // Ink outline: the same shape, slightly larger, back faces only.
      b.kind.hull.setMatrixAt(b.slot, m4.compose(p, q, s.setScalar(size * (1 + b.kind.outline))));
      if (b.age >= b.life) {
        b.kind.mesh.setMatrixAt(b.slot, m4.makeScale(0, 0, 0));
        b.kind.hull.setMatrixAt(b.slot, m4.makeScale(0, 0, 0));
        b.kind.free.push(b.slot);
        live.splice(i, 1);
      }
    }
    for (const kind of Object.values(KINDS)) {
      kind.mesh.count = kind.hull.count = CAP;
      kind.mesh.instanceMatrix.needsUpdate = true;
      kind.hull.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);
    if (live.length) {
      raf = requestAnimationFrame(tick);
    } else {
      raf = 0;
      renderer.clear();
    }
  }

  return { spawn };
}

// What a tap on each kind of sticker throws.
function burstFor(src) {
  if (/treasure_chest/.test(src)) return [{ coin: 5, gem: 3, star: 2 }, 42];
  if (/gem/.test(src)) return [{ gem: 1 }, 18];
  if (/coin/.test(src)) return [{ coin: 1 }, 18];
  if (/star|sparkles|crown/.test(src)) return [{ star: 3, gem: 1 }, 18];
  if (/pet-/.test(src)) return [{ star: 2, gem: 1 }, 20];
  return [{ coin: 2, gem: 1, star: 1 }, 16];
}

function initBurstTriggers(burst) {
  document.addEventListener('click', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    const img = target.closest('img[src*="img/stickers/"], img[src*="img/pet-"]');
    const btn = target.closest('.btn.primary');
    if (img) {
      const r = img.getBoundingClientRect();
      const [mix, count] = burstFor(img.getAttribute('src'));
      burst.spawn(r.left + r.width / 2, r.top + r.height / 2, mix, count);
      img.classList.remove('boing');
      void img.offsetWidth; // restart the squash animation
      img.classList.add('boing');
    } else if (btn) {
      burst.spawn(ev.clientX, ev.clientY, { coin: 3, gem: 1 }, 26);
    }
  });
}

/* ------------------------------------------------------------------ */
/* 2. Hero stickers                                                    */
/* ------------------------------------------------------------------ */

// Positions are fractions of the hero visual's box (the gameplay clip column); size is in CSS px.
const HERO_STICKERS = [
  { src: '/img/stickers/gem.png', at: [0.9, 0.05], size: 72, depth: 1.6 },
  { src: '/img/stickers/coin.png', at: [1.0, 0.43], size: 60, depth: 0.9 },
  { src: '/img/stickers/paw.png', at: [0.06, 0.12], size: 56, depth: 1.2 },
  { src: '/img/stickers/star_glow.png', at: [0.03, 0.52], size: 50, depth: 2.0 },
  { src: '/img/stickers/egg.png', at: [0.95, 0.76], size: 50, depth: 0.5 },
  { src: '/img/stickers/crown.png', at: [0.2, -0.03], size: 44, depth: 0.3 },
];

function initHeroStickers(burst) {
  const hero = document.querySelector('header.hero');
  const visual = hero?.querySelector('.hero-visual');
  if (!hero || !visual) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'fx-hero';
  canvas.setAttribute('aria-hidden', 'true');
  hero.appendChild(canvas);

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const FOV = 30;
  const DIST = 12;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = DIST;

  const uniformsShared = {
    uBack: { value: new THREE.Color() },
    uShadow: { value: new THREE.Color() },
  };
  onThemeChange(() => {
    uniformsShared.uBack.value.setStyle(css('--surface') || '#FFFFFF');
    uniformsShared.uShadow.value.setStyle(css('--outline') || '#23402F');
  });

  const vertexShader = /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  // Front: the sticker art with a shine band that sweeps as it turns. Back: plain paper.
  const stickerFrag = /* glsl */`
    uniform sampler2D map;
    uniform vec3 uBack;
    uniform float uSheen;
    varying vec2 vUv;
    void main() {
      vec2 uv = gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y);
      vec4 tex = texture2D(map, uv);
      if (tex.a < 0.01) discard;
      if (!gl_FrontFacing) { gl_FragColor = vec4(uBack * 0.94, tex.a); return; }
      float band = smoothstep(0.16, 0.0, abs((vUv.x + vUv.y) * 0.5 - uSheen));
      gl_FragColor = vec4(tex.rgb + band * 0.32, tex.a);
    }`;
  const shadowFrag = /* glsl */`
    uniform sampler2D map;
    uniform vec3 uShadow;
    varying vec2 vUv;
    void main() {
      float a = texture2D(map, vUv).a;
      if (a < 0.01) discard;
      gl_FragColor = vec4(uShadow, a * 0.22);
    }`;

  const loader = new THREE.TextureLoader();
  const stickers = [];
  let loaded = 0;

  HERO_STICKERS.forEach((def, i) => {
    loader.load(def.src, (tex) => {
      tex.anisotropy = 4;
      const aspect = tex.image.width / tex.image.height;
      const geo = new THREE.PlaneGeometry(aspect, 1);
      const front = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { ...uniformsShared, map: { value: tex }, uSheen: { value: 0.5 } },
        vertexShader, fragmentShader: stickerFrag,
        transparent: true, side: THREE.DoubleSide, depthWrite: false,
      }));
      const shadow = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { ...uniformsShared, map: { value: tex } },
        vertexShader, fragmentShader: shadowFrag,
        transparent: true, depthWrite: false,
      }));
      front.renderOrder = 10 + i * 2 + 1;
      shadow.renderOrder = 10 + i * 2;
      scene.add(shadow, front);
      stickers.push({ def, front, shadow, phase: i * 1.37, flip: 1, flipFrom: 0, hover: 0, x: 0, y: 0, unit: 1 });
      if (++loaded === HERO_STICKERS.length) { layout(); root.classList.add('fx-hero-ready'); }
    });
  });

  // Map CSS px inside the hero to world units at a sticker's depth.
  let W = 1;
  let H = 1;
  const unitAt = (z) => (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * (DIST - z)) / H;

  function layout() {
    const hr = hero.getBoundingClientRect();
    const vr = visual.getBoundingClientRect();
    W = hr.width;
    H = hr.height;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const small = W < 600;
    for (const s of stickers) {
      const size = s.def.size * (small ? 0.85 : 1);
      const px = THREE.MathUtils.clamp(vr.left - hr.left + s.def.at[0] * vr.width, size * 0.55, W - size * 0.55);
      const py = vr.top - hr.top + s.def.at[1] * vr.height;
      s.unit = unitAt(s.def.depth);
      s.x = (px - W / 2) * s.unit;
      s.y = -(py - H / 2) * s.unit;
      s.front.scale.setScalar(size * s.unit);
      s.shadow.scale.setScalar(size * s.unit);
    }
  }
  new ResizeObserver(layout).observe(hero);

  // Pointer, relative to the viewport, eased.
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
  }, { passive: true });

  // Tapping a 3D sticker flips it and throws treasure. The canvas ignores pointer events so the
  // hero's links and video keep working; we hit-test from the hero instead.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitAt = (e) => {
    if (e.target instanceof Element && e.target.closest('a, button, .chip')) return null;
    const r = hero.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(stickers.map((s) => s.front));
    // Ignore clicks on the transparent corners of a sticker's quad.
    for (const h of hits) {
      const s = stickers.find((st) => st.front === h.object);
      const img = s.front.material.uniforms.map.value.image;
      if (alphaAt(img, h.uv) > 0.3) return s;
    }
    return null;
  };
  let hovered = null;
  hero.addEventListener('pointermove', (e) => {
    hovered = hitAt(e);
    hero.style.cursor = hovered ? 'pointer' : '';
  });
  hero.addEventListener('pointerleave', () => { hovered = null; hero.style.cursor = ''; });
  hero.addEventListener('click', (e) => {
    const s = hitAt(e);
    if (!s) return;
    s.flipFrom = s.front.rotation.y;
    s.flip = 0;
    const [mix, count] = burstFor(s.def.src);
    burst.spawn(e.clientX, e.clientY, mix, count);
  });

  const ease = (t) => 1 - Math.pow(1 - t, 3);
  let onScreen = true;
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; }).observe(hero);

  let last = performance.now();
  let t = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!onScreen || document.hidden || !stickers.length) { last = now; return; }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;
    pointer.x += (pointer.tx - pointer.x) * Math.min(dt * 4, 1);
    pointer.y += (pointer.ty - pointer.y) * Math.min(dt * 4, 1);
    const scroll = Math.min(window.scrollY, H);

    for (const s of stickers) {
      const d = s.def.depth;
      s.hover += ((hovered === s ? 1 : 0) - s.hover) * Math.min(dt * 10, 1);
      // Bob, follow the pointer by depth, and drift up at different speeds as the page scrolls.
      const x = s.x + pointer.x * 10 * d * s.unit;
      const y = s.y + Math.sin(t * 1.1 + s.phase) * 7 * s.unit + pointer.y * 8 * d * s.unit + scroll * 0.12 * d * s.unit;
      s.front.position.set(x, y, d);
      let ry = Math.sin(t * 0.7 + s.phase) * 0.35 + pointer.x * 0.45;
      if (s.flip < 1) {
        s.flip = Math.min(s.flip + dt / 0.9, 1);
        ry = s.flipFrom + (ry + Math.PI * 2 - s.flipFrom) * ease(s.flip);
      }
      s.front.rotation.set(
        Math.sin(t * 0.5 + s.phase) * 0.18 - pointer.y * 0.3,
        ry,
        Math.sin(t * 0.8 + s.phase * 2) * 0.08,
      );
      const lift = 1 + s.hover * 0.12 + (s.flip < 1 ? Math.sin(s.flip * Math.PI) * 0.25 : 0);
      s.front.scale.setScalar(s.def.size * (W < 600 ? 0.85 : 1) * s.unit * lift);
      s.front.material.uniforms.uSheen.value = 0.5 + Math.sin(ry) * 0.9;
      // Hard offset shadow, like the site's cards, that grows as the sticker lifts.
      s.shadow.position.set(x + (3 + 5 * lift) * s.unit, y - (5 + 7 * lift) * s.unit, d - 0.05);
      s.shadow.rotation.copy(s.front.rotation);
      s.shadow.scale.copy(s.front.scale);
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

// Alpha of an image at a UV, read from a small cached copy, for precise hit tests.
const alphaCache = new WeakMap();
function alphaAt(img, uv) {
  let data = alphaCache.get(img);
  if (!data) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 64, 64);
    data = g.getImageData(0, 0, 64, 64).data;
    alphaCache.set(img, data);
  }
  const x = Math.min(63, Math.max(0, Math.floor(uv.x * 64)));
  const y = Math.min(63, Math.max(0, Math.floor((1 - uv.y) * 64)));
  return data[(y * 64 + x) * 4 + 3] / 255;
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

// Runs last so every declaration above is initialised before the await resumes.
let THREE;
try {
  const probe = document.createElement('canvas');
  if (!reducedMotion && probe.getContext('webgl2')) THREE = await import('three');
} catch (err) {
  console.warn('RealmHunt 3D effects disabled:', err);
}

if (THREE) {
  // Colours come straight from the CSS palette, so skip linear-space conversion everywhere.
  THREE.ColorManagement.enabled = false;
  try {
    const burst = initBursts();
    initHeroStickers(burst);
    initBurstTriggers(burst);
    root.classList.add('fx');
  } catch (err) {
    console.warn('RealmHunt 3D effects disabled:', err);
  }
}
