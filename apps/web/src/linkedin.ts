/**
 * LinkedIn's people search for a company, limited to the person's own connections and theirs. The person
 * opens it themselves in a new tab, signed in as themselves: the site never reads LinkedIn.
 */
export function linkedinPeopleUrl(company: string): string {
  const name = company.replace(/\s+/g, ' ').trim();
  return name ? `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: name, network: '["F","S"]' })}` : '';
}

/** The same search for the company's recruiters, known to the person or not. */
export function linkedinRecruitersUrl(company: string): string {
  const name = company.replace(/\s+/g, ' ').trim();
  return name ? `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${name} recruiter` })}` : '';
}

/** The same search for one job title there, such as the manager the posting says the job reports to. */
export function linkedinJobTitleUrl(company: string, title: string): string {
  const name = company.replace(/\s+/g, ' ').trim();
  return name ? `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${name} ${title}` })}` : '';
}
