/** Sends fields to FormSubmit, which emails them. Throws unless the service says they were sent. */
export async function postForm(action: string, fields: Record<string, unknown>): Promise<void> {
  // keepalive: the message still goes if the person moves on to another page.
  const r = await fetch(action.replace('formsubmit.co/', 'formsubmit.co/ajax/'), { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(fields), keepalive: true });
  const answer = (await r.json()) as { success?: unknown };
  if (String(answer.success) !== 'true') throw new Error('not sent');
}
