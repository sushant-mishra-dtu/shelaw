interface Connection {
  effectiveType?: string;
  saveData?: boolean;
}
export interface Quality {
  lowData: boolean;
  /** Bits per second for the recording. Speech stays clear at both. */
  bitrate: number;
}

export function quality(forceLow = false): Quality {
  const c = (navigator as Navigator & { connection?: Connection }).connection;
  const lowData = forceLow || Boolean(c?.saveData) || /^(slow-)?2g$/.test(c?.effectiveType ?? "");
  return { lowData, bitrate: lowData ? 12_000 : 16_000 };
}
