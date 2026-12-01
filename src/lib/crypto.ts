export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashEmailForEdition(year: string, email: string): Promise<string> {
  return sha256Hex(`mca-verset-${year}:${normalizeEmail(email)}`);
}

export async function hashEmailGlobal(email: string): Promise<string> {
  return sha256Hex(`mca-admin:${normalizeEmail(email)}`);
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function isValidRecoveryCode(code: string): boolean {
  const normalized = normalizeRecoveryCode(code);
  return normalized.length >= 4 && normalized.length <= 24;
}

export async function hashRecoveryCredentials(
  year: string,
  email: string,
  recoveryCode: string
): Promise<string> {
  return sha256Hex(
    `mca-recovery-${year.trim()}:${normalizeEmail(email)}:${normalizeRecoveryCode(recoveryCode)}`
  );
}

export function generateSecureToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateDocId(prefix: string): string {
  const randomPart = generateSecureToken(8);
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return `${cleanPrefix}_${Date.now().toString(36)}_${randomPart}`;
}

export function pickRandomSecure<T>(items: T[]): T {
  if (items.length === 0) {
    throw new Error('Impossible de sélectionner un élément dans une liste vide.');
  }
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return items[arr[0] % items.length];
}
