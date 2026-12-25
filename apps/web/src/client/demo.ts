/**
 * The short demo beside "Start here" on the home page: three scenes drawn with the page's own markup and style, so there
 * is no video to download. It plays through once when it comes into view, and only for people who haven't asked their
 * device for less motion; the button pauses it or plays it again.
 */
const SCENE_MS = 4200;
const SCENES = 3;

export function setupDemo(box: HTMLElement, steps: HTMLElement[]): void {
  const button = box.querySelector<HTMLButtonElement>('button')!;
  let scene = 1;
  let timer: number | undefined;
  const draw = () => {
    box.dataset.scene = String(scene);
    steps.forEach((li, i) => li.classList.toggle('on', i < scene));
  };
  const label = (text: string) => {
    button.textContent = text;
  };
  const stop = (text: string) => {
    clearTimeout(timer);
    timer = undefined;
    box.classList.remove('playing');
    label(text);
  };
  const next = () => {
    if (scene === SCENES) return stop('Play again');
    scene++;
    draw();
    timer = window.setTimeout(next, SCENE_MS);
  };
  const play = () => {
    if (scene === SCENES) scene = 1;
    draw();
    box.classList.add('playing');
    label('Pause');
    timer = window.setTimeout(next, SCENE_MS);
  };
  button.hidden = false;
  button.addEventListener('click', () => {
    seen.disconnect(); // theirs to start and stop from now on
    if (timer === undefined) play();
    else stop('Play');
  });
  const seen = new IntersectionObserver(
    (all) => {
      if (!all.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      play();
    },
    { threshold: 0.6 },
  );
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) seen.observe(box);
}
