import { decryptData, encryptData, generateKey, importKey } from '@protontech/crypto/subtle/aesGcm.ts';

import { getItem, removeItem, setItem } from '@proton/shared/lib/helpers/sessionStorage';

import type { BookingTimeslot } from '../booking.store';

const STORAGE_KEY = 'booking-pending-draft';

export interface BookingPendingDraft {
    bookingUID: string;
    slot: Omit<BookingTimeslot, 'tzDate'>;
    timezone: string;
    name: string;
    email: string;
}

type EncryptedDraftFields = Omit<BookingPendingDraft, 'bookingUID'>;

interface StoredDraft {
    bookingUID: string;
    /** The slot, timezone, name and email, encrypted: the AES-GCM IV followed by the ciphertext, in base64url */
    encryptedDraft: string;
}

const toBase64Url = (bytes: Uint8Array<ArrayBuffer>) => bytes.toBase64({ alphabet: 'base64url', omitPadding: true });
const fromBase64Url = (value: string) => Uint8Array.fromBase64(value, { alphabet: 'base64url' });

/**
 * Keeps what the booker entered while they log in, so the booking modal can be reopened afterwards.
 *
 * Everything but the booking UID (slot, timezone, name and email) is encrypted with a random key that is not
 * stored: it is returned, and has to travel through the login with the redirect (see `roundTripSecret` of
 * `requestFork`). Only the encrypted draft is kept in session storage, so reading the storage is not enough to
 * get any of it. The booking UID stays readable to match the draft with its booking page. The booking secret is
 * not part of it.
 */
export const saveBookingPendingDraft = async ({
    bookingUID,
    slot: { tzDate, ...slot },
    ...rest
}: Omit<BookingPendingDraft, 'slot'> & { slot: BookingTimeslot }): Promise<string> => {
    const rawKey = generateKey();
    const fields: EncryptedDraftFields = { ...rest, slot };
    const plaintext = new TextEncoder().encode(JSON.stringify(fields));
    const encryptedDraft = toBase64Url(await encryptData(await importKey(rawKey), plaintext));
    const stored: StoredDraft = { bookingUID, encryptedDraft };
    setItem(STORAGE_KEY, JSON.stringify(stored));
    return toBase64Url(rawKey);
};

export const clearBookingPendingDraft = () => removeItem(STORAGE_KEY);

/**
 * Returns the draft saved for this booking page and removes it, so the modal is reopened only once
 * and not again on each reload or later visit. Without the right key the draft is lost.
 */
export const consumeBookingPendingDraft = async (
    bookingUID: string,
    key: string | undefined
): Promise<BookingPendingDraft | undefined> => {
    try {
        const stored: StoredDraft | null = JSON.parse(getItem(STORAGE_KEY) ?? 'null');
        if (stored?.bookingUID !== bookingUID || !stored.encryptedDraft) {
            return undefined;
        }
        clearBookingPendingDraft();
        if (!key) {
            return undefined;
        }

        const plaintext = await decryptData(await importKey(fromBase64Url(key)), fromBase64Url(stored.encryptedDraft));
        const fields: EncryptedDraftFields = JSON.parse(new TextDecoder().decode(plaintext));
        if (!fields.slot) {
            return undefined;
        }
        return { bookingUID, ...fields };
    } catch {
        // Not something we saved, or not the key it was saved with
        clearBookingPendingDraft();
        return undefined;
    }
};
