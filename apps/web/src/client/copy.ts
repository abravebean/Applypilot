/** Copies text and says so on the button itself for a moment. Without clipboard access, `fallback` selects it by hand. */
export async function copyFrom(button: HTMLElement, text: string, fallback?: () => void): Promise<void> {
  const label = button.querySelector<HTMLElement>('[data-copy-label]') ?? button;
  const was = label.dataset['was'] ?? label.textContent ?? '';
  label.dataset['was'] = was;
  try {
    await navigator.clipboard.writeText(text);
    label.textContent = 'Copied';
  } catch {
    fallback?.();
    label.textContent = 'Press Ctrl+C (or ⌘C)';
  }
  setTimeout(() => {
    label.textContent = was;
  }, 1800);
}
