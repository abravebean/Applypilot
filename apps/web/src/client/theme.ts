/**
 * Dark mode. Each page sets its colors before it is drawn (THEME_NOW in build.ts); this works the button in the header.
 * It follows the device until someone picks the other one, and goes back to following once they pick what the device has.
 */
import { countVisit } from './count.ts';
import { getTheme, setTheme, type Theme } from './local.ts';

const root = document.documentElement;
const device = matchMedia('(prefers-color-scheme: dark)');
const deviceTheme = (): Theme => (device.matches ? 'dark' : 'light');
const button = document.querySelector<HTMLButtonElement>('#theme');

function show(theme: Theme) {
  if (theme === 'dark') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  button?.setAttribute('aria-pressed', String(theme === 'dark'));
}
const now = () => show(getTheme() ?? deviceTheme());

button?.addEventListener('click', () => {
  const next: Theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next === deviceTheme() ? null : next);
  show(next); // also where the browser keeps nothing
});
device.addEventListener('change', now);
addEventListener('storage', now); // picked in another tab
now();
countVisit(); // stands here because every page loads this file
