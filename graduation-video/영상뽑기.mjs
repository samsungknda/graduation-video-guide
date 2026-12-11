// 만들어진 영상 프로젝트를 MP4로 뽑고 소리 크기를 맞춘다.
//   node 영상뽑기.mjs <작업 폴더> [시안|최종]
// 시안: 빠르게, 시안\시안N.mp4 + 시안N_내용.json · 최종: 높은 화질, 완성\영상 제목.mp4
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const WORK = path.resolve(process.argv[2] ?? '.'), FINAL = process.argv[3] === '최종';
const PROJ = path.join(WORK, '영상');
if (!fs.existsSync(path.join(PROJ, 'index.html'))) { console.error('먼저 만들기.mjs를 실행하세요.'); process.exit(1); }
const TL = JSON.parse(fs.readFileSync(path.join(WORK, '내용.json'), 'utf8').replace(/^﻿/, ''));
const dir = path.join(WORK, FINAL ? '완성' : '시안');
fs.mkdirSync(dir, { recursive: true });
let name = `${(TL.title ?? '수료식 영상').replace(/[\\/:*?"<>|]/g, '_')}.mp4`;
if (!FINAL) { let n = 1; while (fs.existsSync(path.join(dir, `시안${n}.mp4`))) n++; name = `시안${n}.mp4`; }
const out = path.join(dir, name), raw = path.join(WORK, '_렌더중.mp4');

const started = Date.now();
// 윈도우에서 npx는 npx.cmd라 shell이 필요하다. 인자는 모두 고정 문자열이고 출력 경로는 상대 경로로 준다
const r = spawnSync(`npx --yes hyperframes@0.9.38 render --quality ${FINAL ? 'high' : 'draft'} --output ../_렌더중.mp4`, { cwd: PROJ, shell: true, stdio: ['ignore', 'inherit', 'inherit'] });
if (r.status !== 0 || !fs.existsSync(raw)) { console.error('영상을 뽑지 못했습니다. 위 오류를 확인하세요.'); process.exit(1); }

// 소리 크기를 -16 LUFS로 맞춘다 (두 번 재는 방식). 소리가 없으면 그대로 둔다
const ff = (args) => spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
const T = 'loudnorm=I=-16:TP=-1.5:LRA=11';
const m = ff(['-i', raw, '-af', `${T}:print_format=json`, '-f', 'null', '-']).stderr.match(/\{[^{}]*"input_i"[^{}]*\}/);
const v = m ? JSON.parse(m[0]) : null;
let ok = false;
if (v && Number.isFinite(Number(v.input_i))) {
  const a = `${T}:measured_I=${v.input_i}:measured_TP=${v.input_tp}:measured_LRA=${v.input_lra}:measured_thresh=${v.input_thresh}:offset=${v.target_offset}:linear=true`;
  ok = ff(['-i', raw, '-c:v', 'copy', '-af', a, '-ar', '48000', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out]).status === 0;
}
if (ok) fs.rmSync(raw); else fs.renameSync(raw, out);
// 되돌릴 수 있게 이 시안을 만든 구성도 함께 남긴다 (시안N_내용.json)
if (!FINAL) fs.copyFileSync(path.join(WORK, '내용.json'), path.join(dir, name.replace('.mp4', '_내용.json')));
console.log(`완료: ${out} (${((Date.now() - started) / 60000).toFixed(1)}분${ok ? '' : ' · 소리 크기 조정 안 함'})`);
