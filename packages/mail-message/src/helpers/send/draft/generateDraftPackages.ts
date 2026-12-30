import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';

import type { DecryptedAttachment } from '../../../store/attachments/attachmentsTypes';
import type { MessageStateWithDataFull, PublicPrivateKey } from '../../../store/messages/messagesTypes';
import type { SendPreferences } from '../interface';
import { encryptPackages } from './sendEncrypt';
import { attachSubPackages } from './sendSubPackages';
import { generateTopPackages } from './sendTopPackages';

interface GenerateDraftPackagesOptions {
    message: MessageStateWithDataFull;
    messageKeys: PublicPrivateKey;
    emails: string[];
    mapSendPrefs: SimpleMap<SendPreferences>;
    getAttachment: (ID: string) => DecryptedAttachment | undefined;
    onUpdateAttachment: (ID: string, attachment: DecryptedAttachment) => void;
    api: Api;
}

export const generateDraftPackages = async ({
    message,
    messageKeys,
    emails,
    mapSendPrefs,
    getAttachment,
    onUpdateAttachment,
    api,
}: GenerateDraftPackagesOptions) => {
    const packages = await generateTopPackages(
        message,
        messageKeys,
        mapSendPrefs,
        getAttachment,
        onUpdateAttachment,
        api
    );
    const recipientPackages = await attachSubPackages(packages, message.data, emails, mapSendPrefs, api);
    return encryptPackages(message, messageKeys, recipientPackages);
};
