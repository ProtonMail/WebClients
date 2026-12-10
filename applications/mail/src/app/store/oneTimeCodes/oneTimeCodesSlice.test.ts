import { OTP_MAX_AGE_MS } from '@proton/mail-message/helpers/message/otp/shouldRunOtpExtraction';
import type { Conversation } from '@proton/mail-message/models/conversation';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';

import { buildMailState } from '../tests/buildMailState';
import { selectSavedOneTimeCode } from './oneTimeCodesSelectors';
import type { OneTimeCodesState } from './oneTimeCodesSlice';
import { oneTimeCodesActions, oneTimeCodesReducer } from './oneTimeCodesSlice';

const NOW = 1_800_000_000_000;
const LABEL_ID = 'inbox';

const reducer = oneTimeCodesReducer.oneTimeCodes;

const reduce = (state: OneTimeCodesState, action: Parameters<typeof reducer>[1]) => {
    return reducer(state, action);
};

describe('oneTimeCodes slice', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('saves a code under its message ID', () => {
        const state = reduce(
            {},
            oneTimeCodesActions.save({ messageID: 'm1', code: '123456', timestampMs: NOW, conversationID: 'c1' })
        );

        expect(state).toEqual({ m1: { code: '123456', timestampMs: NOW, conversationID: 'c1' } });
    });

    it('overwrites the entry of the same message ID', () => {
        const state = reduce(
            { m1: { code: '111111', timestampMs: NOW - 1000, conversationID: 'c1' } },
            oneTimeCodesActions.save({ messageID: 'm1', code: '222222', timestampMs: NOW, conversationID: 'c1' })
        );

        expect(state).toEqual({ m1: { code: '222222', timestampMs: NOW, conversationID: 'c1' } });
    });

    it('moves a saved entry last, so the order of entries is the order of saves', () => {
        const state = reduce(
            {
                m1: { code: '111111', timestampMs: NOW, conversationID: 'c1' },
                m2: { code: '222222', timestampMs: NOW, conversationID: 'c1' },
            },
            oneTimeCodesActions.save({ messageID: 'm1', code: '333333', timestampMs: NOW, conversationID: 'c1' })
        );

        expect(Object.keys(state)).toEqual(['m2', 'm1']);
    });

    it('drops entries that reached the maximum age when saving', () => {
        const state = reduce(
            {
                old: { code: '111111', timestampMs: NOW - OTP_MAX_AGE_MS, conversationID: 'c0' },
                recent: { code: '222222', timestampMs: NOW - OTP_MAX_AGE_MS + 1, conversationID: 'c2' },
            },
            oneTimeCodesActions.save({ messageID: 'm1', code: '333333', timestampMs: NOW, conversationID: 'c1' })
        );

        expect(Object.keys(state).sort()).toEqual(['m1', 'recent']);
    });

    it('removes an entry by message ID and drops expired ones', () => {
        const state = reduce(
            {
                m1: { code: '111111', timestampMs: NOW, conversationID: 'c1' },
                m2: { code: '222222', timestampMs: NOW, conversationID: 'c2' },
                old: { code: '333333', timestampMs: NOW - OTP_MAX_AGE_MS, conversationID: 'c3' },
            },
            oneTimeCodesActions.remove(['m1'])
        );

        expect(Object.keys(state)).toEqual(['m2']);
    });

    it('removes every entry of a conversation by its ID', () => {
        const state = reduce(
            {
                m1: { code: '111111', timestampMs: NOW - 2000, conversationID: 'c1' },
                m2: { code: '222222', timestampMs: NOW, conversationID: 'c1' },
                m3: { code: '333333', timestampMs: NOW, conversationID: 'c2' },
            },
            oneTimeCodesActions.remove(['c1'])
        );

        expect(Object.keys(state)).toEqual(['m3']);
    });

    describe('selectSavedOneTimeCode', () => {
        const latestSeconds = NOW / 1000;
        const message = { ID: 'm1', ConversationID: 'c1', Time: latestSeconds } as Message;
        const conversation = {
            ID: 'c1',
            Labels: [{ ID: LABEL_ID, ContextTime: latestSeconds }],
        } as Conversation;
        const older = { code: '111111', timestampMs: NOW - 60_000, conversationID: 'c1' };
        const latest = { code: '222222', timestampMs: NOW, conversationID: 'c1' };

        it('finds a message by its ID', () => {
            const state = buildMailState({ oneTimeCodes: { m1: older } });

            expect(selectSavedOneTimeCode(state, { element: message, labelID: LABEL_ID })).toBe(older);
        });

        it('finds the conversation entry whose time is the latest time in the label', () => {
            const state = buildMailState({ oneTimeCodes: { m0: older, m1: latest } });

            expect(selectSavedOneTimeCode(state, { element: conversation, labelID: LABEL_ID })).toBe(latest);
        });

        it('finds the entry saved last when two messages of a conversation share its latest time', () => {
            const sameSecond = { ...latest, code: '333333' };
            const state = buildMailState({ oneTimeCodes: { m1: latest, m2: sameSecond } });

            expect(selectSavedOneTimeCode(state, { element: conversation, labelID: LABEL_ID })).toBe(sameSecond);
        });

        it('finds nothing for a conversation when only another conversation has an entry at its latest time', () => {
            const state = buildMailState({ oneTimeCodes: { m9: { ...latest, conversationID: 'c9' } } });

            expect(selectSavedOneTimeCode(state, { element: conversation, labelID: LABEL_ID })).toBeUndefined();
        });

        it('finds nothing for a conversation when no entry has its latest time', () => {
            const state = buildMailState({ oneTimeCodes: { m0: older } });

            expect(selectSavedOneTimeCode(state, { element: conversation, labelID: LABEL_ID })).toBeUndefined();
        });
    });
});
