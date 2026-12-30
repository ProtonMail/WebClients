import { useState } from 'react';

import { c } from 'ttag';

import type { DeferredMnemonicData } from '@proton/account-recovery/recovery/recoveryKit/generateDeferredMnemonicData';
import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import useLoading from '@proton/hooks/useLoading';

import RecoveryStepUnderstoodCheckbox from '../../../../private-app/containers/recoveryPhrase/RecoveryStepUnderstoodCheckbox';
import SetRecoveryPhraseOnSignupContainer from '../../../../private-app/containers/recoveryPhrase/SetRecoveryPhraseOnSignupContainer';
import sendRecoveryPhrasePayload from '../../../../private-app/containers/recoveryPhrase/sendRecoveryPhrasePayload';
import Content from '../../../layout/Content';
import Header from '../../../layout/Header';
import Main from '../../../layout/Main';
import type { AccountData } from '../../../signup/interfaces';

interface Props {
    onContinue: () => Promise<void> | void;
    mnemonicData: DeferredMnemonicData;
    accountData: AccountData | undefined | null;
    onMeasureClick: (type: 'recovery_download' | 'recovery_download_again' | 'recovery_continue') => void;
}

const MnemonicRecoveryStep = ({ onContinue, accountData, mnemonicData, onMeasureClick }: Props) => {
    const [understood, setUnderstood] = useState(false);

    const api = useApi();
    const [loading, withLoading] = useLoading();

    return (
        <Main>
            <Content>
                <Header
                    title={c('pass_signup_2023: Title').t`Secure your account`}
                    subTitle={c('pass_signup_2023: Info').t`Save your recovery phrase to continue`}
                />
                <SetRecoveryPhraseOnSignupContainer
                    recoveryPhraseData={mnemonicData}
                    sendRecoveryPhrasePayload={() =>
                        sendRecoveryPhrasePayload({
                            api,
                            payload: mnemonicData.payload,
                            password: accountData?.password,
                        })
                    }
                    continueButton={() => {
                        return (
                            <>
                                <RecoveryStepUnderstoodCheckbox
                                    checked={understood}
                                    onChange={() => setUnderstood(!understood)}
                                />
                                <Button
                                    color="norm"
                                    size="large"
                                    fullWidth
                                    disabled={!understood}
                                    loading={loading}
                                    onClick={() => {
                                        onMeasureClick('recovery_continue');
                                        void withLoading(async () => onContinue());
                                    }}
                                >
                                    {c('pass_signup_2023: Action').t`Continue`}
                                </Button>
                            </>
                        );
                    }}
                />
            </Content>
        </Main>
    );
};

export default MnemonicRecoveryStep;
