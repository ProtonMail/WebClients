import { useCallback } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { useSilentApi } from '@proton/app-context/useSilentApi';
import { useModalTwo } from '@proton/components/components/modalTwo/useModalTwo';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import type { Download } from '@proton/mail-message/helpers/attachment/attachmentDownloader';
import {
    formatDownload,
    formatDownloadAll,
    generateDownload,
    generateDownloadAll,
} from '@proton/mail-message/helpers/attachment/attachmentDownloader';
import { getAttachmentCounts } from '@proton/mail-message/helpers/message/messages';
import { useGetAttachment } from '@proton/mail-message/hooks/attachments/useAttachment';
import { useGetMessage } from '@proton/mail-message/hooks/message/useGetMessage';
import { updateAttachment } from '@proton/mail-message/store/attachments/attachmentsActions';
import type { DecryptedAttachment } from '@proton/mail-message/store/attachments/attachmentsTypes';
import type { MessageKeys, MessageStateWithData, OutsideKey } from '@proton/mail-message/store/messages/messagesTypes';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import { MAIL_VERIFICATION_STATUS } from '@proton/shared/lib/mail/constants';
import { getAttachments } from '@proton/shared/lib/mail/messages';

import ConfirmDownloadAttachments from '../../components/message/extrasFooter/attachment/ConfirmDownloadAttachments';
import { getDriveFileFromDownload } from '../../helpers/attachment/prepareForDrive';
import { useMailDispatch } from '../../store/hooks';
import { useGetMessageKeys } from '../message/useGetMessageKeys';

/**
 * Returns the keys from the sender of the message version in cache
 * Extra security here because when used in the composer context,
 * sender address can be desynchronized from the attachment key packets
 */
const useSyncedMessageKeys = () => {
    const getMessage = useGetMessage();
    const getMessageKeys = useGetMessageKeys();

    return (localID: string) => {
        const messageFromCache = getMessage(localID) as MessageStateWithData;
        return getMessageKeys(messageFromCache.data);
    };
};

export const useDownload = () => {
    const api = useApi();
    const silentApi = useSilentApi();
    const getAttachment = useGetAttachment();
    const dispatch = useMailDispatch();
    const getMessageKeys = useSyncedMessageKeys();
    const [confirmDownloadModal, handleShowModal] = useModalTwo(ConfirmDownloadAttachments);

    const onUpdateAttachment = (ID: string, attachment: DecryptedAttachment) => {
        dispatch(updateAttachment({ ID, attachment }));
    };

    const getDownload = useCallback(
        async (
            message: MessageStateWithData,
            attachment: Attachment,
            outsideKey?: MessageKeys,
            downloadApi: Api = api
        ) => {
            if (!outsideKey) {
                const messageKeys = await getMessageKeys(message.localID);
                return formatDownload(
                    attachment,
                    message.verification,
                    messageKeys,
                    onUpdateAttachment,
                    downloadApi,
                    getAttachment,
                    message.data.Flags
                );
            } else {
                return formatDownload(
                    attachment,
                    message.verification,
                    outsideKey,
                    onUpdateAttachment,
                    downloadApi,
                    getAttachment,
                    message.data.Flags
                );
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-8645E0
        [api]
    );

    const handleDownload = useCallback(
        async (message: MessageStateWithData, attachment: Attachment, outsideKey?: MessageKeys) => {
            const download = await getDownload(message, attachment, outsideKey);

            if (download.isError || download.verificationStatus === MAIL_VERIFICATION_STATUS.SIGNED_AND_INVALID) {
                await handleShowModal({ downloads: [download] });
            }

            await generateDownload(download);
            return download.verificationStatus;
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-636072
        [api]
    );

    /**
     * Gets an attachment's decrypted contents for saving to Drive, with download's checks but no browser download.
     */
    const prepareForDrive = useCallback(
        async (message: MessageStateWithData, attachment: Attachment, outsideKey?: MessageKeys) => {
            let mailRequestError: unknown;
            // Silent, as the save shows its own error message when Mail's request fails
            const downloadApi: Api = async (config) => {
                try {
                    return await silentApi(config);
                } catch (error) {
                    mailRequestError = error;
                    throw error;
                }
            };
            const download = await getDownload(message, attachment, outsideKey, downloadApi);
            // formatDownload takes a request error with a body for a decryption failure
            if (mailRequestError) {
                throw mailRequestError;
            }
            return getDriveFileFromDownload(download);
        },
        [getDownload, silentApi]
    );

    return { handleDownload, confirmDownloadModal, prepareForDrive };
};

export const useDownloadAll = () => {
    const api = useApi();
    const getAttachment = useGetAttachment();
    const dispatch = useMailDispatch();
    const getMessageKeys = useSyncedMessageKeys();
    const isNumAttachmentsWithoutEmbedded = useFeature(FeatureCode.NumAttachmentsWithoutEmbedded).feature?.Value;
    const [confirmDownloadModal, handleShowModal] = useModalTwo(ConfirmDownloadAttachments);

    const onUpdateAttachment = (ID: string, attachment: DecryptedAttachment) => {
        dispatch(updateAttachment({ ID, attachment }));
    };

    const handleDownloadAll = useCallback(
        async (message: MessageStateWithData, outsideKey?: MessageKeys) => {
            const attachments = getAttachments(message.data);
            const { pureAttachments } = getAttachmentCounts(attachments, message.messageImages);

            let list;
            if (!outsideKey) {
                const messageKeys = await getMessageKeys(message.localID);
                list = await formatDownloadAll(
                    isNumAttachmentsWithoutEmbedded ? pureAttachments : attachments,
                    message.verification,
                    messageKeys,
                    onUpdateAttachment,
                    api,
                    getAttachment,
                    message.data.Flags
                );
            } else {
                list = await formatDownloadAll(
                    isNumAttachmentsWithoutEmbedded ? pureAttachments : attachments,
                    message.verification,
                    outsideKey,
                    onUpdateAttachment,
                    api,
                    undefined,
                    message.data.Flags
                );
            }

            const isError = list.some(({ isError }) => isError);
            const senderVerificationFailed = list.some(
                ({ verificationStatus }) => verificationStatus === MAIL_VERIFICATION_STATUS.SIGNED_AND_INVALID
            );

            if (isError || senderVerificationFailed) {
                await handleShowModal({ downloads: list });
            }

            await generateDownloadAll(message.data, list);
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-691CF2
        [api]
    );

    return { handleDownloadAll, confirmDownloadModal };
};

export const usePreview = () => {
    const api = useApi();
    const getAttachment = useGetAttachment();
    const dispatch = useMailDispatch();
    const getMessageKeys = useSyncedMessageKeys();
    const [confirmDownloadModal, handleShowModal] = useModalTwo(ConfirmDownloadAttachments);

    const onUpdateAttachment = (ID: string, attachment: DecryptedAttachment) => {
        dispatch(updateAttachment({ ID, attachment }));
    };

    const handlePreview = useCallback(
        async (message: MessageStateWithData, attachment: Attachment, outsideKey?: OutsideKey) => {
            let download: Download;

            if (!outsideKey) {
                const messageKeys = await getMessageKeys(message.localID);
                download = await formatDownload(
                    attachment,
                    message.verification,
                    messageKeys,
                    onUpdateAttachment,
                    api,
                    getAttachment,
                    message.data.Flags
                );
            } else {
                download = await formatDownload(
                    attachment,
                    message.verification,
                    outsideKey,
                    onUpdateAttachment,
                    api,
                    undefined,
                    message.data.Flags
                );
            }

            if (download.isError || download.verificationStatus === MAIL_VERIFICATION_STATUS.SIGNED_AND_INVALID) {
                const handleError = async () => {
                    await handleShowModal({ downloads: [download] });
                    await generateDownload(download);
                };

                void handleError();
            }

            return download;
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-4791B4
        [api]
    );

    return { handlePreview, confirmDownloadModal };
};
