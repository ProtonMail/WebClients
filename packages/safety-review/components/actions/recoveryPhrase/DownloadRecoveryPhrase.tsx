import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { RecoveryKitAction } from '@proton/account-recovery/recovery/recoveryKit/RecoveryKitAction';
import type { DeferredMnemonicData } from '@proton/account-recovery/recovery/recoveryKit/generateDeferredMnemonicData';
import { generateRecoveryKitData } from '@proton/account-recovery/recovery/recoveryKit/recoveryPhraseActions';
import { useSaveRecoveryKit } from '@proton/account-recovery/recovery/recoveryKit/useSaveRecoveryKit';
import type { SafetyReviewAllProps } from '@proton/account/safetyReview/components/interface';
import type { ExtractRecoveryActionItem } from '@proton/account/safetyReview/recoveryState/recoveryState';
import { useDispatch } from '@proton/account/store/hooks';
import { Loader } from '@proton/atoms/Loader/Loader';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { useTheme } from '@proton/theme/ThemeProvider';

import { SafetyReviewCta } from '../../SafetyReviewCta';
import darkIllustration from '../../assets/recovery-phrase-dark.svg';
import illustration from '../../assets/recovery-phrase.svg';
import { SafetyReviewCardHeader } from '../../cards/SafetyReviewCardHeader';

type Props = SafetyReviewAllProps & {
    recoveryItem: ExtractRecoveryActionItem<'recoveryPhrase'>;
};
export const DownloadRecoveryPhrase = (props: Props) => {
    const theme = useTheme();
    const isDarkTheme = theme.information.dark;
    const dispatch = useDispatch();
    const handleError = useErrorHandler();

    const [recoveryKitData, setRecoveryKitData] = useState<DeferredMnemonicData | null>(null);
    const { loading, saveRecoveryKit } = useSaveRecoveryKit({ persistPasswordScope: true, onSent: setRecoveryKitData });

    useEffect(() => {
        void (async function initialize() {
            try {
                const data = await dispatch(generateRecoveryKitData());
                setRecoveryKitData(data);
            } catch (e) {
                handleError(e);
                // Skip as there's nothing meaningful to do at this point
                props.safetyReview.actions.next('skipped', props.recoveryItem);
            }
        })();
    }, []);

    return (
        <form
            id={props.firstItemId}
            onSubmit={(event) => {
                event.preventDefault();
                if (!recoveryKitData || !recoveryKitData.hasSentPayload) {
                    return;
                }
                props.safetyReview.actions.next('completed', props.recoveryItem);
            }}
        >
            <SafetyReviewCardHeader>
                <SafetyReviewCardHeader.Illustration>
                    <img src={isDarkTheme ? darkIllustration : illustration} alt="" width={64} height={64} />
                </SafetyReviewCardHeader.Illustration>
                <SafetyReviewCardHeader.Title>
                    {c('safety_review').t`Save recovery phrase`}
                </SafetyReviewCardHeader.Title>
                <SafetyReviewCardHeader.Description>
                    {c('safety_review')
                        .t`If you get locked out of your ${BRAND_NAME} Account, it will allow you to sign in and recover your data. It’s the only way to instantly restore everything, so make sure you keep it somewhere safe.`}
                </SafetyReviewCardHeader.Description>
            </SafetyReviewCardHeader>
            {!recoveryKitData ? (
                <div className="flex justify-center py-12">
                    <Loader />
                </div>
            ) : (
                <RecoveryKitAction
                    recoveryKitData={recoveryKitData}
                    onSaveRecoveryKit={saveRecoveryKit}
                    loading={loading}
                    cardClasses="rounded-lg border border-weak"
                />
            )}
            <SafetyReviewCta
                {...props}
                onSkip={() => {
                    if (recoveryKitData?.hasSentPayload) {
                        props.safetyReview.actions.next('completed', props.recoveryItem);
                    } else {
                        props.safetyReview.actions.next('skipped', props.recoveryItem);
                    }
                }}
                disabled={!recoveryKitData?.hasSentPayload}
                cta={c('safety_review').t`Done`}
            />
        </form>
    );
};
