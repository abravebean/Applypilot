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
    title: 'No salary? No application.',
    day: '2027-01-01',
    jobs: [],
    more: { query: '?pay=1', label: 'Only jobs that list the pay' },
  },
  {
    title: 'Hate your boss? 5 boring remote jobs',
    day: '2026-12-29',
    jobs: ['0cixrfv0tx52yl', '1lu4qse1gow8ds', '11gzcy6041iz6k', '0pz6zfq1ohn96g', '0oicrli16bd7k8'],
    more: { query: '?workplace=remote&level=entry', label: 'All entry-level remote jobs' },
  },
  {
    title: 'He won’t buy you the bag? 5 remote jobs, no experience',
    day: '2026-12-29',
    jobs: ['050id681gq15ku', '0dtz2ab1kxirv1', '02ie2pz13md8ll', '0cixrfv0tx52yl', '0yldxc01kepkdm'],
    more: { query: '?workplace=remote&noexp=1', label: 'All remote jobs with no experience' },
  },
  {
    title: 'You’re not getting a job. Here’s why.',
    day: '2026-12-29',
    jobs: [],
    more: { query: '?posted=7', label: 'Only jobs posted this week' },
  },
  {
    title: 'Here’s why you’re still broke',
    day: '2026-12-29',
    jobs: [],
    more: { query: '?pay=40000', label: 'Only jobs that list the pay, $40k and up' },
  },
  {
    title: 'Guess the pay: 3 jobs, no degree',
    day: '2026-12-29',
    jobs: ['1y5awar1e5gpit', '1p0gt5x17rdfqr', '1l91rcn0h2z7tx'],
    more: { query: '?degree=none&pay=60000', label: 'All jobs with no degree, $60k and up' },
  },
  {
    title: '$36 an hour. No experience.',
    day: '2026-12-29',
    jobs: ['0ia6xiq1kq8ok0', '0yfsl3p0p4rvif', '0cnq71j0htaf4p', '1al4q3u0up14q4', '0z9vcs61wfd56w'],
    more: { query: '?train=1&pay=40000', label: 'All jobs that train you, $40k and up' },
  },
  {
    title: 'Top 5 remote entry-level jobs',
    day: '2026-12-28',
    jobs: ['0blmq4z04z8u1p', '1tidjby0vn9b4s', '1ccv6bc1novkue', '1hv05as14wo7o2', '11gzcy6041iz6k'],
    more: { query: '?workplace=remote&level=entry', label: 'All remote entry-level jobs' },
  },
];

/** Each post with its jobs that are still listed; the rest have closed. */
export function openPosts(jobs: ReadonlyMap<string, Job>, posts: readonly Post[] = POSTS): Array<{ post: Post; open: Job[]; closed: number }> {
  return posts.map((post) => {
    const open = post.jobs.flatMap((id) => jobs.get(id) ?? []);
    return { post, open, closed: post.jobs.length - open.length };
  });
}
