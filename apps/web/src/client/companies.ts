// Companies page: filter the list as you type. Progressive enhancement — the full list is in the HTML,
// so it works without this; the script just hides rows that don't match. Loaded as a module (not inline),
// so it stays within the site's Content-Security-Policy.
const q = document.getElementById('cq') as HTMLInputElement | null;
const items = [...document.querySelectorAll<HTMLLIElement>('#company-list li')];
q?.addEventListener('input', () => {
  const v = q.value.toLowerCase();
  for (const li of items) li.hidden = !li.textContent!.toLowerCase().includes(v);
});
