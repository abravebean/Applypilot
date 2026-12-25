/** Sideways swipes on the list's rows (or `each` of something else), for touch only. Scrolling and pinching stay the browser's (`touch-action` in style.css). */
export type Way = 'left' | 'right';

/** Further than this sideways, or a third of a narrow row, and letting go does it. */
const FAR = 110;
/** A finger moves this much before it is clear whether it swipes or scrolls. */
const SURE = 12;
/** Phones go back and forward with a swipe from the edge of the screen: those are left alone. */
const EDGE = 24;

export function onSwipe(list: HTMLElement, host: { can: (row: HTMLElement, way: Way) => boolean; done: (row: HTMLElement, way: Way) => void }, each = '.row.has-acts') {
  let at: { row: HTMLElement; id: number; x: number; y: number; moving: boolean; dx: number } | null = null;
  let swipedAt = -Infinity;

  const reset = () => {
    if (!at) return;
    at.row.classList.remove('swiping', 'far');
    delete at.row.dataset.swipe;
    at.row.style.removeProperty('--dx');
    at = null;
  };
  const far = (row: HTMLElement) => Math.min(FAR, row.offsetWidth / 3);

  list.addEventListener('pointerdown', (e) => {
    reset(); // a second finger is a pinch, not a swipe
    swipedAt = -Infinity; // a new touch is its own tap, like Undo right after a swipe
    if (e.pointerType !== 'touch' || !e.isPrimary || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    const row = (e.target as HTMLElement).closest<HTMLElement>(each);
    if (row) at = { row, id: e.pointerId, x: e.clientX, y: e.clientY, moving: false, dx: 0 };
  });
  list.addEventListener('pointermove', (e) => {
    if (!at || e.pointerId !== at.id) return;
    const [dx, dy] = [e.clientX - at.x, e.clientY - at.y];
    if (!at.moving) {
      if (Math.hypot(dx, dy) < SURE) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) return reset();
      at.moving = true;
      at.row.classList.add('swiping');
    }
    const way: Way = dx > 0 ? 'right' : 'left';
    at.dx = host.can(at.row, way) ? dx : 0;
    at.row.style.setProperty('--dx', `${at.dx}px`);
    at.row.dataset.swipe = at.dx ? way : '';
    at.row.classList.toggle('far', Math.abs(at.dx) >= far(at.row));
  });
  list.addEventListener('pointerup', (e) => {
    if (!at || e.pointerId !== at.id) return;
    const { row, dx, moving } = at;
    if (moving) swipedAt = e.timeStamp;
    reset();
    if (moving && Math.abs(dx) >= far(row)) host.done(row, dx > 0 ? 'right' : 'left');
  });
  list.addEventListener('pointercancel', reset);
  // Letting go of a swipe is not a tap on the job.
  list.addEventListener(
    'click',
    (e) => {
      if (e.timeStamp - swipedAt > 400) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
}
