import { c } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useCalendars } from '@proton/calendar/calendars/hooks';
import { useFolders, useLabels } from '@proton/mail/store/labels/hooks';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import useAvailableAddresses from '../../../hooks/useAvailableAddresses';
import useOAuthPopup from '../../../hooks/useOAuthPopup';
import { getEasySwitchFeaturesFromProducts } from '../../../hooks/useOAuthPopup.helpers';
import type { OAuthProps } from '../../../interface';
import { EASY_SWITCH_SOURCES, ImportProvider } from '../../../interface';
import { createImporterThunk } from '../../../logic/draft/oauthDraft/createImporter.action';
import { MISSING_ADDRESS_ERROR_MESSAGE } from '../../../logic/draft/oauthDraft/importAddress.helpers';
import { changeOAuthStep, setOAuthError } from '../../../logic/draft/oauthDraft/oauthDraft.actions';
import {
    selectOauthDraftProvider,
    selectOauthDraftSource,
    selectOauthImportStateProducts,
    selectOauthImportStateScopes,
} from '../../../logic/draft/oauthDraft/oauthDraft.selector';
import { useEasySwitchDispatch, useEasySwitchSelector } from '../../../logic/store';
import { trackAccountImportEasySwitchError } from '../../../telemetry/accountImportFlow';

interface Props {
    /** The active views show their own error step (see `OAuthModalViewsOverride.handlesOAuthError`) */
    handlesOAuthError?: boolean;
}

const useOAuthModal = ({ handlesOAuthError = false }: Props = {}) => {
    const { createNotification } = useNotifications();
    const [user] = useUser();
    const { availableAddresses } = useAvailableAddresses();

    const dispatch = useEasySwitchDispatch();
    const storeSource = useEasySwitchSelector(selectOauthDraftSource);

    const scopes = useEasySwitchSelector(selectOauthImportStateScopes);
    const provider = useEasySwitchSelector(selectOauthDraftProvider);
    const products = useEasySwitchSelector(selectOauthImportStateProducts);
    const { triggerOAuthPopup, loadingConfig } = useOAuthPopup({
        errorMessage: c('Error').t`Your import will not be processed.`,
    });

    // Initial loading of all required data at later stage, ensure everything is loaded ahead of time
    const [, loadingAddresses] = useAddresses();
    const [, loadingLabels] = useLabels();
    const [, loadingFolders] = useFolders();
    const [, loadingCalendars] = useCalendars();
    const initialLoading = loadingAddresses || loadingCalendars || loadingFolders || loadingLabels;

    const triggerOAuth = (tempScopes?: string[]) => {
        const finalScopes = scopes?.join(' ') ?? tempScopes?.join(' ');
        // Early return if we cannot continue, however we don't need scopes for Google oAuth
        if (!provider || (!finalScopes && provider !== ImportProvider.GOOGLE)) {
            return;
        }

        const features = getEasySwitchFeaturesFromProducts(products || []);

        void triggerOAuthPopup({
            provider,
            scope: finalScopes || '',
            features,
            // Views with their own error step replace the default notification. Cancelling is not an
            // error: the user stays on the instructions and can try again.
            onError: handlesOAuthError
                ? (reason) => {
                      if (reason === 'state-mismatch') {
                          dispatch(setOAuthError(true));
                      }
                  }
                : undefined,
            callback: async (oAuthProps: OAuthProps) => {
                try {
                    const source = storeSource ?? EASY_SWITCH_SOURCES.UNKNOWN;
                    dispatch(changeOAuthStep('loading-importer'));
                    const result = await dispatch(
                        createImporterThunk({
                            oAuthProps,
                            source,
                            user,
                            availableAddresses: availableAddresses ?? [],
                            handlesOAuthError,
                        })
                    );
                    if (createImporterThunk.rejected.match(result)) {
                        trackAccountImportEasySwitchError({ provider, products, errorStep: 'importer_creation' });
                        if (!handlesOAuthError && result.error.message === MISSING_ADDRESS_ERROR_MESSAGE) {
                            createNotification({
                                text: c('Error')
                                    .t`You need a ${BRAND_NAME} address to import your mail, calendars and contacts.`,
                                type: 'error',
                            });
                        }
                    }
                } catch {
                    // A popup finished after the draft was reset throws above; setOAuthError is a no-op then
                    if (handlesOAuthError) {
                        dispatch(setOAuthError(true));
                    }
                }
            },
        });
    };

    return { initialLoading, loadingConfig, triggerOAuth };
};

export default useOAuthModal;
