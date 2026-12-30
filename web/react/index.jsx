import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import Disk from './Disk.jsx';
import Roots from './Roots.jsx';
import { Pair, Allow, Gone } from './Steps.jsx';

const put = (id, el) => { const n = document.getElementById(id); if (n) createRoot(n).render(<LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user">{el}</MotionConfig></LazyMotion>); };
put('disk', <Disk />);
put('kok', <Roots />);
put('k1', <Pair />); put('k2', <Allow />); put('k3', <Gone />);
