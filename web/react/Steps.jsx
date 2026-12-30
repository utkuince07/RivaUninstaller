import { useRef } from 'react';
import { useInView } from 'motion/react';
import * as m from 'motion/react-m';
import Icon from './Icon.jsx';

const useGo = () => { const ref = useRef(); return [ref, useInView(ref, { once: true, amount: .6 }) ? 'on' : 'off']; };
const pop = { type: 'spring', stiffness: 320, damping: 19 };

/** Eşleştirme kodu hanelerinin dolması. */
export function Pair() {
  const [ref, go] = useGo();
  return <div className="pic code" ref={ref}>{[4, 8, 2, 0, 1, 7].map((n, i) => <span key={i}><m.b initial="off" animate={go} variants={{ off: { y: 34, opacity: 0 }, on: { y: 0, opacity: 1 } }} transition={{ ...pop, delay: .3 + i * .16 }}>{n}</m.b></span>)}</div>;
}

/** İzin anahtarının açılması. */
export function Allow() {
  const [ref, go] = useGo();
  return <div className="pic allow" ref={ref}><img src="/riva.png" alt="" width="46" height="46" /><b>Riva</b>
    <m.i initial="off" animate={go} variants={{ off: { backgroundColor: '#CFDDD9' }, on: { backgroundColor: '#0B7A6C' } }} transition={{ delay: 1, duration: .25 }}>
      <m.em initial="off" animate={go} variants={{ off: { x: 0 }, on: { x: 28 } }} transition={{ ...pop, delay: 1 }}><m.span initial="off" animate={go} variants={{ off: { scale: 0 }, on: { scale: 1 } }} transition={{ ...pop, delay: 1.2 }}><Icon n="check" size={18} w={3.4} /></m.span></m.em></m.i></div>;
}

/** Ana ekrandan bir uygulamanın kalkması; diğerleri boşluğu kapatır. */
export function Gone() {
  const [ref, go] = useGo(), C = ['#8BE8D6', '#FF7D5E', '#D3F2EB', '#5CCAB6'];
  return <div className="pic home" ref={ref}>{C.map((c, i) => <m.i key={c} style={{ background: c }} initial="off" animate={go}
    variants={i === 1 ? { off: { scale: 1, rotate: 0, opacity: 1 }, on: { scale: [1, 1.18, 0], rotate: [0, -10, 40], opacity: [1, 1, 0] } } : { off: { x: 0 }, on: { x: i > 1 ? -72 : 0 } }}
    transition={i === 1 ? { delay: 1.1, duration: .6, times: [0, .35, 1] } : { ...pop, damping: 24, delay: 1.6 + i * .06 }}>{i === 1 && <Icon n="mic" size={26} />}</m.i>)}</div>;
}
