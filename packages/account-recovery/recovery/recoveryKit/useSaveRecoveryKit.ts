import { c } from 'ttag';

import type { RecoveryKitActionProps } from '@proton/account/recovery/recoveryKit/RecoveryKitAction';
import type { DeferredMnemonicData } from '@proton/account/recovery/recoveryKit/generateDeferredMnemonicData';
import { setRecoveryPhrase } from '@proton/account/recovery/recoveryKit/recoveryPhraseActions';
import { useDispatch } from '@proton/account/store/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import noop from '@proton/utils/noop';

/**
 * Downloads or copies a generated recovery kit. The first time, it also saves the phrase, then passes the saved
 * data to `onSent`.
 */
export const useSaveRecoveryKit = ({
    persistPasswordScope = false,
    onSent,
}: {
    persistPasswordScope?: boolean;
    onSent: (recoveryKitData: DeferredMnemonicData) => void;
}) => {
    const dispatch = useDispatch();
    const handleError = useErrorHandler();
    const { createNotification } = useNotifications();
    const [loading, withLoading] = useLoading();

    const saveRecoveryKit: RecoveryKitActionProps['onSaveRecoveryKit'] = (type, recoveryKitData) => {
        const handleSave = async () => {
            await recoveryKitData.save.handle(type);
            if (type === 'copy') {
                createNotification({ text: c('Info').t`Recovery phrase copied to clipboard` });
            }
        };
        // If we've already sent the payload for this data we'll just save the kit.
        if (recoveryKitData.hasSentPayload) {
            handleSave().catch(noop);
            return;
        }
        void withLoading(
            (async () => {
                try {
                    onSent(await dispatch(setRecoveryPhrase(recoveryKitData, persistPasswordScope)));
                    handleSave().catch(noop);
                } catch (e) {
                    handleError(e);
                }
            })()
        );
    };

    return { loading, saveRecoveryKit };
};
