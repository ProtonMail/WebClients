import type { SelectedItem } from '../data/items';

export type OtpCode = { token: string; period: number; expiry: number };
export type OtpRequest = { type: 'item'; item: SelectedItem } | { type: 'uri'; totpUri?: string };

/** Outcome of scanning the page for a 2FA QR code. `not-totp` is a QR code
 * that decoded fine but is not a usable TOTP setup code (a web link, hotp,
 * no secret), so the user can be told that rather than "nothing found". */
export type TotpCaptureResult = { type: 'totp'; totpUri: string } | { type: 'no-qr' } | { type: 'not-totp' };
