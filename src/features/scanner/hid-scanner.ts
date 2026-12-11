export interface HidScanEvent {
  barcode: string;
  scannedAt: number;
}

/**
 * Handles rapid keystroke input from external Bluetooth HID keyboard-wedge barcode scanners.
 * Debounces accidental hardware double-triggers within `debounceMs` while permitting
 * intentional repeated scans after the debounce window to increment cart quantity.
 */
export class HidBarcodeScannerBuffer {
  private buffer = '';
  private lastKeyAt = 0;
  private lastBarcode = '';
  private lastEmittedAt = 0;

  constructor(
    private readonly options: {
      debounceMs?: number;
      minLength?: number;
      maxInterKeyMs?: number;
    } = {},
  ) {}

  handleInputText(text: string, nowMs: number = Date.now()): HidScanEvent | null {
    const maxInterKeyMs = this.options.maxInterKeyMs ?? 250;
    const minLength = this.options.minLength ?? 4;
    const debounceMs = this.options.debounceMs ?? 600;

    if (nowMs - this.lastKeyAt > maxInterKeyMs && this.buffer.length > 0 && !text.includes('\n')) {
      this.buffer = '';
    }
    this.lastKeyAt = nowMs;

    if (text.endsWith('\n') || text.endsWith('\r') || text.endsWith('\t')) {
      const stripped = text.replace(/[\r\n\t]+/g, '').trim();
      const candidate =
        stripped.length >= minLength && stripped.startsWith(this.buffer)
          ? stripped
          : (this.buffer + stripped).trim();
      this.buffer = '';
      if (candidate.length < minLength) {
        return null;
      }
      if (candidate === this.lastBarcode && nowMs - this.lastEmittedAt < debounceMs) {
        return null;
      }
      this.lastBarcode = candidate;
      this.lastEmittedAt = nowMs;
      return { barcode: candidate, scannedAt: nowMs };
    }

    this.buffer = text.trim();
    return null;
  }

  submitManual(barcode: string, nowMs: number = Date.now()): HidScanEvent | null {
    const clean = barcode.trim();
    const minLength = this.options.minLength ?? 3;
    const debounceMs = this.options.debounceMs ?? 600;
    this.buffer = '';

    if (clean.length < minLength) return null;
    if (clean === this.lastBarcode && nowMs - this.lastEmittedAt < debounceMs) {
      return null;
    }
    this.lastBarcode = clean;
    this.lastEmittedAt = nowMs;
    return { barcode: clean, scannedAt: nowMs };
  }

  reset(): void {
    this.buffer = '';
    this.lastBarcode = '';
    this.lastEmittedAt = 0;
  }
}
