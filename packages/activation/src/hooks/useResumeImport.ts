import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import useEventManager from '@proton/components/hooks/useEventManager';
import noop from '@proton/utils/noop';

import { resumeImport } from '../api/api';
import type { ImportType } from '../interface';
import type { Importer } from '../logic/importers/importers.interface';
import { getEasySwitchFeaturesFromProducts } from './useOAuthPopup.helpers';
import { useTrackImportAction } from './useTrackImportAction';

interface ResumeOptions {
    /** Called as soon as the resume request succeeds, before the events refresh */
    onResumed?: () => void;
}

/**
 * Returns a function resuming a paused import of the given product: it tracks the action, asks the API to resume,
 * refreshes the events and confirms with a notification. It rejects only when the resume request fails.
 */
export const useResumeImport = (importer: Importer, product: ImportType) => {
    const api = useApi();
    const { call } = useEventManager();
    const { createNotification } = useNotifications();
    const trackEvent = useTrackImportAction({ account: importer.account, provider: importer.provider, product });

    return async ({ onResumed }: ResumeOptions = {}) => {
        void trackEvent('resume_import');
        await api(
            resumeImport({
                ImporterID: importer.ID,
                Features: getEasySwitchFeaturesFromProducts([product]),
            })
        );
        onResumed?.();
        // The import is resumed by now: a failed events refresh (offline, 5xx) is retried by the event loop, so it
        // must not fail the resume nor skip the confirmation
        await call().catch(noop);
        createNotification({ text: c('Success').t`Resuming import` });
    };
};
