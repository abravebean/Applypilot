/**
 * A device used by touch alone: a phone or tablet. Safari says nothing about memory or the connection, and an iPhone
 * is where 9 MB of older jobs for a page nobody has searched yet hurts most, so these always wait.
 */
export const TOUCH_ONLY = '(hover: none) and (pointer: coarse)';

/** What a browser says about the device and its connection (Chrome on Android says all three; Safari says none). */
export interface DeviceHints {
  connection?: { saveData?: boolean; effectiveType?: string };
  /** Memory in GB, rounded down by the browser to 0.25, 0.5, 1, 2, 4 or 8. */
  deviceMemory?: number;
}

/**
 * Should a big download wait until it is needed? Yes when the person turned on data saving, the connection is 3G or
 * slower, the device has 4 GB of memory or less, or it is a phone or tablet. Any other browser gets everything at once.
 */
export function savesData(nav: DeviceHints, touchOnly = false): boolean {
  const c = nav.connection;
  return touchOnly || Boolean(c?.saveData) || /(^|-)[23]g$/.test(c?.effectiveType ?? '') || (nav.deviceMemory ?? 8) <= 4;
}
