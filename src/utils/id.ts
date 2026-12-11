export function generateUuid(): string {
  // RFC 4122 v4 UUID fallback that works across Node/Jest and React Native
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateOfflineInvoiceNumber(deviceId: string): string {
  const shortDev = deviceId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'MOBL';
  const now = new Date();
  const stamp = [
    now.getFullYear().toString().slice(-2),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const rand = Math.floor(100 + Math.random() * 900);
  return `MOB-${shortDev}-${stamp}-${rand}`;
}
