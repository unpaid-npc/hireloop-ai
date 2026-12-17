/**
 * ParticleBrainCanvas — procedural WebGL particle world.
 *
 * Page contract (read from the DOM, all optional):
 *   [data-st]            scroll checkpoint section, in DOM order. Attributes:
 *                          data-o  opacity (default 1)       data-r  yaw radians (default -1.3)
 *                          data-lv learn level 0..1 (def .3)  data-bl blend fraction of section height (def .45)
 *                          data-p  "1" => fingerprint section (uses [data-print] box instead of [data-slot])
 *   [data-slot]          brain box inside a section
 *   [data-print]         fingerprint box inside a data-p section
 */
import gsap from 'gsap';
import Lenis from 'lenis';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from 'three';
import { useEffect, useRef } from 'react';

const KH = 2.2;
const FOV = 34;
const CAM_Z = 5.2;
const WORLD_H = 2 * CAM_Z * Math.tan((FOV * Math.PI) / 360); // world units visible at z=0 over one viewport height

const VERT = /* glsl */ `
attribute vec4 aA;
attribute vec3 aDir;
attribute vec3 aCol;
uniform float uTime;
uniform float uPx;
uniform float uLearn;
uniform float uScatter;
uniform float uOpacity;
uniform float uRipple;
varying vec3 vCol;
varying float vAlpha;
varying float vR;
varying float vAng;
void main() {
  vec3 p = position + aDir * uScatter * (0.35 + 0.65 * aA.z);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float edge = uLearn * 1.04;
  float lit = 1.0 - smoothstep(edge - 0.04, edge, aA.x);
  vec3 c = mix(vec3(0.0588, 0.2902, 0.1725), aCol, lit);
  if (uRipple > 0.5) {
    float rp = fract(aA.w * 0.62 - uTime * 0.11);
    float band = smoothstep(0.0, 0.06, rp) * (1.0 - smoothstep(0.06, 0.28, rp));
    c = mix(c, vec3(0.937, 0.906, 0.831), band * 0.85);
    lit = max(lit, band);
  }
  vCol = c;
  vAlpha = uOpacity * (0.52 + 0.38 * lit);
  vR = aA.z;
  float dirSign = mod(floor(aA.z * 977.0), 2.0) * 2.0 - 1.0;
  vAng = fract(aA.z * 91.7) * 6.2831853 + uTime * (0.25 + aA.y * 0.5) * dirSign;
  gl_PointSize = (1.75 + aA.y * 1.55) * uPx * (5.4 / -mv.z) * 1.6;
}
`;

const FRAG = /* glsl */ `
precision mediump float;
varying vec3 vCol;
varying float vAlpha;
varying float vR;
varying float vAng;
float sdTri(vec2 p) {
  const float k = 1.7320508;
  p.x = abs(p.x) - 1.0;
  p.y = p.y + 1.0 / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0, 0.0);
  return -length(p) * sign(p.y);
}
void main() {
  vec2 q = (gl_PointCoord - 0.5) * 2.0;
  float c = cos(vAng);
  float s = sin(vAng);
  q = mat2(c, -s, s, c) * q;
  float d = sdTri(q * 1.25) / 1.25;
  float a = vR > 0.62
    ? 1.0 - smoothstep(0.0, 0.07, abs(d + 0.09))
    : 1.0 - smoothstep(-0.02, 0.04, d);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol, a * vAlpha);
}
`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const EMERALD = hex(0x1e8a50);
const SAGE = hex(0x7fb59a);
const HAZE = hex(0xb5c27a);
const CREAM = hex(0xefe7d4);
const LIME = hex(0xd9fe9a);

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function buildGeometry(count, fill) {
  const pos = new Float32Array(count * 3);
  const aA = new Float32Array(count * 4);
  const aDir = new Float32Array(count * 3);
  const aCol = new Float32Array(count * 3);
  const rnd = mulberry32(count * 7 + 11);
  fill({ pos, aA, aDir, aCol, rnd, count });
  // Normalise to unit bounding radius
  let maxR = 0;
  for (let i = 0; i < count; i += 1) {
    maxR = Math.max(maxR, Math.hypot(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
  }
  const inv = maxR > 0 ? 1 / maxR : 1;
  for (let i = 0; i < pos.length; i += 1) pos[i] *= inv;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aA', new BufferAttribute(aA, 4));
  geo.setAttribute('aDir', new BufferAttribute(aDir, 3));
  geo.setAttribute('aCol', new BufferAttribute(aCol, 3));
  return geo;
}

function writeCommon(i, { aA, aDir, rnd }, distance) {
  aA[i * 4] = rnd(); // learn threshold (aR2)
  aA[i * 4 + 1] = rnd(); // size
  aA[i * 4 + 2] = rnd(); // shape / outline / angle seed
  aA[i * 4 + 3] = distance;
  const dx = rnd() * 2 - 1;
  const dy = rnd() * 2 - 1;
  const dz = rnd() * 2 - 1;
  const l = Math.hypot(dx, dy, dz) || 1;
  const m = 0.6 + rnd() * 1.4;
  aDir[i * 3] = (dx / l) * m;
  aDir[i * 3 + 1] = (dy / l) * m;
  aDir[i * 3 + 2] = (dz / l) * m;
}

function createBrainGeometry(count) {
  return buildGeometry(count, (ctx) => {
    const { pos, aCol, rnd } = ctx;
    const cerebellumCount = Math.floor(count * 0.07);
    let i = 0;
    while (i < count) {
      const cerebellum = i < cerebellumCount;
      // Uniform direction on sphere
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const rr = Math.sqrt(1 - u * u);
      const dx = rr * Math.cos(th);
      const dy = u;
      const dz = rr * Math.sin(th);

      // Sulci / gyri phase field
      const phase = 11 * dz + 3.2 * Math.sin(6 * dy + 2.1 * dx) + 2.2 * Math.sin(9 * dx + 4 * dz) + 4 * Math.sin(5 * dy);
      const ridge = Math.abs(Math.sin(phase)); // 1 at gyrus crown, 0 in sulcus
      // Reject-sample: denser along crowns
      if (rnd() > 0.3 + 0.7 * ridge) continue;
      const groove = Math.pow(1 - ridge, 2.5);

      let x;
      let y;
      let z;
      let side = dx >= 0 ? 1 : -1;
      if (cerebellum) {
        const k = 1 - 0.12 * groove * 1.4;
        const shell = 0.9 + rnd() * 0.1;
        x = dx * 0.55 * k * shell;
        y = -0.55 + dy * 0.3 * k * shell;
        z = -0.82 + dz * 0.38 * k * shell;
        side = 0;
      } else {
        const k = 1 - 0.1 * groove;
        const shell = 0.93 + rnd() * 0.07;
        // Hemisphere ellipsoid
        x = side * 0.5 + dx * 0.58 * k * shell;
        y = dy * (dy < 0 ? 0.5 : 0.7) * k * shell;
        z = dz * 0.98 * k * shell;
        // Temporal lobe bulge on the lower flanks
        const temporal = Math.exp(-(((z - 0.12) / 0.4) ** 2)) * Math.exp(-(((y + 0.32) / 0.22) ** 2));
        y -= 0.1 * temporal;
        x += side * 0.05 * temporal;
        // Longitudinal fissure
        if (Math.abs(x) < 0.05) x = side * 0.05;
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      // Colour
      const top = clamp01((y + 0.1) / 0.6);
      let col = mix3(EMERALD, SAGE, clamp01(0.35 * ridge + rnd() * 0.65));
      const roll = rnd();
      if (roll < 0.14) col = HAZE;
      else if (roll < 0.2) col = LIME;
      if (!cerebellum && top > 0.55 && rnd() < 0.7) col = mix3(col, CREAM, 0.7 + rnd() * 0.3);
      aCol[i * 3] = col[0];
      aCol[i * 3 + 1] = col[1];
      aCol[i * 3 + 2] = col[2];
      writeCommon(i, ctx, 0);
      i += 1;
    }
  });
}

function createFingerprintGeometry(count) {
  const RIDGES = 30;
  return buildGeometry(count, (ctx) => {
    const { pos, aCol, rnd } = ctx;
    // Ridge weights proportional to circumference
    const weights = [];
    let total = 0;
    for (let k = 1; k <= RIDGES; k += 1) {
      weights.push(k);
      total += k;
    }
    let i = 0;
    while (i < count) {
      let pick = rnd() * total;
      let k = 1;
      for (let j = 0; j < RIDGES; j += 1) {
        pick -= weights[j];
        if (pick <= 0) {
          k = j + 1;
          break;
        }
      }
      const rk = k / RIDGES;
      const th = rnd() * Math.PI * 2;
      // Broken ridge gaps (pores / minutiae)
      if (Math.sin(th * 7 + k * 2.1) > 0.93) continue;
      const warp = 1 + 0.06 * Math.sin(3 * th + k * 0.3) + 0.035 * Math.sin(5 * th - k * 0.17);
      const jitter = (rnd() - 0.5) * 0.008;
      const r = (rk + jitter) * warp;
      const cy = -0.12 * (1 - rk);
      const x = r * 0.78 * Math.cos(th);
      const y = r * Math.sin(th) + cy;
      const z = 0.12 * (1 - rk * rk) + (rnd() - 0.5) * 0.02;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      let col = mix3(LIME, HAZE, clamp01(rk * 0.8 + rnd() * 0.3));
      if (rnd() < 0.1) col = SAGE;
      aCol[i * 3] = col[0];
      aCol[i * 3 + 1] = col[1];
      aCol[i * 3 + 2] = col[2];
      writeCommon(i, ctx, rk * 2.4);
      i += 1;
    }
  });
}

function createMaterial(px, ripple) {
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPx: { value: px },
      uLearn: { value: ripple ? 2 : 0.3 },
      uScatter: { value: 1 },
      uOpacity: { value: 0 },
      uRipple: { value: ripple ? 1 : 0 },
    },
  });
}

export default function ParticleBrainCanvas({ publicView = true }) {
  const wrapRef = useRef(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!publicView || !wrap || typeof window === 'undefined') {
      return undefined;
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobile = () => window.innerWidth <= 760;
    const mobile = isMobile();
    const dprCap = mobile ? 1.5 : 2;

    let renderer;
    try {
      renderer = new WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return undefined; // WebGL unavailable: page stays usable without the world
    }
    const canvas = renderer.domElement;
    canvas.id = 'world';
    canvas.setAttribute('aria-hidden', 'true');
    renderer.setClearColor(0x000000, 0);
    wrap.appendChild(canvas);

    const scene = new Scene();
    const camera = new PerspectiveCamera(FOV, 1, 0.1, 50);
    camera.position.z = CAM_Z;

    const brainGeo = createBrainGeometry(mobile ? 9000 : 16000);
    const printGeo = createFingerprintGeometry(mobile ? 11000 : 24000);
    const brainMat = createMaterial(1, false);
    const printMat = createMaterial(1, true);
    const brain = new Points(brainGeo, brainMat);
    const print = new Points(printGeo, printMat);
    brain.frustumCulled = false;
    print.frustumCulled = false;
    brain.visible = false;
    print.visible = false;
    scene.add(brain, print);

    let vw = 0;
    let vh = 0;
    let canvasY = 0;
    let sections = [];
    let wasDrawn = true;

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      const px = Math.min(window.devicePixelRatio || 1, isMobile() ? 1.5 : dprCap);
      renderer.setPixelRatio(px);
      renderer.setSize(vw, Math.round(KH * vh), false);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${Math.round(KH * vh)}px`;
      brainMat.uniforms.uPx.value = px;
      printMat.uniforms.uPx.value = px;
      camera.aspect = vw / vh;
      camera.setViewOffset(vw, vh, 0, -((KH - 1) / 2) * vh, vw, KH * vh);
      camera.updateProjectionMatrix();
    };

    const boxOf = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return null;
      return {
        cx: r.left + window.scrollX + r.width / 2,
        cy: r.top + window.scrollY + r.height / 2,
        size: Math.min(r.width, r.height * 1.15),
      };
    };

    const num = (el, name, fallback) => {
      const v = parseFloat(el.getAttribute(name));
      return Number.isFinite(v) ? v : fallback;
    };

    const measure = () => {
      sections = Array.from(document.querySelectorAll('[data-st]')).map((el) => {
        const r = el.getBoundingClientRect();
        const isPrint = el.getAttribute('data-p') === '1';
        return {
          top: r.top + window.scrollY,
          height: r.height,
          o: num(el, 'data-o', 1),
          r: num(el, 'data-r', -1.3),
          lv: num(el, 'data-lv', 0.3),
          bl: num(el, 'data-bl', 0.45),
          isPrint,
          box: boxOf(isPrint ? el.querySelector('[data-print]') : el.querySelector('[data-slot]')),
        };
      });
    };

    // Scroll state
    let scrollY = window.scrollY;
    let lenis = null;
    const onScroll = () => {
      scrollY = lenis ? lenis.scroll : window.scrollY;
      if (reduced) {
        frame(1);
      }
    };

    const pageP = () => {
      const n = sections.length;
      if (!n) return 0;
      const mid = scrollY + vh / 2;
      let i = 0;
      for (let s = 0; s < n; s += 1) {
        if (sections[s].top <= mid) i = s;
      }
      const sec = sections[i];
      if (i >= n - 1) return i;
      const zone = Math.min(sec.height * sec.bl, vh);
      const start = sec.top + sec.height - zone;
      return i + smooth(zone > 0 ? (mid - start) / zone : 0);
    };

    const S = {
      P: 0,
      x: 0,
      y: 0,
      scale: 1,
      op: 0,
      scatter: 1,
      rot: -1.3,
      learn: 0.3,
      born: 0,
      printX: 0,
      printY: 0,
      printScale: 1,
      px: 0,
      py: 0,
      tpx: 0,
      tpy: 0,
      t: 0,
      intro: 0,
      init: false,
      printInit: false,
    };

    const unitsPerPx = () => WORLD_H / vh;

    const toWorld = (box) => {
      const canvasCenter = canvasY + (KH * vh) / 2;
      return {
        x: (box.cx - vw / 2) * unitsPerPx(),
        y: -(box.cy - canvasCenter) * unitsPerPx(),
        s: (box.size * unitsPerPx()) / 2,
      };
    };

    const anchor = () => {
      const margin = 0.3 * vh;
      const bottom = canvasY + KH * vh;
      if (scrollY < canvasY + margin || scrollY + vh > bottom - margin || (canvasY === 0 && scrollY === 0)) {
        canvasY = scrollY + vh / 2 - (KH * vh) / 2;
      }
      canvas.style.transform = `translate3d(0, ${Math.round(canvasY)}px, 0)`;
    };

    function frame(dt) {
      if (!sections.length || !vh) return;
      anchor();
      S.t += dt;
      const t = S.t;
      const snap = reduced || !S.init;
      const k = snap ? 1 : 1 - Math.pow(0.0015, dt);
      const kOp = snap ? 1 : 1 - Math.pow(0.0015, dt * 0.6);

      // Scroll model
      const Pt = pageP();
      S.P = snap ? Pt : S.P + (Pt - S.P) * (1 - Math.exp(-dt / 0.11));
      const i = Math.min(sections.length - 1, Math.floor(S.P + 1e-6));
      const f = S.P - i;
      const e = smooth(f);
      const A = sections[i];
      const B = sections[Math.min(sections.length - 1, i + 1)];
      const hasNext = i < sections.length - 1;

      const aBrain = A.box && !A.isPrint ? A.box : null;
      const bBrain = hasNext && B.box && !B.isPrint ? B.box : null;

      let tx = S.x;
      let ty = S.y;
      let ts = S.scale;
      let top = 0;
      let tsc = 1;
      let rotT = S.rot;
      let learnT = S.learn;
      let brainBox = null;

      if (aBrain && bBrain) {
        const wa = toWorld(aBrain);
        const wb = toWorld(bBrain);
        tx = wa.x + (wb.x - wa.x) * e;
        ty = wa.y + (wb.y - wa.y) * e;
        ts = wa.s + (wb.s - wa.s) * e;
        tsc = Math.sin(Math.PI * e) * 0.8;
        top = A.o + (B.o - A.o) * e;
        rotT = A.r + (B.r - A.r) * e;
        learnT = A.lv + (B.lv - A.lv) * e;
        brainBox = wa;
      } else if (aBrain) {
        const wa = toWorld(aBrain);
        tx = wa.x;
        ty = wa.y;
        ts = wa.s;
        top = A.o * (1 - clamp01(e / 0.65));
        tsc = hasNext ? e * 0.8 : e;
        rotT = A.r;
        learnT = A.lv + (B.lv - A.lv) * e;
        brainBox = wa;
      } else if (bBrain) {
        const wb = toWorld(bBrain);
        tx = wb.x;
        ty = wb.y;
        ts = wb.s;
        top = B.o * e;
        tsc = 1 - e;
        rotT = B.r;
        learnT = B.lv;
        brainBox = wb;
      }

      if (brainBox && !S.init) {
        S.x = tx;
        S.y = ty;
        S.scale = ts;
        S.rot = rotT;
      }
      if (brainBox) S.init = true;

      if (brainBox) {
        S.x += (tx - S.x) * k;
        S.y += (ty - S.y) * k;
        S.scale += (ts - S.scale) * k;
        S.rot += (rotT - S.rot) * k;
        if (learnT > S.learn) S.learn += (learnT - S.learn) * k; // monotonic: only rises
      }
      S.op += (top - S.op) * kOp;
      S.scatter += (tsc - S.scatter) * k;

      // Fingerprint (never co-visible with brain: it only gathers after brain fade ends)
      let printBox = null;
      let bornT = 0;
      if (A.isPrint && A.box) {
        printBox = A.box;
        bornT = hasNext && !B.isPrint ? 1 - smooth(e / 0.35) : 1;
      } else if (hasNext && B.isPrint && B.box) {
        printBox = B.box;
        bornT = smooth((e - 0.65) / 0.35);
      }
      if (printBox) {
        const wp = toWorld(printBox);
        if (!S.printInit) {
          S.printX = wp.x;
          S.printY = wp.y;
          S.printScale = wp.s;
          S.printInit = true;
        }
        S.printX += (wp.x - S.printX) * k;
        S.printY += (wp.y - S.printY) * k;
        S.printScale += (wp.s - S.printScale) * k;
      }
      const bornTau = bornT > S.born ? 0.75 : 0.2;
      S.born = snap ? bornT : S.born + (bornT - S.born) * (1 - Math.exp(-dt / (bornTau / 3)));

      // Intro
      S.intro = Math.min(1, S.intro + (reduced ? 1 : dt / 1.3));
      const ci = 1 - Math.pow(1 - S.intro, 3);

      // Pointer lean & idle sway
      S.px += (S.tpx - S.px) * (snap ? 1 : 1 - Math.pow(0.02, dt));
      S.py += (S.tpy - S.py) * (snap ? 1 : 1 - Math.pow(0.02, dt));
      const sway = reduced ? 0 : Math.sin(t * 0.07) * 0.5;

      const brainVisible = S.op > 0.004 && S.scatter < 3;
      const printVisible = S.born > 0.004;

      brain.visible = brainVisible;
      print.visible = printVisible;

      const draw = brainVisible || printVisible;
      if (!draw) {
        if (wasDrawn) {
          renderer.clear();
          wasDrawn = false;
        }
        return; // zero GPU cost while there is nothing to show
      }
      wasDrawn = true;

      if (brainVisible) {
        brain.position.set(S.x, S.y, 0);
        const sc = S.scale * (1.04 - 0.04 * ci);
        brain.scale.setScalar(Math.max(sc, 0.0001));
        brain.rotation.y = S.rot + sway + S.px * 0.25;
        brain.rotation.x = S.py * 0.08;
        brainMat.uniforms.uTime.value = t;
        brainMat.uniforms.uLearn.value = S.learn;
        brainMat.uniforms.uScatter.value = S.scatter;
        brainMat.uniforms.uOpacity.value = clamp01(S.op) * ci;
      }
      if (printVisible) {
        print.position.set(S.printX, S.printY, 0);
        print.scale.setScalar(Math.max(S.printScale, 0.0001));
        print.rotation.y = S.px * 0.12;
        print.rotation.x = S.py * 0.06;
        printMat.uniforms.uTime.value = t;
        printMat.uniforms.uScatter.value = (1 - S.born) * 1.6;
        printMat.uniforms.uOpacity.value = S.born;
      }
      renderer.render(scene, camera);
    }

    const onPointer = (ev) => {
      S.tpx = (ev.clientX / Math.max(1, vw)) * 2 - 1;
      S.tpy = (ev.clientY / Math.max(1, vh)) * 2 - 1;
    };

    const onResize = () => {
      resize();
      measure();
      canvasY = 0;
      scrollY = lenis ? lenis.scroll : window.scrollY;
      if (reduced) frame(1);
    };

    resize();
    measure();

    // Lenis smooth scroll (public view only, never under reduced motion)
    let tick = null;
    if (!reduced) {
      lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
      lenis.on('scroll', onScroll);
      tick = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('load', onResize);

    // Re-measure when layout changes
    let remeasureTimer = 0;
    const scheduleMeasure = () => {
      window.clearTimeout(remeasureTimer);
      remeasureTimer = window.setTimeout(() => {
        measure();
        if (reduced) frame(1);
      }, 120);
    };
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(document.body);
    const root = document.getElementById('root');
    const mo = new MutationObserver(scheduleMeasure);
    if (root) mo.observe(root, { childList: true, subtree: true });

    let loop = null;
    if (reduced) {
      frame(1);
    } else {
      let last = performance.now();
      loop = () => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        frame(dt);
      };
      gsap.ticker.add(loop);
    }

    return () => {
      window.clearTimeout(remeasureTimer);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('load', onResize);
      if (loop) gsap.ticker.remove(loop);
      if (tick) gsap.ticker.remove(tick);
      if (lenis) {
        lenis.off('scroll', onScroll);
        lenis.destroy();
      }
      scene.remove(brain, print);
      brainGeo.dispose();
      printGeo.dispose();
      brainMat.dispose();
      printMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    };
  }, [publicView]);

  if (!publicView) {
    return null;
  }

  return (
    <>
      <div className="hl-plate hl-plate-emerald" aria-hidden="true" />
      <div className="hl-plate hl-plate-cream" aria-hidden="true" />
      <div className="hl-plate hl-plate-haze" aria-hidden="true" />
      <div id="worldwrap" ref={wrapRef} aria-hidden="true" />
    </>
  );
}
