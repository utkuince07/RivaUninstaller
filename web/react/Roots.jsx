import { useEffect, useState } from 'react';
import { useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import Icon from './Icon.jsx';
import { X } from './dil.js';

// Kökler: her biri programın diskte bıraktığı bir iz. d: kök yolu, x/y: ucu, at: taramada yandığı an
const ROOTS = [
  { n: 'folder', t: 'Program Files', x: 118, y: 352, d: 'M280 236C276 290 150 268 118 352' },
  { n: 'key', t: X('Kayıt anahtarı', 'Registry key'), x: 436, y: 372, d: 'M280 236C288 300 420 276 436 372' },
  { n: 'link', t: X('Kısayol', 'Shortcut'), x: 262, y: 412, d: 'M280 236C292 300 244 330 262 412' },
  { n: 'cog', t: X('Hizmet', 'Service'), x: 142, y: 470, d: 'M280 236C262 330 196 350 142 470' },
  { n: 'heart', t: X('Projelerim', 'My projects'), x: 432, y: 466, d: 'M280 236C296 330 330 420 432 466', keep: true },
].map(r => ({ ...r, at: .34 + (r.y - 340) / 150 * .22 }));
const BOX = { x: 280, y: 590 };

function Root({ r: q, p, i, chip, small }) {
  const r = small ? { ...q, x: 280 + (q.x - 280) * 1.3 } : q, s = .7 + i * .04, lit = useTransform(p, [r.at, r.at + .05], [0, 1]), back = useTransform(p, r.keep ? [0, 1] : [s, s + .13], r.keep ? [1, 1] : [1, 0]);
  const drawn = useTransform([lit, back], ([a, b]) => Math.min(a, b)), dull = useTransform(p, r.keep ? [0, 1] : [s, s + .13], r.keep ? [.5, .5] : [.5, 0]);
  const x = useTransform(p, [s, s + .16], [r.x, r.keep ? r.x : BOX.x]), y = useTransform(p, [s, s + .08, s + .16], [r.y, r.keep ? r.y : r.y - 26, r.keep ? r.y : BOX.y]);
  const scale = useTransform(p, [r.at - .02, r.at + .03, r.at + .07, s, s + .16], [.92, 1.12, 1, 1, r.keep ? 1 : .3]), opacity = useTransform(p, [s + .13, s + .16], [1, r.keep ? 1 : 0]);
  const fill = useTransform(lit, [0, 1], ['#0F5A4F', r.keep ? '#0F5A4F' : '#8BE8D6']), ink = useTransform(lit, [0, 1], ['#9CCFC5', r.keep ? '#D3F2EB' : '#03231E']);
  const w = 62 + r.t.length * 8.6;
  const seen = useTransform(drawn, [.1, .3], [0, 1]);
  if (!chip) return <g transform={small ? 'translate(-84 0) scale(1.3 1)' : undefined}>
    <m.path d={r.d} stroke="#2A7F71" strokeWidth="5" fill="none" strokeLinecap="round" style={{ opacity: dull }} />
    <m.path d={r.d} stroke={r.keep ? '#D3F2EB' : '#8BE8D6'} strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray={r.keep ? '2 12' : undefined} style={r.keep ? { opacity: lit } : { pathLength: drawn, opacity: seen }} />
  </g>;
  return <m.g style={{ x, y, scale, opacity, color: ink }}><g transform={small ? 'scale(1.35)' : undefined}><m.rect x={-w / 2} y="-23" width={w} height="46" rx="13" style={{ fill }} stroke={r.keep ? '#D3F2EB' : 'none'} strokeDasharray="5 5" strokeWidth="2" />
      <Icon n={r.n} size={20} x={-w / 2 + 14} y={-10} /><text x={-w / 2 + 43} y="6" fill="currentColor">{r.t}</text></g></m.g>;
}

const SAY = ['Program', X('Kökleri', 'Its roots'), X('Karantina', 'Quarantine')];
export default function Roots() {
  const still = useReducedMotion(), [steps] = useState(() => [...document.querySelectorAll('#adim li')]), [now, setNow] = useState(0);
  const [small, setSmall] = useState(false);
  useEffect(() => { const q = matchMedia('(max-width:600px)'), f = () => setSmall(q.matches); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  const { scrollYProgress } = useScroll({ target: { current: document.getElementById('adim') }, offset: ['start 60%', 'end 75%'] });
  const soft = useSpring(scrollYProgress, { stiffness: 120, damping: 28, restDelta: .001 }), p = still ? scrollYProgress : soft;
  useMotionValueEvent(p, 'change', v => setNow(v < .31 ? 0 : v < .66 ? 1 : 2));
  useEffect(() => steps.forEach((s, i) => s.classList.toggle('now', i === now)), [now, steps]);
  const up = useTransform(p, [.1, .3], [0, -210]), tilt = useTransform(p, [.1, .16, .3], [0, -7, 14]), fade = useTransform(p, [.24, .3], [1, 0]), ring = useTransform(p, [0, .12], [0, 1]), ringOn = useTransform(p, [0, .005], [0, 1]);
  const scan = useTransform(p, [.32, .6], [236, 540]), seen = useTransform(p, [.31, .34, .58, .62], [0, 1, 1, 0]);
  const lid = useTransform(p, [.6, .68, .92, .97], [0, -20, -20, 0]), turn = useTransform(p, [.6, .68, .92, .97], [0, -9, -9, 0]), crate = useTransform(p, [.56, .66], [130, 0]), bump = useTransform(p, [.95, .975, 1], [1, 1.05, 1]);
  return <svg viewBox="0 0 560 660" className="roots" fontFamily="Figtree,sans-serif" fontSize="16" fontWeight="650">
    <rect x="-900" y="-400" width="2400" height="900" fill="#D3F2EB" /><circle cx="452" cy="92" r="44" fill="#fff" />
    <path d="M-900 236H0C120 226 200 240 280 236S470 228 560 238H1500V1200H-900Z" fill="#0B5148" /><path d="M-900 392H0C150 372 260 410 380 388S520 380 560 392H1500V1200H-900Z" fill="#084339" /><path d="M-900 540H0C130 524 300 556 560 532H1500V1200H-900Z" fill="#053B34" />
    {ROOTS.map((r, i) => <Root key={r.t} r={r} p={p} i={i} small={small} />)}{ROOTS.map((r, i) => <Root key={r.t} r={r} p={p} i={i} small={small} chip />)}
    <m.g style={{ y: scan, opacity: seen }}><rect x="-900" y="-70" width="2400" height="70" fill="url(#isik)" /><rect x="-900" width="2400" height="3" fill="#8BE8D6" /></m.g>
    <defs><linearGradient id="isik" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#8BE8D6" stopOpacity="0" /><stop offset="1" stopColor="#8BE8D6" stopOpacity=".34" /></linearGradient></defs>
    <m.g style={{ y: up, rotate: tilt, opacity: fade }}><rect x="212" y="102" width="136" height="136" rx="32" fill="#FF7D5E" /><path d="M212 206v0a32 32 0 0 0 32 32h72a32 32 0 0 0 32-32v0c-30 14-106 14-136 0Z" fill="#E9633F" />
      <g color="#2B0A02"><Icon n="clap" size={62} x={249} y={132} w={1.8} /></g><m.rect x="201" y="91" width="158" height="158" rx="42" fill="none" stroke="#053B34" strokeWidth="6" strokeLinecap="round" style={{ pathLength: ring, opacity: ringOn }} /></m.g>
    <m.g style={{ y: crate, scale: bump, transformOrigin: '280px 600px' }}><m.g style={{ y: lid, rotate: turn, transformOrigin: '178px 566px' }}><rect x="170" y="554" width="220" height="24" rx="8" fill="#FF9177" /></m.g>
      <path d="M182 578h196v56a14 14 0 0 1-14 14H196a14 14 0 0 1-14-14Z" fill="#FF7D5E" /><path d="M182 578h196v12H182Z" fill="#E9633F" /><g color="#2B0A02"><Icon n="box" size={24} x={208} y={606} /></g><text x="242" y="624" fill="#2B0A02" fontSize="18">{X('Karantina', 'Quarantine')}</text></m.g>
    <text x={small ? -40 : 28} y={small ? 52 : 44} fill="#053B34" fontSize={small ? 25 : 18}>{SAY[now]}</text>
  </svg>;
}
