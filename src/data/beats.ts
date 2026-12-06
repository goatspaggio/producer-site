import peaks from './peaks.json';

export interface Beat {
  slug: string;
  title: string;
  /** Short genre tag. */
  tag: string;
  /** One-line, concrete description (Made to Stick: a scene, not adjectives). */
  line: string;
  /** Artists whose sound it leans towards: used for "type beat" search links. */
  vibe: string[];
  peaks: number[];
  /** Seconds of audio on the site. */
  duration: number;
  /** true: the whole beat is online; false: a 30 s preview. */
  full: boolean;
}

const meta: Omit<Beat, 'peaks' | 'duration' | 'full'>[] = [
  { slug: 'momoney', title: 'Momoney', tag: 'Vibe leggera', line: 'Finestrino giù, nessuna fretta di arrivare.', vibe: ['Future'] },
  { slug: 'extendo', title: 'Extendo', tag: 'Trap hard', line: 'Per quando devi entrare e la porta è chiusa.', vibe: [] },
  { slug: 'non-sai', title: 'Non sai', tag: 'Rage triste', line: 'Urli sopra, ma ti fa male lo stesso.', vibe: ['Aira'] },
  { slug: 'jumpin', title: 'Jumpin', tag: 'Trap hard', line: 'Rimbalza. Non chiede il permesso a nessuno.', vibe: [] },
  { slug: 'rock', title: 'Rock', tag: 'Boss music, malinconica', line: 'Passo lento, catena al collo, un filo di malinconia.', vibe: ['Rick Ross'] },
];

const data = peaks as Record<string, { peaks: number[]; duration?: number; full?: boolean }>;

export const beats: Beat[] = meta.map((m) => ({
  ...m,
  peaks: data[m.slug]?.peaks ?? [],
  duration: data[m.slug]?.duration ?? 30,
  full: data[m.slug]?.full ?? false,
}));
export const beatBySlug = (slug: string) => beats.find((b) => b.slug === slug);
