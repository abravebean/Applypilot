// /app/: one press where the browser offers it (Chrome on Android), and only this phone's steps elsewhere.
interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
const el = (id: string) => document.getElementById(id)!;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
const android = /Android/.test(navigator.userAgent);
if (matchMedia('(display-mode: standalone)').matches) {
  for (const id of ['app-ios', 'app-android']) el(id).hidden = true;
  el('app-in').hidden = false;
} else if (ios) el('app-android').hidden = true;
else if (android) el('app-ios').hidden = true;

let offer: InstallOffer | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // our button asks instead
  offer = e as InstallOffer;
  el('app-now').hidden = false;
});
el('app-add').addEventListener('click', async () => {
  const asked = offer;
  offer = null; // an offer works once
  if (!asked) return;
  await asked.prompt();
  const { outcome } = await asked.userChoice;
  el('app-add').hidden = true;
  el('app-said').textContent = outcome === 'accepted' ? 'Added. Look for the icon on your home screen.' : 'Not added. The steps below work any time.';
});
