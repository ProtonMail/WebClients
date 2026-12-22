import { screen } from '@testing-library/react';

import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact';

import { mailTestRender } from '../../../helpers/tests/render';
import ScamCheckModal from './ScamCheckModal';

const { contactEmailsState } = vi.hoisted(() => {
    return { contactEmailsState: { value: [undefined, true] as [ContactEmail[] | undefined, boolean] } };
});

vi.mock('@proton/account/contactEmails/hooks', () => {
    return {
        useContactEmails: () => {
            return contactEmailsState.value;
        },
    };
});

const message = {
    localID: 'MESSAGE_1',
    data: { ID: 'MESSAGE_1', Subject: 'Invoice 42', MIMEType: 'text/plain' },
    messageDocument: { initialized: true, plainText: 'Your invoice is attached.' },
} as unknown as MessageState;

const renderModal = async () => {
    await mailTestRender(<ScamCheckModal message={message} onReportPhishing={vi.fn()} open onClose={vi.fn()} />);
    return screen.findByTestId('scam-check:start');
};

describe('ScamCheckModal', () => {
    it('keeps "Check email" disabled while the contacts load, so the sender is not read as unknown', async () => {
        contactEmailsState.value = [undefined, true];

        expect(await renderModal()).toBeDisabled();
    });

    it('enables "Check email" once the contacts have loaded', async () => {
        contactEmailsState.value = [[], false];

        expect(await renderModal()).toBeEnabled();
    });
});
