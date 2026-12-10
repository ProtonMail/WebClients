import { getDate, isElementConversation } from '../../helpers/elements';
import type { Element } from '../../models/element';
import type { MailState } from '../store';
import type { SavedOneTimeCode } from './oneTimeCodesSlice';

interface SavedOneTimeCodeQuery {
    element: Element;
    labelID: string;
}

/**
 * A conversation matches only the entry saved for its latest message in the label, so the code of
 * an older message never shows once a newer one arrives. When messages share that time, the code
 * saved last wins. Expiry is left to the caller.
 */
export const selectSavedOneTimeCode = (
    state: MailState,
    { element, labelID }: SavedOneTimeCodeQuery
): SavedOneTimeCode | undefined => {
    if (!isElementConversation(element)) {
        return state.oneTimeCodes[element.ID];
    }

    const latestTimeMs = getDate(element, labelID).getTime();
    return Object.values(state.oneTimeCodes).findLast(({ conversationID, timestampMs }) => {
        return conversationID === element.ID && timestampMs === latestTimeMs;
    });
};
