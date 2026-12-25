/**
 * What the PDF reader expects and some phones still lack: it stops at its first line without `Iterator` (Safari before 18.4,
 * so any iPhone not updated since early 2025). Each is added only where missing.
 */
export function readyForPdf() {
  const all = globalThis as { Iterator?: unknown };
  const steps = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())) as Record<string, unknown>;
  const add = (to: object, name: string, value: unknown) => {
    if (!(name in to)) Object.defineProperty(to, name, { value, configurable: true, writable: true });
  };
  if (!all.Iterator) {
    const Iterator = function () {};
    Object.defineProperty(Iterator, 'prototype', { value: steps });
    all.Iterator = Iterator;
  }
  add(steps, 'map', function* (this: Iterable<unknown>, change: (x: unknown, i: number) => unknown) {
    let i = 0;
    for (const x of this) yield change(x, i++);
  });
  add(steps, 'filter', function* (this: Iterable<unknown>, keep: (x: unknown, i: number) => unknown) {
    let i = 0;
    for (const x of this) if (keep(x, i++)) yield x;
  });
  for (const name of ['some', 'every', 'find', 'reduce', 'forEach'] as const)
    add(steps, name, function (this: Iterable<unknown>, ...args: unknown[]) {
      return (Array.prototype[name] as (...a: unknown[]) => unknown).apply([...this], args);
    });
  add(steps, 'toArray', function (this: Iterable<unknown>) {
    return [...this];
  });
  add(URL, 'parse', (url: string, from?: string) => {
    try {
      return new URL(url, from);
    } catch {
      return null;
    }
  });
  add(ArrayBuffer.prototype, 'transferToFixedLength', function (this: ArrayBuffer, size = this.byteLength) {
    const copy = new ArrayBuffer(size);
    new Uint8Array(copy).set(new Uint8Array(this, 0, Math.min(size, this.byteLength)));
    return copy;
  });
  add(Array.prototype, 'toSpliced', function (this: unknown[], ...args: [number, number, ...unknown[]]) {
    const copy = this.slice();
    copy.splice(...args);
    return copy;
  });
  add(AbortSignal, 'any', (signals: AbortSignal[]) => {
    const one = new AbortController();
    for (const s of signals) if (s.aborted) one.abort(s.reason);
      else s.addEventListener('abort', () => one.abort(s.reason), { once: true });
    return one.signal;
  });
}
