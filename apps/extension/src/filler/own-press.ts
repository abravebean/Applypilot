/**
 * Fill's buttons sit in the page, so the page's own scripts can reach them and press them. Only the person's real press
 * may put their details on a form, save or forget an answer, or record a job: a press made by a script goes nowhere.
 */
export function onlyRealPresses(root: ShadowRoot): void {
  for (const type of ['click', 'input', 'change', 'submit']) {
    root.addEventListener(
      type,
      (e) => {
        if (e.isTrusted) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  }
}
