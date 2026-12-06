// Shared by the brief builder page and the checkout API: the server only accepts these values.
export const MOODS = ['Triste', 'Dark', 'Hard', 'Rage', 'Melodico', 'Chill', 'Spaccone', 'Nostalgico', 'Da club', 'Epico'] as const;
export const USES = ['Singolo', 'Freestyle / video', 'EP o album', 'Altro'] as const;
export const MAX_MOODS = 3;
export const MAX_REFS = 3;
export const YT_ID = /^[\w-]{11}$/;

/** Extracts the 11-char video id from any common YouTube URL form, or null. */
export function youtubeId(input: string): string | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null;
  }
  return id && YT_ID.test(id) ? id : null;
}
