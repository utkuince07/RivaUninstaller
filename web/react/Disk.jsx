import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import Icon from './Icon.jsx';
import { X } from './dil.js';

// ad, GB, tazelik (0 yeni açıldı, 3 çoktandır açılmadı)
const APPS = [[X('Eski oyun', 'Old game'), 71, 3], [X('Yarış oyunu', 'Racing game'), 36, 2], [X('Fotoğraf programı', 'Photo editor'), 18, 0], [X('Video düzenleyici', 'Video editor'), 14, 3], [X('Ofis paketi', 'Office suite'), 9, 0], [X('3B çizim', '3D drawing'), 8, 1], [X('Tarayıcı', 'Browser'), 5, 0], [X('Müzik', 'Music'), 4, 0], [X('Antivirüs denemesi', 'Antivirus trial'), 4, 3], [X('Toplantı', 'Meetings'), 3, 1], [X('Yazıcı yardımcısı', 'Printer helper'), 2, 2]].map(([n, g, s], i) => ({ n, g, s, i }));
const BG = ['#0B5148', '#137566', '#3AA893', '#8BE8D6'], FG = ['#D3F2EB', '#fff', '#03231E', '#03231E'];

/** Kareye yakın yerleşim (squarified treemap). */
function layout(items, W, H) {
  const out = new Map(), k = W * H / items.reduce((a, b) => a + b.g, 0); let x = 0, y = 0, w = W, h = H, i = 0;
  while (i < items.length) {
    const side = Math.min(w, h); let row = [], area = 0, worst = 1 / 0;
    while (i + row.length < items.length) {
      const v = items[i + row.length].g * k, a = area + v, q = Math.max(...row.concat(v).map(z => Math.max(side * side * z / (a * a), a * a / (side * side * z))));
      if (q > worst) break; row.push(v); area = a; worst = q;
    }
    const t = area / side; let o = 0;
    row.forEach((v, n) => { const l = v / t; out.set(items[i + n].i, w >= h ? { x, y: y + o, w: t, h: l } : { x: x + o, y, w: l, h: t }); o += l; });
    if (w >= h) { x += t; w -= t; } else { y += t; h -= t; } i += row.length;
  }
  return out;
}

/** Kaldırılan kutunun parçaları: önce dağılır, sonra karantinaya çekilir. */
function Shards({ box, to, onDone }) {
  const cols = Math.max(2, Math.min(5, Math.round(box.w / 80))), rows = Math.max(2, Math.min(4, Math.round(box.h / 80))), w = box.w / cols, h = box.h / rows;
  const all = Array.from({ length: cols * rows }, (_, k) => {
    const c = k % cols, r = k / cols | 0, x = box.x + c * w, y = box.y + r * h, a = Math.atan2(r + .5 - rows / 2, c + .5 - cols / 2), f = 26 + (k * 37 % 40);
    return { k, x, y, bx: x + Math.cos(a) * f, by: y + Math.sin(a) * f, spin: (k * 53 % 90) - 45, wait: (rows - r) * .035 + (k * 29 % 12) / 100 };
  });
  return all.map(s => <m.i key={s.k} className="shard" style={{ width: w - 4, height: h - 4 }}
    initial={{ x: s.x, y: s.y, scale: 1, rotate: 0, opacity: 1 }}
    animate={{ x: [s.x, s.bx, to.x - w / 2], y: [s.y, s.by, to.y - h / 2], scale: [1, .86, .12], rotate: [0, s.spin, s.spin * 3], opacity: [1, 1, .9] }}
    transition={{ duration: 1.05, times: [0, .3, 1], ease: ['easeOut', [.6, 0, .85, .4]], delay: s.wait }}
    onAnimationComplete={s.k ? undefined : onDone} />);
}

export default function Disk() {
  const still = useReducedMotion(), area = useRef(), root = useRef(), tray = useRef(), num = useRef(), touched = useRef(false);
  const [size, setSize] = useState(null), [gone, setGone] = useState([]), [burst, setBurst] = useState(null), [hit, setHit] = useState(0);
  useLayoutEffect(() => { const f = () => setSize({ w: area.current.clientWidth, h: area.current.clientHeight }), o = new ResizeObserver(f); f(); o.observe(area.current); return () => o.disconnect(); }, []);
  const left = APPS.filter(a => !gone.includes(a.i)), pos = size && layout(left, size.w, size.h), freed = gone.reduce((t, i) => t + APPS[i].g, 0);
  useEffect(() => {
    const from = parseInt(num.current.textContent) || 0; if (still) { num.current.textContent = freed + ' GB'; return; }
    const c = animate(from, freed, { duration: .9, delay: freed > from ? .7 : 0, ease: 'easeOut', onUpdate: v => { num.current.textContent = Math.round(v) + ' GB'; } }); return () => c.stop();
  }, [freed, still]);
  const remove = a => {
    if (burst || left.length < 3) return;
    const p = pos.get(a.i), R = root.current.getBoundingClientRect(), T = tray.current.getBoundingClientRect();
    if (!still) setBurst({ key: a.i, box: { ...p, w: p.w - 6, h: p.h - 6 }, to: { x: T.left - R.left + 12, y: T.top - R.top + T.height / 2 } });
    setGone(g => [...g, a.i]);
  };
  const auto = useRef(); auto.current = () => { if (!touched.current && scrollY < 300 && !document.hidden && pos) remove(APPS[3]); };
  useEffect(() => { if (still) return; const t = setTimeout(() => auto.current(), 2800); return () => clearTimeout(t); }, [still]);
  return <div ref={root} className="diskin">
    <div className="tiles" ref={area}><AnimatePresence>{pos && left.map(a => {
      const p = pos.get(a.i), w = Math.max(0, p.w - 6), h = Math.max(0, p.h - 6), tiny = w < 86 || h < 68;
      return <m.button key={a.i} className={'tile' + (tiny ? ' tiny' : '')} aria-label={`${a.n}, ${a.g} GB. ${X('Kaldır', 'Uninstall')}`} onClick={() => { touched.current = true; remove(a); }}
        style={{ background: BG[a.s], color: FG[a.s], fontSize: w > 230 && h > 150 ? 22 : 16 }}
        initial={{ x: p.x, y: p.y - 90, width: w, height: h, opacity: 0, rotate: a.i % 2 ? 3 : -3 }} animate={{ x: p.x, y: p.y, width: w, height: h, opacity: 1, rotate: 0 }}
        exit={{ opacity: 0, transition: { duration: .05 } }} whileHover={burst ? undefined : { backgroundColor: '#FF7D5E', color: '#2B0A02' }} whileTap={{ scale: .97 }}
        transition={{ type: 'spring', stiffness: 170, damping: 21, delay: size && !gone.length && !touched.current ? a.i * .05 : 0, backgroundColor: { duration: .2 }, color: { duration: .2 }, scale: { duration: .1 } }}>
        <span>{a.n}</span><small>{a.g} GB</small></m.button>;
    })}</AnimatePresence></div>
    <div className="free"><div><b ref={num}>0 GB</b><span>{X('açıldı', 'freed')}</span></div>
      <m.div className="tray" ref={tray} key={hit} animate={hit ? { scale: [1, 1.14, 1], y: [0, 5, 0] } : {}} transition={{ duration: .45 }}><Icon n="box" size={22} /><span role="status">{gone.length ? X(`Karantinada ${gone.length * 3} kalıntı`, `${gone.length * 3} leftovers in quarantine`) : X('Karantina boş', 'Quarantine is empty')}</span></m.div>
      {gone.length > 0 && <button onClick={() => { touched.current = true; setBurst(null); setGone(g => g.slice(0, -1)); }}><Icon n="undo" />{X('Geri al', 'Undo')}</button>}</div>
    <p className="hint">{X('Bir programa bas, kaldırılışını izle. Parlak kutular uzun süredir açılmamış. Örnek veri.', 'Click a program and watch it go. Bright boxes have gone unused the longest. Sample data.')}</p>
    {burst && <Shards key={burst.key} {...burst} onDone={() => { setBurst(null); setHit(n => n + 1); }} />}
  </div>;
}
