import { HANDOFF_MOST, handoffHash } from '../handoff.ts';

/** Shown on phones and tablets only (style.css): the way to the same saved jobs on a computer. */
export const SEND_BUTTON = '<button class="btn ghost sm send-list" type="button" data-send-list>Send to computer</button>';

/** The same in the bar at the bottom of the jobs list, short enough to stay on one line there. */
export const SEND_BUTTON_SHORT = SEND_BUTTON.replace('>Send to computer<', ' aria-label="Send to computer">To computer<');

/** Opens the phone's share sheet with a link that holds these jobs, or copies the link. Returns what to tell the person. */
export async function sendList(base: string, ids: readonly string[]): Promise<string> {
  const url = `${location.origin}${base}saved/${handoffHash(ids)}`;
  const most = ids.length > HANDOFF_MOST ? ` It has your newest ${HANDOFF_MOST} jobs.` : '';
  if (navigator.share) {
    try {
      await navigator.share({ title: 'My saved jobs', url });
      return `Now open the link on your computer.${most}`;
    } catch (e) {
      // They closed the share sheet.
      if ((e as Error).name === 'AbortError') return '';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return `Link copied. Email or text it to yourself, then open it on your computer.${most}`;
  } catch {
    return 'This browser can’t share or copy the link.';
  }
}
