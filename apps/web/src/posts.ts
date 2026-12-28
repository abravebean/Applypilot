/**
 * Our posts on social media, and the page a post's link opens (/ig/ from Instagram, /tt/ from TikTok): the jobs each
 * post showed, while they are still open, and the search that finds more like them. Newest post first.
 */
import { CHANNELS, type Channel } from './channels.ts';
import type { Job } from './shared.ts';

export { CHANNELS, type Channel };

export interface Post {
  /** The post's own first words, so the person knows it is the one they saw. */
  title: string;
  day: string;
  /** Jobs it showed, by their id here, in the order shown. */
  jobs: string[];
  /** The site's search that finds more like them, and what its link says. */
  more: { query: string; label: string };
}

export const POSTS: readonly Post[] = [
  {
    title: '5 remote jobs. No degree.',
    day: '2026-12-28',
    jobs: ['0ud938w1dricmm', '1e23ewq0jq720o', '066o2gv1vlk6ap', '1uzc7t61t90x2k', '1vjp8a20nvlzyg'],
    more: { query: '?workplace=remote&nodegree=1', label: 'All remote jobs, no degree' },
  },
  {
    title: '$25+ an hour. They train you.',
    day: '2026-12-28',
    jobs: ['0cnq71j0htaf4p', '1al4q3u0up14q4', '0z9vcs61wfd56w', '1uep4091vd7wv3', '0clfn6y1d8bias'],
    more: { query: '?train=1&pay=40000', label: 'All jobs that train you, $40k and up' },
  },
  {
    title: 'Does your state tell you the pay?',
    day: '2026-12-28',
    jobs: [],
    more: { query: '?pay=40000', label: 'Only jobs that list the pay, $40k and up' },
  },
];

/** Each post with its jobs that are still listed; the rest have closed. */
export function openPosts(jobs: ReadonlyMap<string, Job>, posts: readonly Post[] = POSTS): Array<{ post: Post; open: Job[]; closed: number }> {
  return posts.map((post) => {
    const open = post.jobs.flatMap((id) => jobs.get(id) ?? []);
    return { post, open, closed: post.jobs.length - open.length };
  });
}
