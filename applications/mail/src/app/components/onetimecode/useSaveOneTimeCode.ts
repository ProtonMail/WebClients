import { useEffect } from 'react';

import { useMailDispatch, useMailSelector } from '../../store/hooks';
import type { SavedOneTimeCode } from '../../store/oneTimeCodes/oneTimeCodesSlice';
import { oneTimeCodesActions } from '../../store/oneTimeCodes/oneTimeCodesSlice';

export interface OneTimeCodeToSave extends SavedOneTimeCode {
    messageID: string;
}

const isStored = (entry: OneTimeCodeToSave, stored: SavedOneTimeCode | undefined) => {
    return (
        stored?.code === entry.code &&
        stored.timestampMs === entry.timestampMs &&
        stored.conversationID === entry.conversationID
    );
};

interface SaveOptions {
    /** Saves only when nothing is stored for the message, so a subject code never replaces a body code. */
    onlyWhenEmpty?: boolean;
}

/** Saves a found one-time code so the list row can show it, once per new or changed entry. */
export const useSaveOneTimeCode = (entry: OneTimeCodeToSave | null, { onlyWhenEmpty = false }: SaveOptions = {}) => {
    const dispatch = useMailDispatch();
    const stored = useMailSelector((state) => {
        return entry ? state.oneTimeCodes[entry.messageID] : undefined;
    });

    const isSkipped = !entry || (onlyWhenEmpty ? stored !== undefined : isStored(entry, stored));
    const pendingEntry = isSkipped ? null : entry;
    const { messageID, conversationID, code, timestampMs } = pendingEntry ?? {};

    useEffect(() => {
        if (
            messageID === undefined ||
            conversationID === undefined ||
            code === undefined ||
            timestampMs === undefined
        ) {
            return;
        }

        dispatch(oneTimeCodesActions.save({ messageID, conversationID, code, timestampMs }));
    }, [dispatch, messageID, conversationID, code, timestampMs]);
};
