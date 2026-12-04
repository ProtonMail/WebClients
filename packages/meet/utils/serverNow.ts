import { serverTimeWithUpdateTimestamp } from '@protontech/crypto';

/**
 * Current time on the server clock, in milliseconds.
 *
 * `serverTime()` only returns the last server time received and does not move forward, so the offset
 * between it and the local time it was received is applied to the local clock instead.
 * Falls back to the local clock until an API response has been received.
 */
export const getServerNow = () => {
    const { serverTime, serverTimeUpdatedAt } = serverTimeWithUpdateTimestamp();
    return Date.now() + (serverTime.getTime() - serverTimeUpdatedAt.getTime());
};
