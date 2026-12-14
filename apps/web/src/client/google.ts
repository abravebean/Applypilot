/**
 * Optional "Continue with Google" on Match my resume. Google's sign-in script loads only after the person presses
 * the button. Google hands this page a signed ID token; the page reads the name and email from it, in the browser,
 * to fill the profile. Nothing goes to an ApplyPilot server (there is none), and the token itself isn't kept.
 */
export interface GoogleProfile { name: string; email: string }

/** The name and email inside a Google ID token (a JWT). Only read here, never sent anywhere. */
export function profileFromToken(token: string): GoogleProfile | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = decodeURIComponent(
      [...atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))]
        .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join(''),
    );
    const p = JSON.parse(json) as { name?: unknown; email?: unknown; email_verified?: unknown; iss?: unknown };
    if (p.iss !== 'https://accounts.google.com' && p.iss !== 'accounts.google.com') return null;
    const name = typeof p.name === 'string' ? p.name.trim().slice(0, 120) : '';
    const email = typeof p.email === 'string' && p.email_verified !== false ? p.email.trim().slice(0, 200) : '';
    return name || email ? { name, email } : null;
  } catch {
    return null;
  }
}

interface Gsi {
  accounts: { id: { initialize(o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }): void; renderButton(el: HTMLElement, o: Record<string, string | number>): void } };
}

/** Loads Google's script (first press only) and shows Google's own sign-in button in `slot`. */
export async function showGoogleButton(clientId: string, slot: HTMLElement, onProfile: (p: GoogleProfile) => void): Promise<void> {
  const w = window as unknown as { google?: Gsi };
  if (!w.google) {
    await new Promise<void>((ok, fail) => {
      const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true });
      s.onload = () => ok();
      s.onerror = () => fail(new Error('Google sign-in could not load. Check your connection, or skip it and choose your resume.'));
      document.head.append(s);
    });
  }
  const g = w.google!;
  g.accounts.id.initialize({
    client_id: clientId,
    callback: (r) => {
      const p = profileFromToken(r.credential);
      if (p) onProfile(p);
    },
  });
  slot.replaceChildren();
  g.accounts.id.renderButton(slot, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill' });
}
