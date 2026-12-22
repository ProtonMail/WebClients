import { fireEvent, screen, within } from '@testing-library/react';

import { MAILBOX_LABEL_IDS, MIME_TYPES } from '@proton/shared/lib/constants';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import { MESSAGE_FLAGS } from '@proton/shared/lib/mail/constants';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { addApiKeys } from '../../../helpers/tests/crypto';
import { clearAll } from '../../../helpers/tests/helper';
import { messageID, setup } from '../tests/Message.test.helpers';

const senderEmail = 'sender@email.com';
const scamCheckItemTestID = 'scam-check:button';

const openMoreMenu = async ({
    isLumoSafetyCheckOn,
    Flags = MESSAGE_FLAGS.FLAG_RECEIVED,
    LabelIDs = [MAILBOX_LABEL_IDS.INBOX],
}: {
    isLumoSafetyCheckOn: boolean;
    Flags?: number;
    LabelIDs?: string[];
}) => {
    mockUseFlag().mockImplementation((flag) => {
        return flag === MailFeatureFlag.LumoSafetyCheck ? isLumoSafetyCheckOn : false;
    });
    addApiKeys(false, senderEmail, []);

    const message = {
        localID: messageID,
        data: {
            ID: messageID,
            Body: 'something',
            ConversationID: 'ConversationID',
            Flags,
            LabelIDs,
            MIMEType: MIME_TYPES.PLAINTEXT,
            Sender: { Name: '', Address: senderEmail },
        } as Message,
        messageDocument: { initialized: true, plainText: 'Body' },
    };

    const { open } = await setup(message, { message: message.data });
    await open();
    fireEvent.click(await screen.findByTestId('message-header-expanded:more-dropdown'));
    const reportPhishingItem = await screen.findByTestId('message-view-more-dropdown:report-phishing');
    return within(reportPhishingItem.closest('ul') as HTMLElement);
};

describe('HeaderMoreDropdown Lumo Safety Check item', () => {
    afterEach(() => {
        clearAll();
        vi.restoreAllMocks();
    });

    it('should list the item in the More menu when the LumoSafetyCheck flag is on', async () => {
        const moreMenu = await openMoreMenu({ isLumoSafetyCheckOn: true });

        expect(moreMenu.getByTestId(scamCheckItemTestID)).toBeInTheDocument();
    });

    it('should open the Lumo Safety Check modal when the item is clicked', async () => {
        const moreMenu = await openMoreMenu({ isLumoSafetyCheckOn: true });

        fireEvent.click(moreMenu.getByTestId(scamCheckItemTestID));

        expect(await screen.findByTestId('scam-check:start')).toBeInTheDocument();
    });

    it('should leave the item out of the More menu when the LumoSafetyCheck flag is off', async () => {
        const moreMenu = await openMoreMenu({ isLumoSafetyCheckOn: false });

        expect(moreMenu.queryByTestId(scamCheckItemTestID)).not.toBeInTheDocument();
    });

    it('should leave the item out of the More menu on sent mail', async () => {
        const moreMenu = await openMoreMenu({
            isLumoSafetyCheckOn: true,
            Flags: MESSAGE_FLAGS.FLAG_SENT,
            LabelIDs: [MAILBOX_LABEL_IDS.SENT],
        });

        expect(moreMenu.queryByTestId(scamCheckItemTestID)).not.toBeInTheDocument();
    });
});
