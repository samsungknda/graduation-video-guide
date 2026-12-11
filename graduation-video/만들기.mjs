// 수료식 영상 틀: 작업 폴더의 내용.json을 읽어 HyperFrames 프로젝트(작업 폴더\영상)를 만든다.
//   node 만들기.mjs <작업 폴더>
// 작업 폴더: 내용.json · 사진목록.json · 사진\ · 작은사진\ · 음악\ · 로고\(full.webp, brand_ref.jpg, 도형.json) · 영상조각\ · 효과음\(과정별로 더한 소리)
// 화면 시간은 전부 프레임(30fps)으로 적고, 파일에 쓸 때 초로 바꾼다.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.resolve(process.argv[2] ?? '.');
const OUT = path.join(WORK, '영상');
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')) : d);
const TL = readJson(path.join(WORK, '내용.json'));
if (!TL) { console.error(`내용.json이 없습니다: ${WORK}`); process.exit(1); }
const LIST = readJson(path.join(WORK, '사진목록.json'), { photos: [], clips: [] });

const FPS = 30, W = 1920, H = 1080;
const XF = TL.xf ?? 16;                       // 컷 사이 디졸브(프레임)
const BEAT = (60 / (TL.bpm ?? 130)) * FPS;    // 음악 한 박(프레임)
const warn = [];

/* ── 색 · 글꼴 ── */
const C = { white: '#FFFFFF', ink: '#1B2A8C', black: '#000000', blue: '#00B3E3', teal: '#00C3B2', yellow: '#FFB546', blueTeal: '#0A91D9', tealYellow: '#A98776', dim: 'rgba(255,255,255,.62)' };
const TONE = { blue: '#3FCBF4', teal: '#34E0C9', yellow: '#FFC15A' };
const ON_WHITE = { blue: '#0A91D9', teal: '#00A595', yellow: '#F29C1F' };
const CARD_BG = { black: C.black, white: C.white, blue: '#0A86C8', teal: '#00897D', yellow: '#E08E12' };
const GRADE = 'saturate(1.06) contrast(1.03) brightness(1.1)';
const FACES = [
  ['NanumSquareNeo', 'NanumSquareNeo-bRg.ttf', 400], ['NanumSquareNeo', 'NanumSquareNeo-cBd.ttf', 700],
  ['NanumSquareNeo', 'NanumSquareNeo-dEb.ttf', 800], ['NanumSquareNeo', 'NanumSquareNeo-eHv.ttf', 900],
  ['NanumSquare', 'NanumSquareB.ttf', 700],
].map(([n, f, w]) => `@font-face{font-family:'${n}';src:url('assets/fonts/${f}');font-weight:${w};}`).join('\n');

/* ── 로고: 파일이 있을 때만 로고 모양이 나온다. 없으면 일반 도형 + "로고 자리" ── */
const logoFile = (f) => fs.existsSync(path.join(WORK, '로고', f));
const PLAIN = { w: 604, h: 492, rect: { x: 0, y: 150, w: 180, h: 180 }, pent: [[302, 150], [392, 216], [358, 330], [246, 330], [212, 216]], circle: { cx: 514, cy: 240, r: 90 }, window: null, full: { w: 1468, h: 822, sym: { x: 432, y: 0 }, word: { y: 590, h: 232 } } };
const SYM = readJson(path.join(WORK, '로고', '도형.json'), null) ?? PLAIN;
const REAL_SHAPE = SYM !== PLAIN, HAS_FULL = logoFile('full.webp'), HAS_BRAND = logoFile('brand_ref.jpg');
if (!REAL_SHAPE || !HAS_FULL || !HAS_BRAND) warn.push('로고 폴더에 파일이 모자랍니다 (full.webp, brand_ref.jpg, 도형.json) → "로고 자리"로 표시합니다.');
const pentPts = SYM.pent.map((p) => p.join(',')).join(' ');

/* ── 사진 ── */
const PHOTOS = Object.fromEntries(LIST.photos.map((p) => [p.key, p]));
const photo = (key) => {
  if (!PHOTOS[key]) warn.push(`사진을 찾지 못했습니다: ${key}`);
  return PHOTOS[key] ?? { key, w: 1920, h: 1080, missing: true };
};
const SLOTS = { full: 1, side: 1, row: 3, grid: 4, gather: 4 };
const usedPhotos = new Set(), usedThumbs = new Set(), usedClips = new Set();
const photosOf = (s) => (s.view.ids?.length ? s.view.ids.map(photo) : Array.from({ length: SLOTS[s.type] ?? 0 }, (_, k) => ({ key: `${s.id} 사진 ${k + 1}`, w: 1920, h: 1080, missing: true })));

/* ── 도우미 ── */
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const sec = (f) => r4(f / FPS);
const secAt = (f) => Math.floor((f / FPS) * 1e4) / 1e4; // 시작 시각은 내림 (반올림하면 컷이 한 프레임 늦는다)
const FILL = 'position:absolute;inset:0;';
const db = (g = 0) => r4(Math.pow(10, g / 20));
// 씨앗이 같으면 늘 같은 값 (모자이크 순서)
const rnd = (seed) => {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// 장면 하나의 HTML과 움직임을 모은다
class Scene {
  constructor(s) { this.s = s; this.pre = 's' + String(s.id).replace(/[^A-Za-z0-9-]/g, '_'); this.n = 0; this.js = []; this.q = 1; }
  id() { return `${this.pre}-${++this.n}`; }
  // 키프레임: 프레임 목록 fr에서 값 va를 차례로 지난다 (앞뒤는 멈춤). q = 장면 길이에 맞춘 시간 배율
  k(id, prop, fr, va, ease = 'none') {
    const val = (v) => (prop.startsWith('attr:') ? `attr:{${prop.slice(5)}:${r4(v)}}` : `${prop}:${typeof v === 'number' ? r4(v) : JSON.stringify(v)}`);
    const ez = ease === 'E' || ease === 'P' ? ease : JSON.stringify(ease);
    let first = true;
    for (let i = 0; i < fr.length - 1; i++) {
      if (va[i] === va[i + 1]) continue;
      const a = (fr[i] * this.q) / FPS, d = Math.max(0.001, ((fr[i + 1] - fr[i]) * this.q) / FPS);
      this.js.push(`tl.fromTo("#${id}",{${val(va[i])}},{${val(va[i + 1])},duration:${r4(d)},ease:${ez}${first ? '' : ',immediateRender:false'}},${r4(a)});`);
      first = false;
    }
  }
}

// "*단어*" 강조색 · "{b:}{t:}{y:}" 청·녹·노랑
const palFor = (bg, tone) =>
  bg === 'white' ? { a: ON_WHITE[tone], b: ON_WHITE.blue, t: ON_WHITE.teal, y: ON_WHITE.yellow }
  : bg && bg !== 'black' ? { a: C.white, b: C.white, t: C.white, y: C.white, mark: 'rgba(255,255,255,.28)' }
  : { a: TONE[tone], b: TONE.blue, t: TONE.teal, y: TONE.yellow };
const rich = (text, pal) => String(text).split(/(\*[^*]+\*|\{[bty]:[^}]+\})/).map((p) =>
  p.startsWith('*') ? `<span style="color:${pal.a}${pal.mark ? `;background-image:linear-gradient(transparent 62%,${pal.mark} 62%,${pal.mark} 92%,transparent 92%)` : ''}">${esc(p.slice(1, -1))}</span>`
  : /^\{[bty]:/.test(p) ? `<span style="color:${pal[p[1]]}">${esc(p.slice(3, -1))}</span>`
  : esc(p)).join('');

/* ── 사진 부품 ── */
const placeholder = (name) => `<div style="${FILL}background:#2a2d33;display:flex;align-items:center;justify-content:center;text-align:center;color:rgba(255,255,255,.45);font-size:30px;font-weight:700;padding:30px"><div style="position:absolute;inset:18px;border:3px dashed rgba(255,255,255,.18);border-radius:8px"></div><div>사진 자리<br><span style="font-size:24px;font-weight:400">${esc(name)}</span></div></div>`;
const GRADE_LAYERS = `<div style="${FILL}background:linear-gradient(180deg,rgba(255,214,160,.16),rgba(255,190,130,.12));mix-blend-mode:soft-light"></div><div style="${FILL}background:radial-gradient(ellipse at 70% 20%,rgba(255,230,190,.18),transparent 60%);mix-blend-mode:soft-light"></div><div style="${FILL}background:radial-gradient(ellipse at center,transparent 62%,rgba(0,0,0,.28) 100%)"></div>`;
// 천천히 미는 사진. at = 이 사진이 시작하는 프레임, push = 핵심 장면은 더 강하게
// shrink = 띠로 줄어드는 사진 { fr: [시작, 끝], cw: 칸 너비 }
function still(S, p, { dur, index, amount = 1, push = false, at = 0, shrink }) {
  if (p.missing) return placeholder(p.key);
  usedPhotos.add(p);
  const id = S.id(), dir = index % 4, lo = 1.02, hi = 1.02 + 0.03 * amount, fr = [at, at + dur];
  if (push) S.k(id, 'scale', fr, [1.03, 1.17], 'P');
  else {
    const sx = (dir < 2 ? -1 : 1) * 7 * amount;
    S.k(id, 'scale', fr, dir % 2 === 0 ? [lo, hi] : [hi, lo]);
    S.k(id, 'x', fr, [-sx, sx]);
  }
  if (shrink) {
    const a = S.id(), g = S.id(), asp = p.w / p.h, w0 = Math.max(W, H * asp), h0 = w0 / asp, m = Math.max(shrink.cw / w0, H / h0), dx = -(W - shrink.cw) / 2;
    S.k(a, 'x', shrink.fr, [0, dx], 'E'); S.k(a, 'scale', shrink.fr, [1, m], 'E'); S.k(g, 'x', shrink.fr, [0, dx], 'E');
    return `<div style="${FILL}background:#000;isolation:isolate"><div id="${a}" style="${FILL}"><div id="${id}" style="${FILL}"><img src="assets/${p.src}" style="position:absolute;left:${r4((W - w0) / 2)}px;top:${r4((H - h0) / 2)}px;width:${r4(w0)}px;height:${r4(h0)}px;max-width:none;filter:${GRADE}" alt=""></div></div><div id="${g}" style="${FILL}">${GRADE_LAYERS}</div></div>`;
  }
  return `<div style="${FILL}background:#000;overflow:hidden;isolation:isolate"><div id="${id}" style="${FILL}"><img src="assets/${p.src}" style="width:100%;height:100%;object-fit:cover;filter:${GRADE}" alt=""></div>${GRADE_LAYERS}</div>`;
}
const sideBox = (p) => ({ x: 170, w: p && !p.missing ? Math.min(760, (H * p.w) / p.h) : 600 });

/* ── 글자 부품 ── */
function tag(S, text, dur, tone, left = 84) {
  const o = S.id(), bar = S.id();
  S.k(o, 'opacity', [6, 20, dur - 16, dur], [0, 1, 1, 0]);
  S.k(bar, 'scaleY', [6, 22], [0, 1], 'E');
  return `<div id="${o}" style="position:absolute;left:${r4(left)}px;top:70px;display:flex;align-items:center;gap:18px;text-shadow:0 1px 10px rgba(0,0,0,.6)"><div id="${bar}" style="width:6px;height:44px;background:${TONE[tone]}"></div><div style="font-weight:800;font-size:48px;color:#fff;letter-spacing:.5px">${esc(text)}</div></div>`;
}
// 한 칸(상태)씩 바뀌는 글자
function subs(S, { lines, dur, tone, mode, size, sizes, bg, x, by, count }) {
  const a = 6, n = Math.max(1, lines.length), each = (dur - a) / n, pal = palFor(bg, tone);
  const ink = bg === 'white' ? C.ink : bg && bg !== 'black' ? 'rgba(255,255,255,.82)' : C.white;
  const onPhoto = mode !== 'card', side = mode === 'left' && x !== undefined;
  let html = '';
  if (onPhoto && !side) {
    const d = S.id();
    S.k(d, 'opacity', [0, 14, dur, dur + XF], [0, 1, 1, 0]);
    html += `<div id="${d}" style="${FILL}background:${mode === 'center' ? 'radial-gradient(ellipse at center,rgba(0,0,0,.62) 0%,rgba(0,0,0,.48) 55%,rgba(0,0,0,.4) 100%)' : 'linear-gradient(20deg,rgba(0,0,0,.78) 0%,rgba(0,0,0,.5) 38%,rgba(0,0,0,.12) 72%,rgba(0,0,0,0) 100%)'}"></div>`;
  }
  lines.forEach((l, i) => {
    const s0 = a + i * each, last = i === n - 1, s1 = last ? dur + XF - 2 : s0 + each, rows = l.split('\n');
    const sz = sizes?.[i] ?? size ?? (mode === 'card' ? 110 : 72);
    const row = (j, style, inner) => {
      const id = S.id(), t = s0 + j * 12, out = s1 - 12 + j * 3, o2 = Math.max(t + 30, out);
      S.k(id, 'opacity', [t, t + 18, out, Math.min(s1, out + 12)], [0, 1, 1, 0]);
      S.k(id, 'y', [t, t + 30, o2, o2 + 12], [j === 0 ? 22 : 64, 0, 0, -18 - j * 10], 'E');
      return `<div id="${id}" style="${style}">${inner}</div>`;
    };
    const box = side ? `position:absolute;left:${r4(x)}px;right:80px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center`
      : mode !== 'left' ? `${FILL}display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center`
      : 'position:absolute;left:120px;right:120px;bottom:140px';
    html += `<div data-layout-allow-overlap style="${box};color:${ink}${onPhoto ? ';text-shadow:0 2px 18px rgba(0,0,0,.55)' : ''}">`;
    rows.forEach((r, j) => {
      let inner = rich(r, pal);
      // count: 마지막 칸의 숫자를 0부터 세어 올린다 (26프레임 동안)
      const m = count && last ? r.match(/\d+/)?.[0] : null;
      if (m) {
        const cid = S.id();
        inner = inner.replace(new RegExp(`(^|>)([^<>]*?)${m}`), `$1$2<span id="${cid}">${m}</span>`);
        S.js.push(`{const c={v:0},e=document.getElementById("${cid}"),w=()=>{e.textContent=String(Math.round(c.v))};tl.fromTo(c,{v:0},{v:${m},duration:${sec(26)},ease:"power1.in",onUpdate:w},${sec(s0)});w();}`);
      }
      html += row(j, `font-weight:800;font-size:${sz}px;line-height:1.36;letter-spacing:-1px;white-space:nowrap;font-variant-numeric:tabular-nums`, inner);
    });
    if (by && last) html += row(rows.length, `font-weight:700;font-size:${Math.round(sz * 0.36)}px;margin-top:${r4(sz * 0.45)}px;letter-spacing:2px`, `<span style="opacity:.75">— ${esc(by)}</span>`);
    html += '</div>';
  });
  return html;
}

// 교육생의 말을 인용할 때: 강조색 큰따옴표 하나 + 본문 + "— 지역 · 과정 교육생"
//   at: left 사진 왼쪽 아래(기본) · center 가운데 · card 검은 카드 가운데 · side 세로 사진 오른쪽
function quote(S, q, dur, tone, at, x) {
  const o = S.id(), mid = at === 'center' || at === 'card', size = q.size ?? { card: 62, center: 56, side: 52 }[at] ?? 48, pal = palFor('black', tone);
  S.k(o, 'opacity', [6, 22, dur - 16, dur], [0, 1, 1, 0]);
  S.k(o, 'y', [6, 32], [14, 0], 'E');
  let h = '';
  if (at === 'left' || at === 'center') {
    const d = S.id();
    S.k(d, 'opacity', [0, 18, dur - 4, dur + XF - 4], [0, 1, 1, 0]);
    h += `<div id="${d}" style="${FILL}background:${at === 'left' ? 'linear-gradient(0deg,rgba(0,0,0,.72) 0%,rgba(0,0,0,.38) 32%,rgba(0,0,0,0) 60%)' : 'radial-gradient(ellipse at center,rgba(0,0,0,.66) 0%,rgba(0,0,0,.5) 55%,rgba(0,0,0,.4) 100%)'}"></div>`;
  }
  const box = mid ? `${FILL}display:flex;align-items:center;justify-content:center;text-align:center` : at === 'side' ? `position:absolute;left:${r4(x)}px;right:80px;top:0;bottom:0;display:flex;align-items:center` : 'position:absolute;left:110px;bottom:100px';
  const lines = String(q.text).split('\n').map((l) => `<div style="font-weight:${at === 'card' ? 800 : 700};font-size:${size}px;line-height:1.42;letter-spacing:-.5px;white-space:nowrap">${rich(l, pal)}</div>`).join('');
  if (!q.by) warn.push(`인용문에 말한 사람(by)이 없습니다: ${S.s.id}`);
  return h + `<div style="${box};color:#fff${at === 'card' || at === 'side' ? '' : ';text-shadow:0 2px 14px rgba(0,0,0,.55)'}"><div id="${o}"><div style="font-weight:900;font-size:${r4(size * 1.5)}px;line-height:.6;height:${r4(size * (at === 'card' ? 0.8 : 0.62))}px;color:${TONE[tone]}">“</div>${lines}${q.by ? `<div style="font-weight:700;font-size:${Math.max(26, Math.round(size * 0.48))}px;margin-top:${Math.round(size * 0.36)}px;color:${C.dim};letter-spacing:.5px">— ${esc(q.by)}</div>` : ''}</div></div>`;
}

/* ── 본편 장면 ── */
const gatherCap = (n) => Math.round(n * BEAT * 3) + 14;
function cells(S, ph, grid, dur, idx) {
  const n = ph.length, gap = 12, cw = grid ? (W - gap) / 2 : (W - gap * (n - 1)) / n, ch = grid ? (H - gap) / 2 : H;
  return `<div style="${FILL}background:#000">` + ph.map((p, k) => {
    const id = S.id();
    S.k(id, 'opacity', [k * 4, k * 4 + 14], [0, 1], 'E');
    return `<div id="${id}" style="position:absolute;left:${r4((grid ? k % 2 : k) * (cw + gap))}px;top:${grid ? r4(Math.floor(k / 2) * (ch + gap)) : 0}px;width:${r4(cw)}px;height:${r4(ch)}px;overflow:hidden">${still(S, p, { dur, index: idx + k, amount: 0.5 })}</div>`;
  }).join('') + '</div>';
}
const SHOT = {
  card: (S, v, len, tone) => `<div style="${FILL}background:${CARD_BG[v.bg ?? 'black']}">${v.quote ? '' : subs(S, { lines: v.subs ?? v.lines ?? [], dur: len, tone, mode: 'card', size: v.size, sizes: v.sizes, bg: v.bg, by: v.by, count: v.count })}</div>`,
  part(S, v, len, tone) {
    const i = S.id(), w = S.id(), kind = v.part ?? 'rect', sz = 92;
    S.k(i, 'opacity', [0, 16, len - 14, len], [0, 1, 1, 0]);
    S.k(w, 'opacity', [4, 22, len - 14, len], [0, 1, 1, 0]);
    S.k(w, 'y', [8, 34], [16, 0], 'E');
    const xs = SYM.pent.map((p) => p[0]), ys = SYM.pent.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), pw = Math.max(...xs) - x0, ph = Math.max(...ys) - y0;
    const icon = kind === 'rect' ? `<div style="width:${r4(sz * 1.6)}px;height:${r4(sz * 0.78)}px;background:${C.blue}"></div>`
      : kind === 'circle' ? `<div style="width:${sz}px;height:${sz}px;border-radius:50%;background:${C.yellow}"></div>`
      : `<svg width="${sz}" height="${r4((sz * ph) / pw)}" viewBox="${x0} ${y0} ${pw} ${ph}"><polygon points="${pentPts}" fill="${C.teal}"/></svg>`;
    return `<div style="${FILL}background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center"><div id="${i}" style="margin-bottom:56px;height:100px;display:flex;align-items:flex-end">${icon}</div><div id="${w}" style="font-weight:900;font-size:168px;letter-spacing:-4px;color:${ON_WHITE[tone]}">${esc(v.lines?.[0] ?? '')}</div></div>`;
  },
  full: (S, v, len, tone, ph, i) => still(S, ph[0], { dur: len + XF, index: i, push: v.push }),
  side(S, v, len, tone, ph, i) {
    const b = sideBox(ph[0]);
    return `<div style="${FILL}background:#000"><div style="position:absolute;left:${b.x}px;top:0;width:${r4(b.w)}px;height:${H}px;overflow:hidden">${still(S, ph[0], { dur: len + XF, index: i, amount: 0.6 })}</div></div>`;
  },
  row: (S, v, len, tone, ph, i) => cells(S, ph, false, len + XF, i),
  grid: (S, v, len, tone, ph, i) => cells(S, ph, true, len + XF, i),
  // 한 장씩 전체 화면 → 띠로 모임 (한 장 = 세 박)
  gather(S, v, len, tone, ph, idx) {
    const dur = len + XF, n = ph.length, gap = 12, cw = (W - gap * (n - 1)) / n, EACH = BEAT * 3, t2 = Math.round(n * EACH);
    let h = `<div style="${FILL}background:#000">`;
    ph.slice(0, n - 1).forEach((p, i) => {
      const st = t2 + 2 + i * 4, id = S.id();
      S.k(id, 'opacity', [st, st + 22], [0, 1], 'E');
      S.k(id, 'y', [st, st + 22], [(i % 2 ? 1 : -1) * 140, 0], 'E');
      h += `<div id="${id}" style="position:absolute;left:${r4(i * (cw + gap))}px;top:0;width:${r4(cw)}px;height:${H}px;overflow:hidden">${still(S, p, { dur: dur - st, index: idx + i, amount: 0.5, at: st })}</div>`;
    });
    ph.forEach((p, i) => {
      const last = i === n - 1, from = Math.round(i * EACH), d = last ? dur - from : Math.round(EACH) + XF, box = S.id(), vis = S.id();
      if (i) S.k(box, 'opacity', [from, from + XF], [0, 1]);
      if (last && n > 1) {
        // 마지막 사진은 오른쪽 칸으로 줄어든다: 자리 이동 + 잘라내기, 안쪽 사진은 칸에 맞게 함께 줄인다
        const fr = [t2 - 6, t2 + 24];
        S.k(box, 'x', fr, [0, (n - 1) * (cw + gap)], 'E');
        S.k(box, 'clipPath', fr, ['inset(0px 0px 0px 0px)', `inset(0px ${r4(W - cw)}px 0px 0px)`], 'E');
      }
      if (!last) S.k(vis, 'opacity', [from + d, from + d + 0.03], [1, 0]); // 다음 사진이 덮은 뒤 치운다
      h += `<div id="${box}" style="position:absolute;top:0;left:0;width:${W}px;height:${H}px;overflow:hidden"><div id="${vis}" style="${FILL}">${still(S, p, { dur: d, index: idx + i, amount: 0.5, push: v.push && !last, at: from, shrink: last && n > 1 ? { fr: [t2 - 6, t2 + 24], cw } : undefined })}</div></div>`;
    });
    return h + '</div>';
  },
  clip(S, v, len) {
    const c = (LIST.clips ?? []).find((x) => x.key === v.clip);
    if (!c) { warn.push(`영상 조각을 찾지 못했습니다: ${v.clip}`); return placeholder(v.clip ?? '영상 자리'); }
    usedClips.add(c);
    return `<video id="${S.id()}" class="clip" muted playsinline data-start="0" data-duration="${sec(len + XF)}" data-media-start="${v.clipFrom ?? 0}" data-track-index="0" src="assets/${c.src}" style="${FILL}width:100%;height:100%;object-fit:cover;filter:${GRADE}"></video>`;
  },
};
function shot(S, s) {
  const v = s.view, len = s.len, tone = s.tone, ph = photosOf(s), sb = s.type === 'side' ? sideBox(ph[0]) : null;
  let h = SHOT[s.type](S, v, len, tone, ph, s.i);
  if (v.subs && s.type !== 'card') h += subs(S, { lines: v.subs, dur: len, tone, mode: v.at ?? 'left', size: v.size, sizes: v.sizes, x: sb ? sb.x + sb.w + 100 : undefined });
  if (v.quote) h += quote(S, v.quote, len, tone, s.type === 'card' ? 'card' : sb ? 'side' : v.quote.at ?? 'left', sb ? sb.x + sb.w + 110 : undefined);
  if (v.tag) h += tag(S, v.tag, len, tone, sb ? sb.x + 26 : 84);
  if (v.cap && s.type === 'gather') {
    const st = gatherCap(ph.length), b = S.id(), t = S.id();
    for (const id of [b, t]) S.k(id, 'opacity', [st + 6, st + 22, len - 14, len], [0, 1, 1, 0]);
    S.k(t, 'y', [st + 6, st + 30], [50, 0], 'E');
    h += `<div id="${b}" style="${FILL}background:rgba(0,0,0,.5);opacity:0"></div><div style="${FILL}display:flex;align-items:center;justify-content:center"><div id="${t}" style="font-weight:900;font-size:104px;color:#fff;letter-spacing:-1px;line-height:1.3;text-align:center;white-space:pre-line;text-shadow:0 2px 20px rgba(0,0,0,.6)">${rich(v.cap[0], palFor('black', tone))}</div></div>`;
  }
  return h;
}

/* ── 인트로 · OUTRO · 엔딩: 기준 길이(인트로·엔딩 300, OUTRO 660프레임)를 장면 길이에 맞춰 늘이고 줄인다 ── */
const K0 = 700 / SYM.h, OX = 960 - (SYM.w * K0) / 2, OY = 520 - (SYM.h * K0) / 2, TILE = 46;
const X = (u) => OX + u * K0, Y = (u) => OY + u * K0;
const R = SYM.rect, O = SYM.circle;
const windowRect = (attr = '') => (SYM.window ? `<rect ${attr} x="${SYM.window.x}" y="${SYM.window.y}" width="${SYM.window.s}" height="${SYM.window.s}" fill="#fff"/>` : '');
const rectEl = (fill, attr = '') => `<rect ${attr} x="${R.x}" y="${R.y}" width="${R.w}" height="${R.h}" fill="${fill}"/>`;
const circEl = (fill, attr = '') => `<circle ${attr} cx="${O.cx}" cy="${O.cy}" r="${O.r}" fill="${fill}"/>`;
const pentEl = (fill, attr = '') => `<polygon ${attr} points="${pentPts}" fill="${fill}"/>`;

function intro(S, s) {
  const v = s.view; S.q = s.len / 300;
  const IK = 0.6, IY = -150;
  const [dark, sym, rc, pt, ci, ov1, ov2, ov2c, win, k1, k2, ln, sb, clip] = Array.from({ length: 14 }, () => S.id());
  S.k(dark, 'opacity', [240, 284], [0, 1], 'E');
  S.k(sym, 'opacity', [234, 258], [1, 0]);
  S.k(rc, 'opacity', [10, 32], [0, 1], 'E'); S.k(rc, 'x', [10, 32], [-30, 0], 'E');
  S.k(pt, 'opacity', [28, 50], [0, 1], 'E'); S.k(pt, 'y', [28, 50], [-24, 0], 'E');
  S.k(ci, 'opacity', [46, 68], [0, 1], 'E'); S.k(ci, 'attr:r', [46, 68], [O.r * 0.6, O.r], 'E');
  if (REAL_SHAPE) { // 겹친 부분의 색
    S.k(ov1, 'opacity', [28, 50], [0, 1], 'E');
    S.k(ov2, 'opacity', [46, 68], [0, 1], 'E'); S.k(ov2c, 'attr:r', [46, 68], [O.r * 0.6, O.r], 'E');
  }
  if (SYM.window) S.k(win, 'opacity', [28, 50], [0, 1], 'E');
  for (const [id, a] of [[k1, 70], [k2, 80], [sb, 120]]) { S.k(id, 'opacity', [a, a + 20, 228, 250], [0, 1, 1, 0]); S.k(id, 'y', [a, a + 28], [18, 0], 'E'); }
  S.k(ln, 'scaleX', [100, 130], [0, 1], 'E'); S.k(ln, 'opacity', [228, 250], [1, 0]);
  const g = `translate(${r4(960 + (OX - 960) * IK)} ${r4(520 + (OY - 520) * IK + IY)}) scale(${r4(K0 * IK)})`;
  const over = REAL_SHAPE ? `<g clip-path="url(#${clip})">${rectEl(C.blueTeal, `id="${ov1}"`)}<g id="${ov2}">${circEl(C.tealYellow, `id="${ov2c}"`)}</g></g>` : '';
  return `<div style="${FILL}background:#fff"></div><div id="${dark}" style="${FILL}background:#000"></div>
<div id="${sym}" style="${FILL}"><svg width="1920" height="1080" viewBox="0 0 1920 1080"><defs><clipPath id="${clip}"><polygon points="${pentPts}"/></clipPath></defs><g transform="${g}">${rectEl(C.blue, `id="${rc}"`)}${pentEl(C.teal, `id="${pt}"`)}${circEl(C.yellow, `id="${ci}"`)}${over}${windowRect(`id="${win}"`)}</g></svg></div>
<div style="position:absolute;left:0;right:0;top:680px;text-align:center;color:${C.ink}"><div id="${k1}" style="font-weight:700;font-size:52px;letter-spacing:-.5px">${esc(v.kicker ?? '내일의 가능성을 만드는')}</div><div id="${k2}" style="font-weight:900;font-size:96px;letter-spacing:-2px;margin-top:6px">${esc(v.title ?? '청년희망배움터')}</div><div id="${ln}" style="height:6px;width:240px;background:${C.blue};margin:28px auto 46px"></div><div id="${sb}" style="font-family:NanumSquare;font-weight:700;font-size:38px;letter-spacing:-.5px;color:rgba(27,42,140,.78)">${esc(v.sub ?? '')}</div></div>`;
}

const pentPx = SYM.pent.map(([x, y]) => [X(x), Y(y)]);
const inPoly = (px, py) => {
  let c = false;
  for (let i = 0, j = pentPx.length - 1; i < pentPx.length; j = i++) {
    const [xi, yi] = pentPx[i], [xj, yj] = pentPx[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// 도형 하나를 채우는 사진 조각들: 자리, 사진, 날아오는 시각
function cellsFor(kind, win, pool) {
  let x0, y0, x1, y1, hit;
  if (kind === 'rect') {
    x0 = X(R.x); y0 = Y(R.y); x1 = X(R.x + R.w); y1 = Y(R.y + R.h); hit = () => true;
  } else if (kind === 'pent') {
    const xs = pentPx.map((p) => p[0]), ys = pentPx.map((p) => p[1]);
    x0 = Math.min(...xs); x1 = Math.max(...xs); y0 = Math.min(...ys); y1 = Math.max(...ys);
    hit = (x, y) => [[0, 0], [TILE, 0], [0, TILE], [TILE, TILE], [TILE / 2, TILE / 2]].some(([a, b]) => inPoly(x + a, y + b));
  } else {
    const cx = X(O.cx), cy = Y(O.cy), r = O.r * K0;
    x0 = cx - r; x1 = cx + r; y0 = cy - r; y1 = cy + r;
    hit = (x, y) => Math.hypot(Math.max(x, Math.min(cx, x + TILE)) - cx, Math.max(y, Math.min(cy, y + TILE)) - cy) < r;
  }
  const out = [];
  for (let y = y0; y < y1; y += TILE) for (let x = x0; x < x1; x += TILE) if (hit(x, y)) out.push({ x, y });
  const order = out.map((_, i) => i).sort((a, b) => rnd(`${kind}o${a}`) - rnd(`${kind}o${b}`));
  order.forEach((ci, k) => Object.assign(out[ci], {
    t0: win[0] + (win[1] - win[0]) * Math.sqrt(k / Math.max(1, order.length - 1)),
    p: pool.length ? pool[k % pool.length] : null, seed: `${kind}${ci}`,
  }));
  return out;
}
const DEFAULT_LABELS = [
  { name: '배움의 가치', lines: ['낯설었던 기술도 하나씩 배우고,', '직접 익히며 경험을 쌓아갑니다.'] },
  { name: '배움의 터', lines: ['반복할수록 익숙해지고,', '쌓여가는 경험은 어느새 실력이 됩니다.'] },
  { name: '상상력과 가능성', lines: ['나만의 기술이 어디서든 통하는', '핵심 경쟁력이 되도록.'] },
];
const LOGO_BOX = 'border:3px dashed rgba(27,42,140,.35);display:flex;align-items:center;justify-content:center;color:#1B2A8C;font-weight:800';

function outro(S, s) {
  const v = s.view, hold = Math.round((v.hold ?? 0) * FPS); S.q = (s.len - hold) / 660;
  const used = new Set(SCENES.flatMap((x) => x.view.ids ?? []));
  const folders = v.pools ?? { rect: ['01', '02'], pent: ['03'], circle: ['04', '05'] };
  const pool = (nums) => { const all = LIST.photos.filter((p) => nums.includes(p.folder)); return [...all.filter((p) => used.has(p.key)), ...all.filter((p) => !used.has(p.key))]; };
  const WIN = { rect: [20, 130], pent: [110, 240], circle: [220, 340] }, COLOR = { rect: C.blue, pent: C.teal, circle: C.yellow }, Z = { rect: 0, pent: 90, circle: 180 };
  const CLIP = {
    rect: `inset(${r4(Y(R.y))}px ${r4(1920 - X(R.x + R.w))}px ${r4(1080 - Y(R.y + R.h))}px ${r4(X(R.x))}px)`,
    pent: `polygon(${pentPx.map(([x, y]) => `${r4(x)}px ${r4(y)}px`).join(',')})`,
    circle: `circle(${r4(O.r * K0)}px at ${r4(X(O.cx))}px ${r4(Y(O.cy))}px)`,
  };
  const F = SYM.full, [all, light, lift, tilt, tiltX, solid, real, cp] = Array.from({ length: 8 }, () => S.id());
  S.k(all, 'opacity', [0, 16], [0, 1]);
  S.k(light, 'opacity', [512, 552], [0, 1], 'E');
  S.k(lift, 'y', [560, 612], [0, -170], 'E'); S.k(lift, 'scale', [560, 612], [1, 0.5], 'E');
  S.k(tilt, 'rotationY', [430, 476, 540], [0, -26, 0], 'power2.inOut');
  S.k(tiltX, 'rotationX', [430, 476, 540], [0, 14, 0], 'power2.inOut');
  S.k(solid, 'opacity', [506, 528], [0, 1]);
  let h = `<div id="${all}" style="${FILL}background:#000"><div id="${light}" style="${FILL}background:#fff"></div><div style="${FILL}" data-layout-ignore><div id="${lift}" style="${FILL}transform-origin:960px 520px;perspective:1700px;perspective-origin:960px 520px"><div id="${tiltX}" style="${FILL}transform-style:preserve-3d;transform-origin:960px 520px"><div id="${tilt}" style="${FILL}transform-style:preserve-3d;transform-origin:960px 520px">`;
  for (const kind of ['rect', 'pent', 'circle']) {
    const layer = S.id(), t1 = S.id(), t2 = S.id();
    S.k(layer, 'opacity', [506, 528], [1, 0]);
    if (Z[kind]) S.k(layer, 'z', [430, 468, 494, 508], [0, Z[kind], Z[kind], 0], 'power2.inOut');
    S.k(t1, 'opacity', [460, 508], [0, 0.92], 'E');
    S.k(t2, 'opacity', [460, 508], [0, 0.55], 'E');
    h += `<div id="${layer}" style="${FILL}clip-path:${CLIP[kind]}">`;
    for (const c of cellsFor(kind, WIN[kind], pool(folders[kind]))) {
      const id = S.id(), ang = rnd(`a${c.seed}`) * Math.PI * 2, dist = 1000 + rnd(`d${c.seed}`) * 600;
      S.js.push(`f("#${id}",${r4(Math.cos(ang) * dist)},${r4(Math.sin(ang) * dist)},${r4((rnd(`r${c.seed}`) - 0.5) * 18)},${r4((c.t0 * S.q) / FPS)},${r4((26 * S.q) / FPS)});`);
      if (c.p) usedThumbs.add(c.p);
      h += `<div id="${id}" style="position:absolute;left:${r4(c.x)}px;top:${r4(c.y)}px;width:${TILE - 2}px;height:${TILE - 2}px;overflow:hidden;opacity:0${c.p ? '' : ';background:rgba(255,255,255,.16)'}">${c.p ? `<img src="assets/${c.p.thumb}" style="width:100%;height:100%;object-fit:cover;filter:saturate(.9) contrast(1.05)" alt="">` : ''}</div>`;
    }
    h += `<div id="${t1}" style="${FILL}background:${COLOR[kind]};mix-blend-mode:multiply"></div><div id="${t2}" style="${FILL}background:${COLOR[kind]}"></div></div>`;
  }
  const over = REAL_SHAPE ? `<g clip-path="url(#${cp})">${rectEl(C.blueTeal)}${circEl(C.tealYellow)}</g>` : '';
  h += `<div id="${solid}" style="position:absolute;left:${r4(OX)}px;top:${r4(OY)}px"><svg width="${r4(SYM.w * K0)}" height="700" viewBox="0 0 ${SYM.w} ${SYM.h}" style="display:block"><defs><clipPath id="${cp}"><polygon points="${pentPts}"/></clipPath></defs>${rectEl(C.blue)}${pentEl(C.teal)}${circEl(C.yellow)}${over}${windowRect()}</svg></div>`;
  if (HAS_FULL && REAL_SHAPE) {
    S.k(real, 'opacity', [530, 552], [0, 1]);
    h += `<div id="${real}" style="position:absolute;left:${r4(OX)}px;top:${r4(OY)}px;width:${r4(SYM.w * K0)}px;height:700px;overflow:hidden"><img src="assets/logo/full.webp" style="position:absolute;left:${r4(-F.sym.x * K0)}px;top:${r4(-F.sym.y * K0)}px;width:${r4(F.w * K0)}px;max-width:none" alt=""></div>`;
  }
  h += '</div></div></div></div>';
  // 도형 옆 [이름] + 문구
  const pos = [
    [TONE.blue, `right:${r4(1920 - (X(R.x) - 30))}px;text-align:right`, Y(R.y) + 40, 90, 16],
    [TONE.teal, `right:${r4(1920 - (Math.min(...pentPx.map((p) => p[0])) - 30))}px;text-align:right`, Y(119), 220, 16],
    [TONE.yellow, `left:${r4(X(O.cx + O.r) + 34)}px;text-align:left`, Y(O.cy) - 22, 330, -16],
  ];
  (v.labels ?? DEFAULT_LABELS).slice(0, 3).forEach((l, i) => {
    const [color, side, top, at, dx] = pos[i], a = S.id(), b = S.id();
    S.k(a, 'opacity', [at, at + 18, 455, 471], [0, 1, 1, 0]); S.k(a, 'x', [at, at + 24], [dx, 0], 'E');
    S.k(b, 'opacity', [at + 16, at + 36], [0, 1]); S.k(b, 'y', [at + 16, at + 42], [10, 0], 'E');
    h += `<div id="${a}" style="position:absolute;top:${r4(top)}px;${side}"><div style="font-weight:800;font-size:48px;color:${color};letter-spacing:.5px">[${esc(l.name)}]</div><div id="${b}" style="margin-top:16px;font-weight:700;font-size:36px;line-height:1.45;color:rgba(255,255,255,.94)">${l.lines.map((t) => `<div>${esc(t)}</div>`).join('')}</div></div>`;
  });
  const mo = S.id();
  S.k(mo, 'opacity', [464, 484, 512, 530], [0, 1, 1, 0]);
  h += `<div id="${mo}" style="position:absolute;left:0;right:0;top:930px;text-align:center;font-weight:900;font-size:60px;letter-spacing:.5px">${(v.motto ?? ['배우고,', '성장하고,', '새로운 내일을 만나다.']).map((m, i) => `<span style="color:${[TONE.blue, TONE.teal, TONE.yellow][i % 3]}">${i ? ' ' : ''}${esc(m)}</span>`).join('')}</div>`;
  // 로고 글자 + 슬로건 + 지역
  const k = K0 * 0.5, top = 520 - 170 - (SYM.h * k) / 2 + F.word.y * k, wm = S.id(), sl = S.id(), ct = S.id();
  S.k(wm, 'opacity', [608, 630], [0, 1]); S.k(wm, 'y', [608, 636], [14, 0], 'E');
  S.k(sl, 'opacity', [624, 644], [0, 1]); S.k(ct, 'opacity', [636, 656], [0, 0.7]);
  const word = HAS_FULL
    ? `<div style="width:${r4(F.w * k)}px;height:${r4(F.word.h * k)}px;overflow:hidden;position:relative"><img src="assets/logo/full.webp" style="position:absolute;left:0;top:${r4(-F.word.y * k)}px;width:${r4(F.w * k)}px;max-width:none" alt=""></div>`
    : `<div style="${LOGO_BOX};height:${r4(F.word.h * k)}px;padding:0 60px;font-size:44px">로고 자리</div>`;
  h += `<div id="${wm}" style="position:absolute;left:0;right:0;top:${r4(top)}px;display:flex;flex-direction:column;align-items:center">${word}<div id="${sl}" style="margin-top:30px;font-weight:400;font-size:34px;color:${C.ink};letter-spacing:1.5px">${esc(v.slogan ?? '청년의 가능성으로 내일을 만드는 곳')}</div><div id="${ct}" style="margin-top:22px;font-weight:700;font-size:28px;color:${C.ink};letter-spacing:4px">${esc(v.cities ?? '')}</div></div>`;
  return h + '</div>';
}

function ending(S, s) {
  const v = s.view; S.q = s.len / 300;
  const st = v.lines2 ?? [v.line ?? ''], each = 186 / st.length, sky = S.id(), out = S.id(), l = S.id(), b = S.id();
  const RK = 1.25, bw = 932 * RK, bh = 524 * RK, hl = { a: C.blueTeal, b: C.blueTeal, t: C.blueTeal, y: C.blueTeal };
  let h = `<div style="${FILL}background:#fff"></div><div id="${sky}" style="${FILL}background:#BBE4FA"></div>`;
  S.k(sky, 'opacity', [196, 230], [0, 1], 'E');
  st.forEach((t, i) => {
    const s0 = 10 + i * each, s1 = s0 + each;
    h += `<div data-layout-allow-overlap style="${FILL}display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:${C.ink};font-weight:900;font-size:92px;letter-spacing:-1.5px;line-height:1.35">`;
    t.split('\n').forEach((r, j) => {
      const id = S.id(), a = s0 + j * 10;
      S.k(id, 'opacity', [a, a + 16, s1 - 14 + j * 3, s1 - 2 + j * 3], [0, 1, 1, 0]);
      S.k(id, 'y', [a, a + 26, s1 - 14, s1], [j ? 60 : 20, 0, 0, -16 - j * 8], 'E');
      h += `<div id="${id}">${rich(r, hl)}</div>`;
    });
    h += '</div>';
  });
  for (const [id, a] of [[l, 222], [b, 238]]) { S.k(id, 'opacity', [a, a + 20], [0, 1]); S.k(id, 'y', [a, a + 28], [12, 0], 'E'); }
  const box = (id, x, y, w, hh) => `<div id="${id}" style="position:absolute;left:${x * RK}px;top:${y * RK}px;width:${w * RK}px;height:${hh * RK}px;${LOGO_BOX};font-size:34px">로고 자리</div>`;
  h += `<div style="position:absolute;left:${(1920 - bw) / 2}px;top:${(1080 - bh) / 2}px;width:${bw}px;height:${bh}px">`;
  h += HAS_FULL ? `<img id="${l}" src="assets/logo/full.webp" style="position:absolute;left:${28 * RK}px;top:${155 * RK}px;width:${377 * RK}px" alt="">` : box(l, 28, 155, 377, 210);
  h += HAS_BRAND ? `<div id="${b}" style="position:absolute;left:${438 * RK}px;top:${196 * RK}px;width:${477 * RK}px;height:${130 * RK}px;overflow:hidden"><img src="assets/logo/brand_ref.jpg" style="position:absolute;left:${-438 * RK}px;top:${-196 * RK}px;width:${bw}px;max-width:none" alt=""></div>` : box(b, 438, 196, 477, 130);
  S.k(out, 'opacity', [280, 300], [0, 1]);
  return h + `</div><div id="${out}" style="${FILL}background:#000;opacity:0"></div>`;
}

/* ── 시간표: 장면 길이 = ceil(dur × 30) ── */
let acc = 0, tone = 'blue';
const SCENES = TL.scenes.map((s, i) => {
  const view = s.view ?? {}, len = Math.ceil((s.dur ?? 3) * FPS);
  if (s.type === 'part') tone = { pent: 'teal', circle: 'yellow' }[view.part] ?? 'blue'; // 장마다 색 하나
  const o = { ...s, view, i, from: acc, len, tone: view.tone ?? (TONE[view.bg] ? view.bg : tone) };
  acc += len;
  return o;
});
const TOTAL = acc;

/* ── 파일 쓰기 ── */
for (const d of ['compositions', 'assets']) fs.rmSync(path.join(OUT, d), { recursive: true, force: true });
for (const d of ['compositions', 'assets']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
const BEZIER = 'const bz=(a,b,c,d)=>x=>{if(x<=0)return 0;if(x>=1)return 1;let l=0,h=1,t=x;for(let i=0;i<40;i++){const u=1-t,p=3*u*u*t*a+3*u*t*t*c+t*t*t;if(p<x)l=t;else h=t;t=(l+h)/2}const u=1-t;return 3*u*u*t*b+3*u*t*t*d+t*t*t},E=bz(.33,0,.2,1),P=bz(.4,0,.6,1);';
const FLY = 'const f=(q,x,y,r,a,d)=>{tl.fromTo(q,{x,y,rotation:r,scale:1.6},{x:0,y:0,rotation:0,scale:1,duration:d,ease:E},a);tl.fromTo(q,{opacity:0},{opacity:1,duration:d,ease:v=>Math.min(1,E(v)/.2)},a)};';
const hosts = [];
for (const s of SCENES) {
  const S = new Scene(s), cid = S.pre, span = s.len + (s.i < SCENES.length - 1 ? XF : 0); // 다음 장면이 겹쳐 들어오는 동안 남는다
  const special = { intro, outro, ending }[s.type];
  let body = '';
  if (special) body = special(S, s);
  else if (SHOT[s.type]) body = shot(S, s);
  else warn.push(`모르는 장면 종류: ${s.type} (${s.id})`);
  if (!special && s.i && !s.view.cut) S.k(`${cid}-in`, 'opacity', [0, XF], [0, 1], 'E');
  fs.writeFileSync(path.join(OUT, 'compositions', `${cid}.html`), `<template>
<style>
${FACES}
#root{position:absolute;inset:0;overflow:hidden;font-family:'NanumSquareNeo'}
</style>
<div id="root" data-composition-id="${cid}" data-width="${W}" data-height="${H}" data-duration="${sec(span)}">
<div id="${cid}-in" style="${FILL}">
${body}
</div>
</div>
<script>
${BEZIER}
const tl=gsap.timeline({paused:true});
${s.type === 'outro' ? FLY : ''}
${S.js.join('\n')}
window.__timelines["${cid}"]=tl;
</script>
</template>
`);
  hosts.push(`<div id="${cid}" data-composition-id="${cid}" data-composition-src="compositions/${cid}.html" data-start="${secAt(s.from)}" data-duration="${sec(span)}" data-track-index="${s.i % 2}" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="z-index:${s.i + 1}"></div>`);
}
const copy = (from, to) => {
  if (!fs.existsSync(from)) { warn.push(`파일이 없습니다: ${from}`); return false; }
  fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); return true;
};
const A = (f) => path.join(OUT, 'assets', f);
for (const f of new Set(FACES.match(/[\w-]+\.ttf/g))) copy(path.join(HERE, '글꼴', f), A(`fonts/${f}`));
for (const p of usedPhotos) copy(path.join(WORK, '사진', path.basename(p.src)), A(p.src));
for (const p of usedThumbs) copy(path.join(WORK, '작은사진', path.basename(p.thumb)), A(p.thumb));
for (const c of usedClips) copy(path.join(WORK, '영상조각', path.basename(c.src)), A(c.src));
for (const [f, has] of [['full.webp', HAS_FULL], ['brand_ref.jpg', HAS_BRAND]]) if (has) copy(path.join(WORK, '로고', f), A(`logo/${f}`));

/* ── 소리 ── */
const audio = [], bgm = TL.bgm ?? {};
const length = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim());
if (bgm.file) {
  const f = path.join(WORK, '음악', path.basename(bgm.file)), to = `sound/bgm${path.extname(f)}`;
  if (copy(f, A(to))) {
    const d = Math.min(TOTAL / FPS, length(f) - (bgm.offset ?? 0));
    if (d < TOTAL / FPS - 0.5) warn.push(`음악이 영상보다 ${(TOTAL / FPS - d).toFixed(1)}초 짧습니다.`);
    audio.push(`<audio id="bgm" data-start="0" data-duration="${r4(d)}" data-media-start="${bgm.offset ?? 0}" data-track-index="10" data-volume="${db(bgm.gainDb)}" data-fade-in="${bgm.fadeIn ?? 0}" data-fade-out="${bgm.fadeOut ?? 2}" src="assets/${to}"></audio>`);
  }
} else warn.push('음악이 아직 없습니다.');
(TL.sfx ?? []).forEach((x, i) => {
  const s = SCENES.find((y) => y.id === x.scene);
  if (!s || x.mute) return;
  const name = path.basename(x.file), own = path.join(WORK, '효과음', name), f = fs.existsSync(own) ? own : path.join(HERE, '효과음', name);
  if (!copy(f, A(`sound/${name}`))) return;
  const st = s.from + Math.round(x.at * FPS), rate = x.rate ?? 1;
  const d = Math.min((x.trim ? x.trim[1] : Math.min(4, length(f))) / rate, (TOTAL - st) / FPS);
  audio.push(`<audio id="sfx-${i + 1}" data-start="${secAt(st)}" data-duration="${r4(d)}" data-media-start="${x.trim?.[0] ?? 0}" data-playback-rate="${rate}" data-track-index="${11 + (i % 3)}" data-volume="${db(x.gainDb)}" src="assets/sound/${name}"></audio>`);
});

fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${W}, height=${H}" />
<title>${esc(TL.title ?? '수료식 영상')}</title>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;overflow:hidden;background:#000}#main{position:relative;width:100%;height:100%;background:#000}</style>
</head>
<body>
<!-- 만들기.mjs가 만든 파일입니다. 고칠 때는 내용.json을 고치고 다시 만드세요. -->
<div id="main" data-composition-id="main" data-start="0" data-duration="${sec(TOTAL)}" data-fps="${FPS}" data-width="${W}" data-height="${H}">
${hosts.join('\n')}
${audio.join('\n')}
</div>
<script>window.__timelines=window.__timelines||{};window.__timelines["main"]=gsap.timeline({paused:true});</script>
</body>
</html>
`);
fs.writeFileSync(path.join(OUT, 'hyperframes.json'), JSON.stringify({ $schema: 'https://hyperframes.heygen.com/schema/hyperframes.json', paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' } }, null, 2));
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ id: 'graduation-video', name: TL.title ?? '수료식 영상' }, null, 2));
console.log(`장면 ${SCENES.length}개 · ${Math.floor(TOTAL / FPS / 60)}분 ${((TOTAL / FPS) % 60).toFixed(1)}초 · 사진 ${usedPhotos.size}장 → ${OUT}`);
for (const w of new Set(warn)) console.log(`! ${w}`);
