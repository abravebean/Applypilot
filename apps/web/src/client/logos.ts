/** Company logos on lists made from the visitor's resume or saved jobs, from the one file that holds them all. */
import { dataUrl, fetchAgain } from '../data-file.ts';
import { readLogos } from '../logo-pack.ts';

let pack: Map<string, Uint8Array<ArrayBuffer>> | null = null;
let due: Promise<void> | null = null;
const urls = new Map<string, string>();

/** A few megabytes: not for someone who asked their browser to save data, or on a slow connection. */
function slow(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(c?.saveData) || /(^|-)[23]g$/.test(c?.effectiveType ?? '');
}

function draw(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('.logo[data-logo]')) {
    const name = el.dataset.logo!;
    const body = pack!.get(name);
    delete el.dataset.logo;
    if (!body) continue;
    if (!urls.has(name)) urls.set(name, URL.createObjectURL(new Blob([body], { type: `image/${name.split('.').pop()!.replace('jpg', 'jpeg')}` })));
    const img = new Image(28, 28);
    img.alt = '';
    // A picture the browser can't read leaves the initials.
    img.onload = () => {
      el.classList.add('img');
      el.replaceChildren(img);
    };
    img.src = urls.get(name)!;
  }
}

/** Puts the logos on the badges in `root` that only name one. Initials stay until, and unless, the file arrives. */
export function fillLogos(root: ParentNode, base: string): void {
  if (!root.querySelector('.logo[data-logo]') || slow()) return;
  if (pack) return draw(root);
  due ??= fetchAgain(dataUrl(base, 'data/logos.js'))
    .then(async (r) => {
      if (r.ok) pack = readLogos(new Uint8Array(await r.arrayBuffer()));
    })
    .catch(() => {});
  void due.then(() => pack && draw(root));
}
