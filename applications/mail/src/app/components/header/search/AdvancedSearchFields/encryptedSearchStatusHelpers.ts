import type { EncryptedSearchFunctionsMail } from '../../../../models/encryptedSearch';

type ESStatus = EncryptedSearchFunctionsMail['esStatus'];

export const isEncryptedSearchToggleShown = (esStatus: ESStatus) => {
    return esStatus.isEnablingContentSearch || esStatus.isContentIndexingPaused || esStatus.contentIndexingDone;
};

export const isEncryptedSearchProgressShown = (esStatus: ESStatus) => {
    return (
        esStatus.isEnablingContentSearch ||
        esStatus.isContentIndexingPaused ||
        (esStatus.contentIndexingDone && esStatus.isRefreshing)
    );
};

/** Whether the index is limited, in which case the status names the oldest indexed date. */
export const isEncryptedSearchSubtitleShown = (esStatus: ESStatus) => {
    return (
        esStatus.contentIndexingDone &&
        !esStatus.isRefreshing &&
        esStatus.isDBLimited &&
        !esStatus.isEnablingEncryptedSearch
    );
};

/** Whether EncryptedSearchStatus renders anything. */
export const isEncryptedSearchStatusShown = (esStatus: ESStatus) => {
    return isEncryptedSearchProgressShown(esStatus) || isEncryptedSearchSubtitleShown(esStatus);
};
