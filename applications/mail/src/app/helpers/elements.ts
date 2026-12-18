import { fromUnixTime } from 'date-fns';

import { parseMessageLabelIDsInEvent } from '@proton/mail-message/helpers/labels';
import type { Conversation } from '@proton/mail-message/models/conversation';
import type { LabelIDsChanges } from '@proton/mail-message/models/event';
import { isCustomLabel } from '@proton/mail/helpers/location';
import { type CategoryLabelID, MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { canonicalizeEmailByGuess } from '@proton/shared/lib/helpers/email';
import { omit, toMap } from '@proton/shared/lib/helpers/object';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Folder } from '@proton/shared/lib/interfaces/Folder';
import type { Label } from '@proton/shared/lib/interfaces/Label';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import { CUSTOM_VIEWS_LABELS } from '@proton/shared/lib/mail/constants';
import {
    getSender,
    getRecipients as messageGetRecipients,
    hasAttachments as messageHasAttachments,
    numAttachments as messageNumAttachments,
} from '@proton/shared/lib/mail/messages';
import type { Filter, SearchParameters, Sort } from '@proton/shared/lib/mail/search';

import type { Element } from '../models/element';
import {
    getLabelIDs as conversationGetLabelIDs,
    getSenders as conversationGetSenders,
    hasAttachments as conversationHasAttachments,
    isUnread as conversationIsUnread,
    getNumAttachments as conversationNumAttachments,
    getLabelsSetForConversation,
} from './conversation';
import { isAttachmentsOnly } from './elementSearch';
import { getDate, isElementConversation, isElementMessage } from './elementTypeGuards';
import { getLabelsSetForMessage } from './message';
import { getSnoozeDate } from './snooze';

export { hasAttachmentsFilter, isEmpty, isSameSearch, isSearch } from './elementSearch';
export { getDate, isElementConversation, isElementMessage } from './elementTypeGuards';

interface ContextIdentifier {
    labelID: string;
    categoryIDs: CategoryLabelID[];
    conversationMode: boolean;
    filter?: Filter;
    sort?: Sort;
    from?: string;
    to?: string;
    address?: string;
    begin?: number;
    end?: number;
    keyword?: string;
    newsletterSubscriptionID?: string;
}

/**
 * Return if the element is to be considered in read or unread status
 * @param element
 * @param labelID is only used for a conversation. Yet mandatory not to forget to consider its use.
 */
export const isUnread = (element: Element | undefined, labelID: string | undefined) => {
    if (!element) {
        return false;
    }

    if (isElementMessage(element)) {
        return element.Unread !== 0;
    }

    return conversationIsUnread(element, labelID);
};

export const isUnreadMessage = (message: Message) => isUnread(message, undefined);

export const getLabelIDs = (element: Element | undefined, contextLabelID: string | undefined) =>
    isElementMessage(element)
        ? element?.LabelIDs?.reduce<{ [labelID: string]: boolean | undefined }>((acc, labelID) => {
              acc[labelID] = true;
              return acc;
          }, {}) || {}
        : conversationGetLabelIDs(element, contextLabelID);

const getLabelsSetForElement = (element: Element | undefined): Set<string> => {
    if (!element) {
        return new Set();
    }

    if (isElementMessage(element)) {
        return getLabelsSetForMessage(element);
    }

    return getLabelsSetForConversation(element);
};

// TODO this method should be improved, we test if the value is present in an object even if it's false
// getLabelIDs({ 'inbox': false }, 'inbox') would return true with the current logic. It's hacky.
export const hasLabel = (element: Element | undefined, labelID: string) =>
    getLabelIDs(element, undefined)[labelID] !== undefined;

export const isStarred = (element: Element) => hasLabel(element, MAILBOX_LABEL_IDS.STARRED);

export const isInDeletedFolder = (isRetentionPoliciesEnabled?: boolean, labelID?: string): boolean =>
    !!(isRetentionPoliciesEnabled && labelID === MAILBOX_LABEL_IDS.SOFT_DELETED);

export const getSize = (element: Element) => element.Size || 0;

export const sort = (elements: Element[], sort: Sort, labelID: string) => {
    const getValue = {
        Time: (element: Element, labelID: string) => getDate(element, labelID).getTime(),
        Size: getSize,
        SnoozeTime: (element: Element) => getSnoozeDate(element, labelID).getTime(),
    }[sort.sort] as any;
    const compare = (a: Element, b: Element) => {
        let valueA = getValue(a, labelID);
        let valueB = getValue(b, labelID);
        if (valueA === valueB && (sort.sort === 'Time' || sort.sort === 'SnoozeTime')) {
            valueA = a.Order || 0;
            valueB = b.Order || 0;
        }
        return sort.desc ? valueB - valueA : valueA - valueB;
    };
    return [...elements].sort((e1, e2) => compare(e1, e2));
};

export const hasAttachments = (element: Element, includeInlineCount?: boolean) =>
    isElementMessage(element)
        ? messageHasAttachments(element, includeInlineCount)
        : conversationHasAttachments(element, includeInlineCount);

export const getNumAttachments = (element: Element, includeInlineCount?: boolean) =>
    isElementMessage(element)
        ? messageNumAttachments(element, includeInlineCount)
        : conversationNumAttachments(element, includeInlineCount);

/**
 * Starting from the element LabelIDs list, add and remove labels from an event manager event
 */
export const parseLabelIDsInEvent = <T extends Element>(element: T, changes: T & LabelIDsChanges): T => {
    if (isElementMessage(element)) {
        return parseMessageLabelIDsInEvent(element, changes as Message & LabelIDsChanges);
    }
    // Conversation don't use LabelIDs even if these properties are still present in update events
    // The conversation.Labels object is fully updated each time so we can safely ignore them
    return { ...element, ...omit(changes, ['LabelIDsRemoved', 'LabelIDsAdded']) };
};

/**
 * Get the IDs of the folder where the element is currently located
 */
export const getCurrentFolderIDs = (element: Element | undefined, customFoldersList: Folder[]): string[] => {
    const labelIDs = getLabelIDs(element, undefined);
    const standardFolders: { [labelID: string]: boolean } = {
        [MAILBOX_LABEL_IDS.INBOX]: true,
        [MAILBOX_LABEL_IDS.TRASH]: true,
        [MAILBOX_LABEL_IDS.SPAM]: true,
        [MAILBOX_LABEL_IDS.SENT]: true,
        [MAILBOX_LABEL_IDS.DRAFTS]: true,
        [MAILBOX_LABEL_IDS.ARCHIVE]: true,
        [MAILBOX_LABEL_IDS.SCHEDULED]: true,
        [MAILBOX_LABEL_IDS.SNOOZED]: true,
    };
    const customFolders = toMap(customFoldersList, 'ID');
    return Object.keys(labelIDs).filter((labelID) => standardFolders[labelID] || customFolders[labelID]) || '';
};

export const getSenders = (element: Element) => {
    if (isElementMessage(element)) {
        return [getSender(element)];
    }
    return conversationGetSenders(element as Conversation);
};

const getRecipients = (element: Element) => {
    if (isElementMessage(element)) {
        return messageGetRecipients(element);
    }
    return (element as Conversation).Recipients || [];
};

export const getAddressID = (element: Element) => {
    if (isElementMessage(element)) {
        return element.AddressID;
    }
    // Default to empty string for conversations
    return '';
};

export const matchFrom = (element: Element, fromInput: string) => {
    const senders = getSenders(element);
    const cleanedInput = fromInput.toLowerCase();
    return senders.some((sender) => {
        const senderAddress = (sender?.Address || '').toLowerCase();
        const senderName = (sender?.Name || '').toLowerCase();
        // We have to match "sender+alias@protonmail.com" with "sender@alias.com" as search input. So we need to canonicalize the email
        // However, we also need to match "sender+alias@protonmail.com" with "alias" search input. So we need to check that the search input is included in the sender
        return (
            canonicalizeEmailByGuess(senderAddress).includes(canonicalizeEmailByGuess(cleanedInput)) ||
            senderAddress.includes(cleanedInput) ||
            senderName.includes(cleanedInput)
        );
    });
};

export const matchTo = (element: Element, toInput: string) => {
    const recipients = getRecipients(element);
    const cleanedInput = toInput.toLowerCase();
    return recipients.some((recipient) => {
        const recipientAddress = (recipient?.Address || '').toLowerCase();
        const recipientName = (recipient?.Name || '').toLowerCase();
        // We have to match "recipient+alias@protonmail.com" with "recipient@alias.com" as search input. So we need to canonicalize the email
        // However, we also need to match "recipient+alias@protonmail.com" with "alias" search input. So we need to check that the search input is included in the recipient
        return (
            canonicalizeEmailByGuess(recipientAddress).includes(canonicalizeEmailByGuess(cleanedInput)) ||
            recipientAddress.includes(cleanedInput) ||
            recipientName.includes(cleanedInput)
        );
    });
};

export const matchBegin = (element: Element, labelID: string, begin: number) => {
    return getDate(element, labelID) >= fromUnixTime(begin);
};

export const matchEnd = (element: Element, labelID: string, end: number) => {
    return getDate(element, labelID) <= fromUnixTime(end);
};

export const matchAddressID = (element: Element, addressID: string) => {
    return getAddressID(element) === addressID;
};

export interface LocationFilterParams {
    labelID: string;
    categoryIDs: CategoryLabelID[];
    filter: Filter;
    conversationMode: boolean;
    newsletterSubscriptionID?: string;
}

/**
 * Checks on state that can change for an element through user actions or events: read status, labels
 * and folders, soft deletion. Every list has to apply them, including lists whose membership is decided
 * elsewhere (e.g. by a local search), so that an element moved or marked as read leaves the list.
 */
export const matchesLocation = (
    element: Element,
    { labelID, categoryIDs, filter, conversationMode, newsletterSubscriptionID }: LocationFilterParams,
    bypassFilterSet: Set<string>
) => {
    // If unread status is correct OR the element can bypass filters, continue
    // Else, we can filter out the item
    const elementUnread = isUnread(element, labelID);
    const elementCorrectUnreadStatus =
        filter.Unread === undefined || (filter.Unread === 1 ? elementUnread : !elementUnread);
    const elementCanBypassFilter = bypassFilterSet.has(element.ID || '');
    if (!(elementCorrectUnreadStatus || elementCanBypassFilter)) {
        return false;
    }

    // Creates the map of label IDs only once instead of using `hasLabel` that would create multiple maps
    const labelIDsSet = getLabelsSetForElement(element);

    // Exclude SOFT_DELETED elements from all folders except the Deleted folder itself
    if (labelID !== MAILBOX_LABEL_IDS.SOFT_DELETED && labelIDsSet.has(MAILBOX_LABEL_IDS.SOFT_DELETED)) {
        return false;
    }

    // Elements must be in the current label/folder (newsletter subscriptions use a separate check below)
    if (labelID !== CUSTOM_VIEWS_LABELS.NEWSLETTER_SUBSCRIPTIONS && !labelIDsSet.has(labelID)) {
        return false;
    }

    // When viewing inbox with specific categories, also require the element to have one of those category labels
    if (
        labelID === MAILBOX_LABEL_IDS.INBOX &&
        categoryIDs.length > 0 &&
        !categoryIDs.some((id) => labelIDsSet.has(id))
    ) {
        return false;
    }

    if (conversationMode ? !isElementConversation(element) : !isElementMessage(element)) {
        return false;
    }

    if (
        labelID === CUSTOM_VIEWS_LABELS.NEWSLETTER_SUBSCRIPTIONS &&
        isElementMessage(element) &&
        // Note: This only filters messages. We don't expect conversations but if there are Conversations in newsletter context (if any exist)
        // would not be filtered by subscription ID here.
        (newsletterSubscriptionID !== (element as Message).NewsletterSubscriptionID ||
            //we need to filter out elements that are in newsletter subscriptions but not in almost all mail
            !labelIDsSet.has(MAILBOX_LABEL_IDS.ALMOST_ALL_MAIL))
    ) {
        return false;
    }

    return true;
};

/**
 * Checks on metadata that never changes for a given element: attachments, sender, recipients, address and
 * date. Only lists whose membership is derived from the elements in state need them; a search that already
 * evaluated them (possibly with other semantics, e.g. fuzzy matching) must not be second-guessed here.
 */
const matchesSearchCriteria = (
    element: Element,
    { labelID, filter, search }: { labelID: string; filter: Filter; search: SearchParameters }
) => {
    // Include inline content in the result because messages containing only embedded content
    // are returned by the api with the attachment filter
    if (isAttachmentsOnly(filter, search) && !hasAttachments(element, true)) {
        return false;
    }

    // More expensive email address checks
    if (search.from && !matchFrom(element, search.from)) {
        return false;
    }
    if (search.to && !matchTo(element, search.to)) {
        return false;
    }
    if (search.address && !matchAddressID(element, search.address)) {
        return false;
    }

    // Date checks last (usually most expensive due to date operations)
    if (search.end && !matchEnd(element, labelID, search.end)) {
        return false;
    }
    if (search.begin && !matchBegin(element, labelID, search.begin)) {
        return false;
    }

    return true;
};

export const filterElementsInState = ({
    elements,
    bypassFilter,
    labelID,
    categoryIDs,
    filter,
    conversationMode,
    search,
    newsletterSubscriptionID,
}: LocationFilterParams & {
    elements: Element[];
    addresses?: Address[];
    bypassFilter: string[];
    search: SearchParameters;
}) => {
    const bypassFilterSet = new Set(bypassFilter);
    const locationParams = { labelID, categoryIDs, filter, conversationMode, newsletterSubscriptionID };

    return elements.filter(
        (element) =>
            matchesLocation(element, locationParams, bypassFilterSet) &&
            matchesSearchCriteria(element, { labelID, filter, search })
    );
};

export const getElementContextIdentifier = (contextFilter: ContextIdentifier) => {
    // For search queries, exclude newsletterSubscriptionID from the context to avoid
    // creating separate contexts for the same search across different newsletter subscriptions
    const isSearchQuery =
        !!contextFilter.keyword ||
        !!contextFilter.from ||
        !!contextFilter.to ||
        !!contextFilter.address ||
        !!contextFilter.begin ||
        !!contextFilter.end;

    return JSON.stringify({
        labelID: contextFilter.labelID,
        categoryIDs: contextFilter.categoryIDs,
        conversationMode: contextFilter.conversationMode,
        filter: contextFilter.filter,
        sort: contextFilter.sort,
        from: contextFilter.from,
        to: contextFilter.to,
        address: contextFilter.address,
        begin: contextFilter.begin,
        end: contextFilter.end,
        keyword: contextFilter.keyword,
        newsletterSubscriptionID: isSearchQuery ? undefined : contextFilter.newsletterSubscriptionID,
    });
};

/**
 * Context identifier of a list described by its params. Use this rather than building the identifier
 * by hand, so that every part of the state keys a given list the same way.
 */
export const getContextIdentifierFromParams = (params: {
    labelID: string;
    categoryIDs: CategoryLabelID[];
    conversationMode: boolean;
    filter: Filter;
    sort: Sort;
    search: SearchParameters;
    newsletterSubscriptionID?: string;
}) =>
    getElementContextIdentifier({
        labelID: params.labelID,
        categoryIDs: params.categoryIDs,
        conversationMode: params.conversationMode,
        filter: params.filter,
        sort: params.sort,
        from: params.search?.from,
        to: params.search?.to,
        address: params.search?.address,
        begin: params.search?.begin,
        end: params.search?.end,
        keyword: params.search?.keyword,
        newsletterSubscriptionID: params.newsletterSubscriptionID,
    });

export const parseElementContextIdentifier = (contextIdentifier: string): ContextIdentifier | null => {
    try {
        return JSON.parse(contextIdentifier);
    } catch (error) {
        console.error('Error parsing context identifier', error);
        return null;
    }
};

export const getSearchParameters = (contextIdentifier: ContextIdentifier): SearchParameters => {
    return {
        address: contextIdentifier.address || '',
        from: contextIdentifier.from || '',
        to: contextIdentifier.to || '',
        begin: contextIdentifier.begin || 0,
        end: contextIdentifier.end || 0,
        keyword: contextIdentifier.keyword || '',
    };
};

export const isElementOutsideFolders = (element: Element, labels: Label[]): boolean => {
    const elementLabelIDs = Object.keys(getLabelIDs(element, undefined));

    // Filter out labels that are NOT considered folders (custom or system)
    const folderLabelIDs = elementLabelIDs.filter((labelID) => {
        const isStarred = labelID === MAILBOX_LABEL_IDS.STARRED;
        const isAllMail = labelID === MAILBOX_LABEL_IDS.ALL_MAIL;
        const isAlmostAllMail = labelID === MAILBOX_LABEL_IDS.ALMOST_ALL_MAIL;

        return !isCustomLabel(labelID, labels) && !isStarred && !isAllMail && !isAlmostAllMail;
    });

    // If no folder-related labels remain, the element is outside of folders
    return folderLabelIDs.length === 0;
};
