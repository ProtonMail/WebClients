import type { BookingTimeslot } from '../booking.store';
import { clearBookingPendingDraft, consumeBookingPendingDraft, saveBookingPendingDraft } from './bookingPendingDraft';

const slot: BookingTimeslot = {
    id: 'slot-1',
    tzDate: new Date('2025-01-01T10:00:00Z'),
    startTime: 1735725600,
    endTime: 1735729200,
    timezone: 'UTC',
    detachedSignature: 'signature',
};

const draft = { bookingUID: 'uid', slot, timezone: 'Europe/Zurich', name: 'Jane', email: 'jane@proton.me' };

describe('bookingPendingDraft', () => {
    afterEach(() => {
        clearBookingPendingDraft();
    });

    it('keeps everything but the booking UID out of the storage', async () => {
        await saveBookingPendingDraft(draft);

        const raw = sessionStorage.getItem('booking-pending-draft');
        expect(raw).not.toMatch(/Jane|jane@proton\.me|Europe\/Zurich|slot-1|signature|1735725600/);
        expect(raw).toContain('uid');
    });

    it('restores the draft once with the key, without the computed date', async () => {
        const key = await saveBookingPendingDraft(draft);

        const restored = await consumeBookingPendingDraft('uid', key);
        expect(restored).toMatchObject({ name: 'Jane', email: 'jane@proton.me', timezone: 'Europe/Zurich' });
        expect(restored?.slot).not.toHaveProperty('tzDate');
        expect(await consumeBookingPendingDraft('uid', key)).toBeUndefined();
    });

    it('loses the draft with a wrong or missing key', async () => {
        const otherKey = await saveBookingPendingDraft(draft);
        await saveBookingPendingDraft(draft);
        expect(await consumeBookingPendingDraft('uid', otherKey)).toBeUndefined();

        await saveBookingPendingDraft(draft);
        expect(await consumeBookingPendingDraft('uid', undefined)).toBeUndefined();
        expect(sessionStorage.getItem('booking-pending-draft')).toBeNull();
    });

    it('ignores a draft saved for another booking page', async () => {
        const key = await saveBookingPendingDraft(draft);
        expect(await consumeBookingPendingDraft('other', key)).toBeUndefined();
    });

    it('ignores data that is not a draft', async () => {
        sessionStorage.setItem('booking-pending-draft', 'not json');
        expect(await consumeBookingPendingDraft('uid', 'key')).toBeUndefined();
    });
});
