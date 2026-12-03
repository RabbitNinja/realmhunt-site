// RealmHunt — three.js scenes for the landing page.
//
//  1. Hero sparkles: a transparent overlay of drifting embers over the banner art
//     that scatter away from the pointer.
//  2. The Realm: a full-bleed 3D stage — dusk sky, AR scan grid, floating islands,
//     GPS treasure pins and a tappable golden relic, with bloom.
//
// Both scenes pause when offscreen or when the tab is hidden, and render a single
// still frame when the visitor prefers reduced motion.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSmall = () => window.innerWidth < 700;
const maxDPR = () => Math.min(window.devicePixelRatio || 1, isSmall() ? 1.5 : 2);

// Pointer in normalized viewport coords (-1..1, y up), shared by both scenes.
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
window.addEventListener('pointermove', (e) => {
  pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
}, { passive: true });

// Runs `tick(dt, t)` every frame while `el` is on screen and the tab is visible.
function runWhileVisible(el, tick) {
  let onScreen = false;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  const loop = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;
    tick(dt, t);
    raf = requestAnimationFrame(loop);
  };
  const sync = () => {
    const should = onScreen && !document.hidden;
    if (should && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    if (!should && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync(); }).observe(el);
  document.addEventListener('visibilitychange', sync);
}

function makeRenderer(canvas, alpha) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' });
  renderer.setPixelRatio(maxDPR());
  return renderer;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const PALETTE = {
  gold: 0xffd34d,
  ember: 0xffa53d,
  cyan: 0x4fc3f7,
  pink: 0xe94560,
  magenta: 0xd36bff,
};

/* ------------------------------------------------------------------ */
/* 1. Hero sparkles                                                    */
/* ------------------------------------------------------------------ */

function initHeroSparkles() {
  const header = document.querySelector('header.hero');
  const canvas = document.getElementById('hero-fx');
  const img = header?.querySelector('.hero-img');
  if (!header || !canvas) return;

  const renderer = makeRenderer(canvas, true);
  const scene = new THREE.Scene();
  const camera = new THREE.Camera(); // the shader writes clip space directly

  const COUNT = isSmall() ? 90 : 180;
  const pos = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT);
  const speed = new Float32Array(COUNT);
  const size = new Float32Array(COUNT);
  const color = new Float32Array(COUNT * 3);
  const choices = [PALETTE.gold, PALETTE.gold, PALETTE.ember, PALETTE.cyan, PALETTE.magenta].map((c) => new THREE.Color(c));
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = Math.random() * 2 - 1;
    pos[i * 3 + 1] = Math.random() * 2.2;
    seed[i] = Math.random();
    speed[i] = 0.04 + Math.random() * 0.1;
    size[i] = 3 + Math.random() * 7;
    const c = choices[(Math.random() * choices.length) | 0];
    color.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));

  const uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uPR: { value: renderer.getPixelRatio() },
    uMouse: { value: new THREE.Vector2(9, 9) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uAspect, uPR;
      uniform vec2 uMouse;
      attribute float aSeed, aSpeed, aSize;
      attribute vec3 aColor;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 p = vec2(position.x * uAspect, mod(position.y + uTime * aSpeed, 2.2) - 1.1);
        p.x += sin(uTime * 0.7 + aSeed * 20.0) * 0.04;
        vec2 d = p - vec2(uMouse.x * uAspect, uMouse.y);
        float dist = length(d);
        p += (d / max(dist, 1e-4)) * smoothstep(0.45, 0.0, dist) * 0.22;
        gl_Position = vec4(p.x / uAspect, p.y, 0.0, 1.0);
        float tw = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 40.0);
        gl_PointSize = aSize * uPR * (0.6 + tw * 0.6);
        vColor = aColor;
        vAlpha = tw * smoothstep(1.1, 0.5, p.y) * smoothstep(-1.1, -0.7, p.y);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vColor * 1.4, a * vAlpha);
      }`,
  });
  scene.add(new THREE.Points(geo, mat));

  const resize = () => {
    const { width, height } = header.getBoundingClientRect();
    renderer.setPixelRatio(maxDPR());
    renderer.setSize(width, height, false);
    uniforms.uAspect.value = width / height;
    uniforms.uPR.value = renderer.getPixelRatio();
    if (reducedMotion) renderer.render(scene, camera);
  };
  new ResizeObserver(resize).observe(header);
  resize();

  // Pointer position relative to the banner, so embers dodge the cursor.
  const local = new THREE.Vector2(9, 9);
  header.addEventListener('pointermove', (e) => {
    const r = header.getBoundingClientRect();
    local.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
  });
  header.addEventListener('pointerleave', () => local.set(9, 9));

  if (reducedMotion) { uniforms.uTime.value = 3; renderer.render(scene, camera); return; }

  runWhileVisible(header, (dt, t) => {
    uniforms.uTime.value = t;
    uniforms.uMouse.value.lerp(local, 0.12);
    // Gentle parallax on the artwork itself.
    if (img) img.style.transform = `scale(1.06) translate(${(-pointer.x * 1.2).toFixed(3)}%, ${(pointer.y * 0.9).toFixed(3)}%)`;
    renderer.render(scene, camera);
  });
}

/* ------------------------------------------------------------------ */
/* 2. The Realm stage                                                  */
/* ------------------------------------------------------------------ */

function makeSky() {
  const geo = new THREE.SphereGeometry(400, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x070a24) },
      uMid: { value: new THREE.Color(0x25184a) },
      uHorizon: { value: new THREE.Color(0x4a2558) },
      uSun: { value: new THREE.Color(0xff8a3d) },
      uSunDir: { value: new THREE.Vector3(0.35, 0.04, -1).normalize() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uHorizon, uSun, uSunDir;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
        col = mix(col, uTop, smoothstep(0.2, 0.75, h));
        float sun = max(dot(vDir, uSunDir), 0.0);
        col += uSun * pow(sun, 5.0) * smoothstep(0.45, -0.02, h) * 1.4;
        col += uSun * pow(sun, 60.0) * 1.5;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

function makeStars() {
  const COUNT = 1800;
  const pos = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y) * 0.9 + 0.08;
    v.normalize().multiplyScalar(350);
    pos.set([v.x, v.y, v.z], i * 3);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime, uPR;
      attribute float aSeed;
      varying float vA;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        float tw = 0.5 + 0.5 * sin(uTime * (0.6 + aSeed * 2.5) + aSeed * 60.0);
        vA = (0.25 + 0.75 * tw) * smoothstep(0.0, 0.3, normalize(position).y);
        gl_PointSize = (1.0 + aSeed * aSeed * 2.6) * uPR;
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), smoothstep(0.5, 0.1, d) * vA);
      }`,
  });
  return new THREE.Points(geo, mat);
}

function makeGround(pins, fogColor) {
  const geo = new THREE.PlaneGeometry(500, 500, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPins: { value: pins },
      uCyan: { value: new THREE.Color(PALETTE.cyan) },
      uPink: { value: new THREE.Color(PALETTE.pink) },
      uFog: { value: fogColor },
    },
    vertexShader: /* glsl */`
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uPins[4];
      uniform vec3 uCyan, uPink, uFog;
      varying vec3 vW;
      void main() {
        vec2 g = vW.xz / 3.0;
        vec2 grid = abs(fract(g - 0.5) - 0.5) / fwidth(g);
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);
        float dist = length(vW.xz);

        // Scan wave rolling outward from the relic.
        float r = fract(dist * 0.045 - uTime * 0.22);
        float scan = smoothstep(0.0, 0.015, r) * smoothstep(0.07, 0.0, r) * smoothstep(55.0, 3.0, dist);

        // Ping rings around each treasure pin.
        float ping = 0.0;
        for (int i = 0; i < 4; i++) {
          float dp = length(vW.xz - uPins[i].xz);
          float t = fract(uTime * 0.45 + float(i) * 0.27);
          ping += smoothstep(0.18, 0.0, abs(dp - t * 5.0)) * (1.0 - t);
          ping += smoothstep(0.9, 0.0, dp) * 0.35;
        }

        vec3 col = vec3(0.035, 0.025, 0.07);
        col += uCyan * line * 0.28 * smoothstep(70.0, 4.0, dist) * (1.0 + scan * 3.0);
        col += uCyan * scan * 0.55;
        col += uPink * ping * 1.2;

        float fogF = smoothstep(25.0, 150.0, distance(cameraPosition, vW));
        col = mix(col, uFog, fogF);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

function makeIsland(rng) {
  const group = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x5a4670, roughness: 0.95, flatShading: true });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x5fae4a, roughness: 0.8, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4f, roughness: 0.8, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3a26, roughness: 1, flatShading: true });

  const rock = new THREE.Mesh(new THREE.ConeGeometry(1.6, 2.8, 7, 2), rockMat);
  rock.rotation.x = Math.PI;
  rock.position.y = -1.55;
  // Rough up the underside so it reads as rock.
  const p = rock.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < 1.3) {
      p.setX(i, p.getX(i) * (0.8 + rng() * 0.4));
      p.setZ(i, p.getZ(i) * (0.8 + rng() * 0.4));
    }
  }
  rock.geometry.computeVertexNormals();
  group.add(rock);

  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.6, 0.35, 7), grassMat);
  top.position.y = 0;
  group.add(top);

  const trees = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < trees; i++) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.4, 5), trunkMat);
    trunk.position.y = 0.2;
    const h = 0.9 + rng() * 0.8;
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.38, h, 6), leafMat);
    leaves.position.y = 0.35 + h / 2;
    tree.add(trunk, leaves);
    const a = rng() * Math.PI * 2;
    const rad = rng() * 1.0;
    tree.position.set(Math.cos(a) * rad, 0.15, Math.sin(a) * rad);
    group.add(tree);
  }
  return group;
}

function makePin() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.pink, emissive: PALETTE.pink, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.2 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), mat);
  head.position.y = 1.55;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.0, 20), mat);
  tip.rotation.x = Math.PI;
  tip.position.y = 1.0;
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  core.position.set(0, 1.58, 0.3);
  const marker = new THREE.Group();
  marker.add(head, tip, core);
  group.add(marker);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.38, 9, 20, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(PALETTE.pink) } },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() { gl_FragColor = vec4(uColor, pow(1.0 - vUv.y, 2.5) * 0.2); }`,
    }),
  );
  beam.position.y = 4.5;
  group.add(beam);
  group.userData.marker = marker;
  return group;
}

function makeRelic(glowTex) {
  const relic = new THREE.Group();

  const gemGeo = new THREE.OctahedronGeometry(1.25, 0);
  gemGeo.scale(1, 1.55, 1);
  const gem = new THREE.Mesh(gemGeo, new THREE.MeshStandardMaterial({
    color: 0xffc83d, emissive: 0xff8a1a, emissiveIntensity: 0.55,
    metalness: 0.75, roughness: 0.18, flatShading: true,
  }));
  relic.add(gem);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(gemGeo),
    new THREE.LineBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.85 }),
  );
  edges.scale.setScalar(1.002);
  gem.add(edges);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffb53d, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.scale.setScalar(7);
  relic.add(glow);

  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.035, 8, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.cyan).multiplyScalar(2.2) }));
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.028, 8, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.magenta).multiplyScalar(2.0) }));
  ringA.rotation.x = Math.PI / 2.4;
  ringB.rotation.x = Math.PI / 1.8;
  ringB.rotation.y = 0.5;
  relic.add(ringA, ringB);

  // Orbiting shards.
  const shards = new THREE.Group();
  const shardMat = new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffc04d, emissiveIntensity: 1.2, flatShading: true });
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Mesh(new THREE.TetrahedronGeometry(0.16 + Math.random() * 0.12), shardMat);
    const a = (i / 9) * Math.PI * 2;
    s.position.set(Math.cos(a) * 3.6, Math.sin(a * 2) * 0.6, Math.sin(a) * 3.6);
    s.userData.spin = 1 + Math.random() * 2;
    shards.add(s);
  }
  relic.add(shards);

  // Invisible, generous hit target so the relic is easy to tap on a phone.
  const hit = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  relic.add(hit);

  const light = new THREE.PointLight(0xffb347, 60, 30, 2);
  relic.add(light);

  return { relic, gem, glow, ringA, ringB, shards, hit, light };
}

function makeFireflies(count) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const color = new Float32Array(count * 3);
  const choices = [PALETTE.gold, PALETTE.gold, PALETTE.ember, PALETTE.cyan].map((c) => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    pos.set([(Math.random() - 0.5) * 70, 0.4 + Math.random() * 13, -45 + Math.random() * 60], i * 3);
    seed[i] = Math.random();
    const c = choices[(Math.random() * choices.length) | 0];
    color.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uPR;
      attribute float aSeed;
      attribute vec3 aColor;
      varying vec3 vColor;
      varying float vTw;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.35 + aSeed * 6.28) * 1.2;
        p.y += sin(uTime * 0.55 + aSeed * 12.0) * 0.7;
        p.z += cos(uTime * 0.3 + aSeed * 9.0) * 1.2;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vTw = 0.5 + 0.5 * sin(uTime * (1.2 + aSeed * 2.0) + aSeed * 40.0);
        gl_PointSize = (90.0 + aSeed * 70.0) * uPR * (0.4 + vTw * 0.8) / -mv.z;
        vColor = aColor;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vColor * (1.0 + vTw * 1.5), a * a * (0.25 + 0.75 * vTw));
      }`,
  });
  return new THREE.Points(geo, mat);
}

function makeBurst(count) {
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const choices = [PALETTE.gold, PALETTE.gold, PALETTE.cyan, PALETTE.magenta, PALETTE.pink].map((c) => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 7);
    v.y += 3;
    vel.set([v.x, v.y, v.z], i * 3);
    const c = choices[(Math.random() * choices.length) | 0];
    color.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const uniforms = { uT: { value: 99 }, uPR: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uT, uPR;
      attribute vec3 aVel, aColor;
      varying vec3 vColor;
      varying float vA;
      void main() {
        float t = uT;
        float drag = (1.0 - exp(-2.2 * t)) / 2.2;
        vec3 p = aVel * drag + vec3(0.0, -2.2 * t * t, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = clamp(1.0 - t / 1.8, 0.0, 1.0);
        gl_PointSize = 160.0 * uPR * vA / -mv.z;
        vColor = aColor;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vColor * 2.0, smoothstep(0.5, 0.0, d) * vA);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, uniforms };
}

function initRealm() {
  const section = document.getElementById('realm');
  const canvas = document.getElementById('realm-canvas');
  if (!section || !canvas) return;

  const renderer = makeRenderer(canvas, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color(0x4a2558);
  scene.fog = new THREE.Fog(fogColor, 40, 175);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);

  const glowTex = glowTexture();

  scene.add(makeSky());
  const stars = makeStars();
  scene.add(stars);

  // Moon.
  const moon = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1c4).multiplyScalar(1.6), fog: false }));
  moon.position.set(95, 70, -230);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  moonGlow.scale.setScalar(40);
  moonGlow.position.copy(moon.position);
  scene.add(moon, moonGlow);

  // Lights.
  scene.add(new THREE.HemisphereLight(0x7a6be0, 0x1a0f2a, 1.1));
  const sunLight = new THREE.DirectionalLight(0xffa060, 2.4);
  sunLight.position.set(20, 12, -40);
  scene.add(sunLight);
  const fill = new THREE.DirectionalLight(0x8fb8ff, 0.7);
  fill.position.set(-10, 8, 20);
  scene.add(fill);

  // Distant mountain range: a jagged low-poly ridge, two layers for depth.
  const ridge = (z, height, color, seedOffset) => {
    const W = 520, N = 64;
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2, -5);
    for (let i = 0; i <= N; i++) {
      const x = -W / 2 + (i / N) * W;
      const n = Math.sin(i * 0.55 + seedOffset) * 0.5 + Math.sin(i * 1.7 + seedOffset * 2) * 0.3 + Math.sin(i * 0.19) * 0.4;
      shape.lineTo(x, Math.max(1, height * (0.55 + n * 0.5) + (i % 2 ? -height * 0.18 : 0)));
    }
    shape.lineTo(W / 2, -5);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color }));
    mesh.position.z = z;
    return mesh;
  };
  scene.add(ridge(-165, 34, 0x2a1840, 1.3), ridge(-120, 20, 0x1a1030, 4.1));

  // Treasure pins and the AR grid they sit on.
  const pinSpots = [new THREE.Vector3(-9, 0, -5), new THREE.Vector3(12, 0, -13), new THREE.Vector3(-17, 0, -24), new THREE.Vector3(6.5, 0, -2)];
  scene.add(makeGround(pinSpots, fogColor));
  const pins = pinSpots.map((p, i) => {
    const pin = makePin();
    pin.position.copy(p);
    pin.userData.phase = i * 1.7;
    scene.add(pin);
    return pin;
  });

  // Floating islands.
  let s = 7;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const islandSpots = [
    [-14, 9, -18, 1.4], [16, 11.5, -26, 1.8], [-27, 14, -45, 2.4],
    [30, 7, -50, 2.0], [5, 17, -60, 2.6], [-6, 6.5, -32, 0.9],
  ];
  const islands = islandSpots.map(([x, y, z, sc], i) => {
    const isl = makeIsland(rng);
    isl.position.set(x, y, z);
    isl.scale.setScalar(sc);
    isl.rotation.y = rng() * Math.PI;
    isl.userData = { y, phase: i * 1.3 };
    scene.add(isl);
    return isl;
  });

  const R = makeRelic(glowTex);
  R.relic.position.set(0, 3.4, 0);
  scene.add(R.relic);

  const fireflies = makeFireflies(isSmall() ? 160 : 320);
  scene.add(fireflies);

  const burst = makeBurst(220);
  burst.points.position.copy(R.relic.position);
  scene.add(burst.points);

  // Post-processing.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.55, 0.72);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let aspect = 1;
  const resize = () => {
    const { width, height } = section.getBoundingClientRect();
    aspect = width / height;
    renderer.setPixelRatio(maxDPR());
    renderer.setSize(width, height, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    stars.material.uniforms.uPR.value = pr;
    fireflies.material.uniforms.uPR.value = pr;
    burst.uniforms.uPR.value = pr;
    if (reducedMotion) frame(0, 4);
  };

  // Scroll progress of the stage through the viewport: 0 entering, 1 leaving.
  const scrollProgress = () => {
    const r = section.getBoundingClientRect();
    const vh = window.innerHeight;
    return THREE.MathUtils.clamp((vh - r.top) / (vh + r.height), 0, 1);
  };

  // Tap the relic.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const toast = document.getElementById('relic-toast');
  const hint = document.getElementById('relic-hint');
  let found = 0;
  let spinBoost = 0;
  let burstT = 99;
  let hovering = false;
  const hitTest = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(R.hit).length > 0;
  };
  canvas.addEventListener('pointermove', (e) => {
    hovering = hitTest(e);
    canvas.style.cursor = hovering ? 'pointer' : '';
  });
  canvas.addEventListener('pointerleave', () => { hovering = false; });
  canvas.addEventListener('click', (e) => {
    if (!hitTest(e)) return;
    found += 1;
    spinBoost = 14;
    burstT = 0;
    if (hint) hint.classList.add('gone');
    if (toast) {
      toast.textContent = found === 1 ? 'Relic found! ✦ +1' : `Relic found! ✦ ×${found}`;
      toast.classList.remove('show');
      void toast.offsetWidth; // restart the animation
      toast.classList.add('show');
    }
  });

  const lookAt = new THREE.Vector3();
  let gemScale = 1;

  function frame(dt, t) {
    pointer.x += (pointer.tx - pointer.x) * Math.min(dt * 3, 1);
    pointer.y += (pointer.ty - pointer.y) * Math.min(dt * 3, 1);
    const p = scrollProgress();

    // Camera: dolly in and drift down as the stage scrolls through; pointer parallax.
    const narrow = aspect < 1 ? (1 / aspect - 1) * 9 : 0;
    const orbit = (p - 0.5) * 0.5 + pointer.x * 0.12;
    const dist = 17 - p * 5 + narrow;
    camera.position.set(Math.sin(orbit) * dist, 5.6 - p * 2.2 + pointer.y * 0.9, Math.cos(orbit) * dist);
    lookAt.set(0, 5.4 - p * 0.8, 0);
    camera.lookAt(lookAt);

    // Relic.
    spinBoost *= Math.exp(-dt * 2.2);
    R.gem.rotation.y += dt * (0.6 + spinBoost);
    R.relic.position.y = 3.4 + Math.sin(t * 1.1) * 0.25;
    gemScale += ((hovering ? 1.12 : 1) + Math.min(spinBoost, 14) * 0.02 - gemScale) * Math.min(dt * 8, 1);
    R.gem.scale.setScalar(gemScale);
    R.ringA.rotation.z = t * 0.5;
    R.ringB.rotation.z = -t * 0.35;
    R.ringA.rotation.x = Math.PI / 2.4 + Math.sin(t * 0.4) * 0.15;
    R.shards.rotation.y = t * 0.25 + spinBoost * 0.02;
    R.shards.children.forEach((c) => { c.rotation.x += dt * c.userData.spin; c.rotation.y += dt * c.userData.spin; });
    const pulse = 0.85 + Math.sin(t * 2.2) * 0.1 + spinBoost * 0.03;
    R.glow.scale.setScalar(7 * pulse);
    R.light.intensity = 60 * pulse;

    burstT += dt;
    burst.uniforms.uT.value = burstT;
    burst.points.visible = burstT < 2;
    burst.points.position.y = R.relic.position.y;

    pins.forEach((pin) => {
      pin.userData.marker.position.y = Math.sin(t * 1.6 + pin.userData.phase) * 0.25;
      pin.userData.marker.rotation.y = t * 0.8 + pin.userData.phase;
    });
    islands.forEach((isl) => {
      isl.position.y = isl.userData.y + Math.sin(t * 0.5 + isl.userData.phase) * 0.5;
      isl.rotation.y += dt * 0.03;
    });

    scene.traverse((o) => { if (o.material?.uniforms?.uTime) o.material.uniforms.uTime.value = t; });

    composer.render(dt);
  }

  new ResizeObserver(resize).observe(section);
  resize();

  if (reducedMotion) {
    window.addEventListener('scroll', () => frame(0, 4), { passive: true });
    return;
  }
  runWhileVisible(section, frame);
}

/* ------------------------------------------------------------------ */

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch {
    return false;
  }
}

if (webglAvailable()) {
  try {
    initHeroSparkles();
    initRealm();
    document.documentElement.classList.add('webgl');
  } catch (err) {
    console.warn('RealmHunt 3D disabled:', err);
  }
}
