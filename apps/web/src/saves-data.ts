/** What a browser says about the device and its connection (Chrome on Android says all three; Safari says none). */
export interface DeviceHints {
  connection?: { saveData?: boolean; effectiveType?: string };
  /** Memory in GB, rounded down by the browser to 0.25, 0.5, 1, 2, 4 or 8. */
  deviceMemory?: number;
}

/**
 * Should a big download wait until it is needed? Yes when the person turned on data saving, the connection is 3G or
 * slower, or the device has 4 GB of memory or less. A browser that says nothing gets everything at once, as before.
 */
export function savesData(nav: DeviceHints): boolean {
  const c = nav.connection;
  return Boolean(c?.saveData) || /(^|-)[23]g$/.test(c?.effectiveType ?? '') || (nav.deviceMemory ?? 8) <= 4;
}
