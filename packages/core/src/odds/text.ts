/** Scraped text is data. Anything quoted back to the person goes through here: one plain line, bounded. */
export function quote(text: string, max = 120): string {
  // eslint-disable-next-line no-control-regex
  const plain = text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

/** Collapse the odd long headings real postings use for their optional section into one the section reader knows. */
export function normalizeOptionalHeadings(description: string): string {
  return description
    .split('\n')
    .map((line) => {
      const t = line.trim();
      const isHeading = !/^[-•*·]/.test(t) && t.split(/\s+/).length <= 12 && t.length <= 90 && (/:\s*$/.test(t) || (t === t.toUpperCase() && /[A-Z]{3}/.test(t)));
      return isHeading && /\b(nice[- ]to[- ]have|not required|optional|bonus)\b/i.test(t) ? 'Nice to have:' : line;
    })
    .join('\n');
}
