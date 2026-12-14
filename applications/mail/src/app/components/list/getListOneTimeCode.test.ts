import { OneTimeCodeSource } from '@proton/mail-message/helpers/message/otp/OneTimeCodeDetector';
import { OTP_MAX_AGE_MS, OtpGateSource } from '@proton/mail-message/helpers/message/otp/shouldRunOtpExtraction';
import type { Conversation } from '@proton/mail-message/models/conversation';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import { MESSAGE_FLAGS } from '@proton/shared/lib/mail/constants';

import type { SavedOneTimeCode } from '../../store/oneTimeCodes/oneTimeCodesSlice';
import { getListOneTimeCode } from './getListOneTimeCode';

const NOW = 1_800_000_000_000;
const LABEL_ID = 'inbox';
const RECENT_MS = NOW - 60_000;
const STALE_MS = NOW - OTP_MAX_AGE_MS;
const SENDER = 'no-reply@example.com';

const buildMessage = ({
    subject,
    timeMs = RECENT_MS,
    flags = 0,
}: {
    subject: string;
    timeMs?: number;
    flags?: number;
}): Message => {
    return { ID: 'm1', ConversationID: 'c1', Subject: subject, Time: timeMs / 1000, Flags: flags } as Message;
};

const buildConversation = ({
    subject,
    timeMs = RECENT_MS,
    numMessages = 1,
}: {
    subject: string;
    timeMs?: number;
    numMessages?: number;
}): Conversation => {
    return {
        ID: 'c1',
        Subject: subject,
        Labels: [{ ID: LABEL_ID, ContextTime: timeMs / 1000, ContextNumMessages: numMessages }],
    } as Conversation;
};

const saved = (code: string, timestampMs = RECENT_MS): SavedOneTimeCode => {
    return { code, timestampMs, conversationID: 'c1' };
};

const resolve = ({
    element,
    savedCode,
    isDetectionEnabled = true,
}: {
    element: Message | Conversation;
    savedCode?: SavedOneTimeCode;
    isDetectionEnabled?: boolean;
}) => {
    return getListOneTimeCode({
        element,
        labelID: LABEL_ID,
        senderAddress: SENDER,
        isDetectionEnabled,
        savedCode,
        now: NOW,
    });
};

const THIRD_PARTY_REGISTRATION = Number(MESSAGE_FLAGS.FLAG_THIRD_PARTY_REGISTRATION);

describe('getListOneTimeCode', () => {
    it('returns null when detection is off, even with a saved code', () => {
        const element = buildMessage({ subject: 'Your code is 123456' });

        expect(resolve({ element, savedCode: saved('654321'), isDetectionEnabled: false })).toBeNull();
    });

    it('returns null for a stale email, even with a saved code', () => {
        const element = buildMessage({ subject: 'Your code is 123456', timeMs: STALE_MS });

        expect(resolve({ element, savedCode: saved('654321', STALE_MS) })).toBeNull();
    });

    it('returns null when neither the subject nor the third-party registration flag passes the gate', () => {
        const element = buildMessage({ subject: 'Weekly newsletter' });

        expect(resolve({ element, savedCode: saved('654321') })).toBeNull();
    });

    it('shows the title code of a message and offers it for saving', () => {
        const element = buildMessage({ subject: 'Your code is 123456' });

        expect(resolve({ element })).toEqual({
            code: '123456',
            titleCodeSource: OneTimeCodeSource.TITLE,
            gateSource: OtpGateSource.SUBJECT,
            codeToSave: '123456',
        });
    });

    it('prefers the title code over a saved code from the body', () => {
        const element = buildMessage({ subject: 'Your code is 123456' });

        expect(resolve({ element, savedCode: saved('654321') })).toEqual({
            code: '123456',
            titleCodeSource: OneTimeCodeSource.TITLE,
            gateSource: OtpGateSource.SUBJECT,
            codeToSave: '123456',
        });
    });

    it('shows a saved code when the subject holds none, with no title source', () => {
        const element = buildMessage({ subject: 'Your verification code' });

        expect(resolve({ element, savedCode: saved('654321') })).toEqual({
            code: '654321',
            titleCodeSource: null,
            gateSource: OtpGateSource.SUBJECT,
            codeToSave: null,
        });
    });

    it('ignores an expired saved code', () => {
        const element = buildMessage({ subject: 'Your verification code' });

        expect(resolve({ element, savedCode: saved('654321', STALE_MS) })?.code).toBeNull();
    });

    it('shows the saved code of a third-party registration message whose subject has only a loose code keyword', () => {
        const element = buildMessage({ subject: 'Verify your email', flags: THIRD_PARTY_REGISTRATION });

        expect(resolve({ element, savedCode: saved('654321') })).toEqual({
            code: '654321',
            titleCodeSource: null,
            gateSource: OtpGateSource.THIRD_PARTY_REGISTRATION,
            codeToSave: null,
        });
    });

    it('prefers the title code of a one-message conversation over its saved code and never offers it for saving', () => {
        const element = buildConversation({ subject: 'Your code is 123456' });

        expect(resolve({ element, savedCode: saved('654321') })).toEqual({
            code: '123456',
            titleCodeSource: OneTimeCodeSource.TITLE,
            gateSource: OtpGateSource.SUBJECT,
            codeToSave: null,
        });
    });

    it('shows the saved code of a third-party registration conversation whose subject has only a loose code keyword', () => {
        const element = { ...buildConversation({ subject: 'Verify your email' }), IsThirdPartyRegistration: true };

        expect(resolve({ element, savedCode: saved('654321') })).toEqual({
            code: '654321',
            titleCodeSource: null,
            gateSource: OtpGateSource.THIRD_PARTY_REGISTRATION,
            codeToSave: null,
        });
    });

    it('shows no title code for a conversation with more than one message in the label, as its subject can be an older message', () => {
        const element = buildConversation({ subject: 'Your code is 123456', numMessages: 2 });

        expect(resolve({ element })).toEqual({
            code: null,
            titleCodeSource: OneTimeCodeSource.TITLE,
            gateSource: OtpGateSource.SUBJECT,
            codeToSave: null,
        });
    });

    it('shows the saved code of the latest message for a conversation with more than one message in the label', () => {
        const element = buildConversation({ subject: 'Your code is 123456', numMessages: 2 });

        expect(resolve({ element, savedCode: saved('654321') })?.code).toBe('654321');
    });
});
