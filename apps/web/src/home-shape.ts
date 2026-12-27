/**
 * The home page shows a question and tiles until there is a search, and less than that once there is a resume. Which of
 * them a visitor gets is known from the address and from what the browser keeps, so a few lines in the page itself say it
 * before anything is drawn. Left to client/jobs.ts, the page jumped by a third of the screen when that arrived.
 */
/** The names `filtersToQuery` gives each filter, all but the order of the list. */
export const FILTER_NAMES = ['q', 'exact', 'field', 'workplace', 'level', 'place', 'within', 'state', 'role', 'remote', 'type', 'term', 'posted', 'pay', 'company', 'region', 'visa', 'nodegree', 'noexp', 'quick', 'train', 'shift', 'now', 'offers', 'short', 'livein', 'degree', 'degreeunk', 'payunk'];

/** Stands first in the page's body. Plain old JavaScript: it runs in every browser, unread by esbuild. */
export const HOME_SHAPE = `(function(c,q,p){try{p=localStorage.getItem('ap.profile.v1');q=JSON.parse(localStorage.getItem('ap.search.v1'))}catch(e){}q=location.search||String(q||'');if(p&&p!=='null')c.add('has-resume','for-you');if(/[?&](?:${FILTER_NAMES.join('|')})=[^&]|[?&]page=(?:[2-9]|1\\d)/.test(q)||p&&location.hash==='#near')c.remove('home','simple')})(document.body.classList)`;
