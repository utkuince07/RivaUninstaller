import folder from 'lucide-static/icons/folder.svg';
import key from 'lucide-static/icons/key-round.svg';
import link from 'lucide-static/icons/link.svg';
import cog from 'lucide-static/icons/cog.svg';
import heart from 'lucide-static/icons/folder-heart.svg';
import clap from 'lucide-static/icons/clapperboard.svg';
import box from 'lucide-static/icons/archive-restore.svg';
import undo from 'lucide-static/icons/undo-2.svg';
import check from 'lucide-static/icons/check.svg';
import mic from 'lucide-static/icons/mic.svg';

const ALL = { folder, key, link, cog, heart, clap, box, undo, check, mic };
/** x, y verilirse bir SVG'nin içine çizilir. */
export default function Icon({ n, size = 20, x, y, w = 2 }) {
  const html = { __html: ALL[n].replace(/[\s\S]*?<svg[^>]*>|<\/svg>/g, '') };
  return <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={html} />;
}
