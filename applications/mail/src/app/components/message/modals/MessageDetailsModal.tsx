import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Href } from '@proton/atoms/Href/Href';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ContactEditProps } from '@proton/contacts/edit/ContactEditModal';
import { FeatureCode } from '@proton/features/interface';
import useFeatures from '@proton/features/useFeatures';
import { IcCalendarGrid } from '@proton/icons/icons/IcCalendarGrid';
import { IcFilingCabinet } from '@proton/icons/icons/IcFilingCabinet';
import type { MessageViewIcons } from '@proton/mail-message/helpers/message/icon';
import { getAttachmentCounts } from '@proton/mail-message/helpers/message/messages';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { CategoryIcon } from '@proton/mail/features/categoriesView/CategoryIcon';
import { getCategoryData } from '@proton/mail/features/categoriesView/categoriesHelpers';
import { getLabelFromCategoryId } from '@proton/mail/features/categoriesView/categoriesStringHelpers';
import { useCategoriesData } from '@proton/mail/features/categoriesView/useCategoriesData';
import { LEGACY_FORUM_CATEGORY_ID, isCategoryLabel } from '@proton/mail/helpers/location';
import { useFolders } from '@proton/mail/store/labels/hooks';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';
import { getAttachments } from '@proton/shared/lib/mail/messages';

import { getSize } from '../../../helpers/elements';
import { getCurrentFolders } from '../../../helpers/labels';
import { useMessageTrackers } from '../../../hooks/message/useMessageTrackers';
import type { Element } from '../../../models/element';
import ItemAttachmentIcon from '../../list/ItemAttachmentIcon';
import ItemDate from '../../list/ItemDate';
import ItemLocation from '../../list/ItemLocation';
import SpyTrackerIcon from '../../list/spy-tracker/SpyTrackerIcon';
import EncryptionStatusIcon from '../EncryptionStatusIcon';
import RecipientItem from '../recipients/RecipientItem';
import RecipientsDetails from '../recipients/RecipientsDetails';

import '../../categoryView/categoriesTabs/CategoriesTabs.scss';

interface Props extends ModalProps {
    labelID: string;
    message: MessageState;
    messageViewIcons: MessageViewIcons;
    mailSettings: MailSettings;
    messageLoaded: boolean;
    onContactDetails: (contactID: string) => void;
    onContactEdit: (props: ContactEditProps) => void;
}

const MessageDetailsModal = ({
    labelID,
    message,
    messageViewIcons,
    mailSettings,
    messageLoaded,
    onContactDetails,
    onContactEdit,
    ...rest
}: Props) => {
    const { getFeature } = useFeatures([FeatureCode.NumAttachmentsWithoutEmbedded]);
    const { feature: numAttachmentsWithoutEmbeddedFeature } = getFeature(FeatureCode.NumAttachmentsWithoutEmbedded);

    const { isCategoryViewEnabled } = useCategoriesData();

    const { onClose } = rest;

    const icon = messageViewIcons.globalIcon;

    const [customFolders = []] = useFolders();
    const folders = getCurrentFolders(message.data, labelID, customFolders, mailSettings);
    const locationText = folders.map((folder) => folder.name).join(', ');

    const sizeText = humanSize({ bytes: getSize(message.data || ({} as Element)) });

    const {
        numberOfImageTrackers,
        numberOfUTMTrackers,
        needsMoreProtection,
        imageTrackerText,
        utmTrackerText,
        hasTrackers,
    } = useMessageTrackers(message);
    const displayTrackerIcon = hasTrackers && !needsMoreProtection;

    const { pureAttachmentsCount, embeddedAttachmentsCount } = getAttachmentCounts(
        getAttachments(message.data),
        message.messageImages
    );
    const attachmentsTexts = [];
    if (pureAttachmentsCount) {
        attachmentsTexts.push(
            c('Info').ngettext(
                msgid`${pureAttachmentsCount} file attached`,
                `${pureAttachmentsCount} files attached`,
                pureAttachmentsCount
            )
        );
    }
    if (embeddedAttachmentsCount && !numAttachmentsWithoutEmbeddedFeature?.Value) {
        attachmentsTexts.push(
            c('Info').ngettext(
                msgid`${embeddedAttachmentsCount} embedded image`,
                `${embeddedAttachmentsCount} embedded images`,
                embeddedAttachmentsCount
            )
        );
    }
    const attachmentsText = attachmentsTexts.join(', ');

    const showAttachmentsDetails = numAttachmentsWithoutEmbeddedFeature?.Value
        ? pureAttachmentsCount > 0
        : attachmentsText;

    const sender = message.data?.Sender;

    const categoryLabels = message.data?.LabelIDs.filter((label) => isCategoryLabel(label)) || [];
    const categoryID = categoryLabels.length > 1 ? MAILBOX_LABEL_IDS.CATEGORY_DEFAULT : categoryLabels[0];

    // `23` refers to the forum category ID that we decided to remove
    // This line needs to be removed once the API team has run the migration
    // to erase the forum category from already categorised messages and conversations
    const safeCategoryID =
        (categoryID as string) === LEGACY_FORUM_CATEGORY_ID ? MAILBOX_LABEL_IDS.CATEGORY_DEFAULT : categoryID;

    const categoryLabel = getLabelFromCategoryId(safeCategoryID);
    const category = getCategoryData(safeCategoryID);

    return (
        <ModalTwo data-testid="message-details:modal" {...rest}>
            <ModalTwoHeader title={c('Title').t`Message details`} />
            <ModalTwoContent>
                <div
                    className="message-detailed-header-extra pt-2 mb-8"
                    data-testid="message:message-expanded-header-extra"
                >
                    {icon && (
                        <div className="mb-2 flex flex-nowrap items-center">
                            <span className="mr-2 flex">
                                <EncryptionStatusIcon useTooltip {...icon} />
                            </span>
                            <div className="pl-1 flex-1">
                                <div className="flex flex-column">
                                    <span className="text-ellipsis w-full" title={icon.text}>
                                        {icon.messageEncryptionDetails ?? icon.text}
                                    </span>
                                    {icon.senderVerificationDetails && (
                                        <div>
                                            <span
                                                className="w-full"
                                                title={c('Sender verification details').t`Sender verification`}
                                            >
                                                {icon.senderVerificationDetails.description}
                                            </span>
                                            {icon.senderVerificationDetails?.showKeyTransparencyLearnMore && (
                                                <Href
                                                    className="ml-1"
                                                    href={getKnowledgeBaseUrl('/key-transparency')}
                                                >{c('Link').t`Learn more`}</Href>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                    {displayTrackerIcon && (
                        <div className="mb-2 flex flex-nowrap items-center">
                            <span className="mr-2 relative inline-flex item-spy-tracker-link items-center">
                                <SpyTrackerIcon
                                    numberOfTrackers={numberOfImageTrackers + numberOfUTMTrackers}
                                    needsMoreProtection={needsMoreProtection}
                                    title={imageTrackerText}
                                    isStandaloneIcon
                                    className="m-auto"
                                />
                            </span>
                            <span className="pl-0.5 flex-1 text-ellipsis" title={imageTrackerText}>
                                {imageTrackerText}, {utmTrackerText}
                            </span>
                        </div>
                    )}
                    <div className="mb-2 flex flex-nowrap" data-testid="message-details:date">
                        <span className="mr-2 flex">
                            <IcCalendarGrid className="m-auto" alt={c('Label').t`Date:`} />
                        </span>
                        <span className="pl-1 flex-1 text-ellipsis">
                            <ItemDate element={message.data} labelID={labelID} mode="full" />
                        </span>
                    </div>
                    <div className="mb-2 flex flex-nowrap">
                        <span className="mr-2 flex">
                            <span className="m-auto flex">
                                <ItemLocation
                                    element={message.data}
                                    labelID={labelID}
                                    shouldStack
                                    showTooltip={false}
                                    withDefaultMargin={false}
                                    ignoreIconFilter
                                />
                            </span>
                        </span>
                        <span className="pl-1 flex-1 text-ellipsis" title={locationText}>
                            {locationText}
                        </span>
                    </div>
                    {/* Only show category when the user is viewing a message in the inbox */}
                    {isCategoryViewEnabled && labelID === MAILBOX_LABEL_IDS.INBOX && (
                        <div className="mb-2 flex flex-nowrap">
                            <span className="mr-2 flex">
                                <span className="m-auto flex">
                                    <CategoryIcon
                                        categoryId={category.id}
                                        variant="outlined"
                                        colorShade={category.colorShade}
                                        className="mail-category-color"
                                    />
                                </span>
                            </span>
                            <span className="pl-1 flex-1 text-ellipsis" title={categoryLabel}>
                                {categoryLabel}
                            </span>
                        </div>
                    )}
                    <div className="mb-2 flex flex-nowrap" data-testid="message-details:size">
                        <span className="mr-2 flex">
                            <IcFilingCabinet className="m-auto" alt={c('Label').t`Size:`} />
                        </span>
                        <span className="pl-1 flex-1 text-ellipsis" title={sizeText}>
                            {sizeText}
                        </span>
                    </div>
                    {showAttachmentsDetails && (
                        <div className="mb-2 flex flex-nowrap">
                            <span className="mr-2 flex">
                                <span className="m-auto flex">
                                    <ItemAttachmentIcon element={message.data} />
                                </span>
                            </span>
                            <span className="pl-1 flex-1 text-ellipsis" title={attachmentsText}>
                                {attachmentsText}
                            </span>
                        </div>
                    )}
                </div>
                {sender && (
                    <div className="mb-4">
                        <div className="mb-2">
                            <strong>{c('Title').t`Sender`}</strong>
                        </div>
                        <RecipientItem
                            recipientOrGroup={{ recipient: sender }}
                            isLoading={!messageLoaded}
                            messageID={message.data?.ID}
                            onContactDetails={onContactDetails}
                            onContactEdit={onContactEdit}
                        />
                    </div>
                )}
                <div className="message-detail-modal-container">
                    <RecipientsDetails
                        message={message}
                        isLoading={!messageLoaded}
                        isDetailsModal={true}
                        onContactDetails={onContactDetails}
                        onContactEdit={onContactEdit}
                    />
                </div>
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button className="ml-auto" color="norm" onClick={onClose}>{c('Action').t`Close`}</Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default MessageDetailsModal;
