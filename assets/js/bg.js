// A quiet moving background behind every page, in the spirit of the Atlas of Economic Complexity: small survey
// forms, tick marks and people talking drift slowly, joined by faint lines when they come close. It stays still
// for readers who ask their system for less motion, pauses when the tab is hidden, and can be switched off with
// the button in the navigation bar (remembered in this browser).
import { themeKey, onPalette } from "./core.js";

const KEY = "gsps-motion";
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
let canvas, ctx, W = 0, H = 0, dpr = 1, nodes = [], sprites = {}, raf = 0, last = 0, running = false;

export const motionOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch (e) { return true; } };
export function setMotion(on) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (e) { /* private mode */ }
  if (on && !reduce.matches) start(); else { stop(); frame(performance.now(), true); }
}

// the colours of the marks: the page's ink, very faint
const tone = () => (themeKey() === "dark" ? { r: 160, g: 205, b: 214, line: 0.15, mark: 0.26 } : { r: 38, g: 92, b: 112, line: 0.14, mark: 0.24 });

// one small picture per kind of mark, drawn once (at the screen's resolution) and then copied
function drawSprite(kind, col) {
  const s = 44, c = document.createElement("canvas");
  c.width = c.height = Math.round(s * dpr);
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  g.strokeStyle = g.fillStyle = col;
  g.lineWidth = 1.5; g.lineCap = "round"; g.lineJoin = "round";
  const box = (x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
  const tick = (x, y, k) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3 * k, y + 3 * k); g.lineTo(x + 8 * k, y - 4 * k); g.stroke(); };
  if (kind === "form") {             // a questionnaire: a sheet with answer lines and ticked boxes
    box(10, 6, 24, 31, 2.5); g.stroke();
    [13, 21, 29].forEach((y, i) => { g.strokeRect(14, y - 2.5, 4.5, 4.5); g.beginPath(); g.moveTo(21.5, y); g.lineTo(30, y); g.stroke(); if (i !== 1) tick(14.6, y - 0.4, 0.42); });
  } else if (kind === "tick") {      // a tick in a circle
    g.beginPath(); g.arc(22, 22, 10, 0, Math.PI * 2); g.stroke(); tick(16.5, 22, 1);
  } else if (kind === "talk") {      // two people talking
    const bust = (x, flip) => { g.beginPath(); g.arc(x, 23, 4, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(x, 37, 8, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); };
    bust(12, false); bust(32, true);
    box(14, 4, 16, 9, 3); g.stroke();
    g.beginPath(); g.moveTo(18, 13); g.lineTo(16.5, 16.5); g.lineTo(21, 13); g.stroke();
    g.beginPath(); g.moveTo(18, 8.5); g.lineTo(26, 8.5); g.stroke();
  } else if (kind === "chat") {      // a speech bubble with dots
    box(9, 10, 26, 17, 6); g.stroke();
    g.beginPath(); g.moveTo(15, 27); g.lineTo(12.5, 33); g.lineTo(20, 27); g.stroke();
    [16, 22, 28].forEach(x => { g.beginPath(); g.arc(x, 18.5, 1.4, 0, Math.PI * 2); g.fill(); });
  } else if (kind === "chart") {     // results: three bars
    [[12, 26, 8], [20, 18, 16], [28, 12, 22]].forEach(([x, y, h]) => g.strokeRect(x, y, 5, h));
    g.beginPath(); g.moveTo(9, 34.5); g.lineTo(36, 34.5); g.stroke();
  }
  return c;
}
function makeSprites() {
  const t = tone(), col = `rgba(${t.r},${t.g},${t.b},1)`;
  sprites = Object.fromEntries(["form", "tick", "talk", "chat", "chart"].map(k => [k, drawSprite(k, col)]));
}

function layout() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  makeSprites();
  // about one mark per 30,000 square pixels; most are plain points of the network, the rest pictures
  const n = Math.max(22, Math.min(64, Math.round(W * H / 30000)));
  const kinds = ["form", "tick", "talk", "chat", "chart"];
  const seed = (i => () => { i = (i * 16807) % 2147483647; return (i - 1) / 2147483646; })(20261219);
  nodes = Array.from({ length: n }, (_, i) => {
    const pic = i % 3 === 0;
    const a = seed() * Math.PI * 2, v = 4 + seed() * 7;   // pixels per second
    return { x: seed() * W, y: seed() * H, vx: Math.cos(a) * v, vy: Math.sin(a) * v, kind: pic ? kinds[(i / 3) % kinds.length | 0] : null,
      size: pic ? 26 + seed() * 14 : 1.6 + seed() * 1.6, rot: (seed() - 0.5) * 0.5, spin: (seed() - 0.5) * 0.04, phase: seed() * 6.28 };
  });
}

function frame(now, once = false) {
  if (!ctx) return;
  const dt = Math.min(0.1, last ? (now - last) / 1000 : 0);
  if (!once && dt < 1 / 32) { if (running) raf = requestAnimationFrame(frame); return; }   // about 30 frames a second is enough
  last = now;
  const t = tone();
  ctx.clearRect(0, 0, W, H);
  const pad = 40;
  for (const d of nodes) {
    d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.spin * dt;
    if (d.x < -pad) d.x = W + pad; if (d.x > W + pad) d.x = -pad;
    if (d.y < -pad) d.y = H + pad; if (d.y > H + pad) d.y = -pad;
  }
  // lines between marks that come close
  const R = 170;
  ctx.lineWidth = 0.8;
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
    if (d2 > R * R) continue;
    const k = 1 - Math.sqrt(d2) / R;
    ctx.strokeStyle = `rgba(${t.r},${t.g},${t.b},${(t.line * k).toFixed(3)})`;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const d of nodes) {
    if (!d.kind) {
      ctx.fillStyle = `rgba(${t.r},${t.g},${t.b},${(t.mark * 0.9).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    const s = d.size, bob = Math.sin(now / 1600 + d.phase) * 0.06;
    ctx.save(); ctx.globalAlpha = t.mark; ctx.translate(d.x, d.y); ctx.rotate(d.rot + bob);
    ctx.drawImage(sprites[d.kind], -s / 2, -s / 2, s, s);
    ctx.restore();
  }
  if (running && !once) raf = requestAnimationFrame(frame);
}
function start() {
  if (running || !canvas) return;
  running = true; last = 0; raf = requestAnimationFrame(frame);
}
function stop() { running = false; cancelAnimationFrame(raf); }

export function mountBackground() {
  if (canvas || /embed\.html$/.test(location.pathname)) return;
  canvas = document.createElement("canvas");
  canvas.className = "gsps-bg no-print";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  ctx = canvas.getContext("2d");
  layout();
  frame(performance.now(), true);
  if (motionOn() && !reduce.matches) start();
  let rt = 0;
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { layout(); frame(performance.now(), true); }, 150); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else if (motionOn() && !reduce.matches) start(); });
  reduce.addEventListener && reduce.addEventListener("change", () => { if (reduce.matches) stop(); else if (motionOn()) start(); });
  onPalette(() => { makeSprites(); frame(performance.now(), true); });
}
