import { useState } from 'react';

import { c } from 'ttag';

import { useSaveRecoveryKit } from '@proton/account-recovery/recovery/recoveryKit/useSaveRecoveryKit';
import { validateMnemonicThunk } from '@proton/account/recovery/mnemonicActions';
import { RecoveryKitAction } from '@proton/account/recovery/recoveryKit/RecoveryKitAction';
import type { DeferredMnemonicData } from '@proton/account/recovery/recoveryKit/generateDeferredMnemonicData';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import { Checkbox } from '@proton/atoms/Checkbox/Checkbox';
import { Href } from '@proton/atoms/Href/Href';
import Form from '@proton/components/components/form/Form';
import Label from '@proton/components/components/label/Label';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import LoadingTextStepper from '@proton/components/components/loader/LoadingTextStepper';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import { getMailRouteTitles } from '@proton/components/containers/account/constants/settingsRouteTitles';
import MnemonicInputField, {
    useMnemonicInputValidation,
} from '@proton/components/containers/mnemonic/MnemonicInputField';
import getBoldFormattedText from '@proton/components/helpers/getBoldFormattedText';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import lockWithCheckIllustration from '../../account/recovery/lockwithcheck.svg';
import type { PqcOptInStage } from './postQuantumOptInState';

export const ConfirmStep = ({
    showForwardingWarning,
    showRecoveryWarning,
    loading,
    onConfirm,
    onClose,
}: {
    showForwardingWarning: boolean;
    showRecoveryWarning: boolean;
    loading: boolean;
    onConfirm: () => void;
    onClose?: () => void;
}) => {
    const [understoodForceUpgrade, setUnderstoodForceUpgrade] = useState(false);

    return (
        <>
            <ModalTwoHeader title={c('PQC optin').t`Enable post-quantum protection?`} />
            <ModalTwoContent>
                <div className="mb-2">
                    {c('PQC key generation')
                        .t`This will generate new quantum-resistant encryption keys for your account.`}
                </div>
                <div className="flex flex-column gap-3 my-4">
                    <Banner
                        variant={BannerVariants.DANGER}
                        icon={<IcExclamationCircleFilled />}
                        largeRadius
                        link={
                            <Href href={getKnowledgeBaseUrl('/mail-post-quantum-protection')}>
                                {c('Force upgrade safety review').t`Learn more`}
                            </Href>
                        }
                    >
                        {getBoldFormattedText(
                            c('PQC compatibility warning')
                                .t`**Update all ${BRAND_NAME} apps to maintain account access**: enabling this means that you will not be able to sign in on older app versions.`
                        )}
                    </Banner>
                    {showForwardingWarning && (
                        <Banner
                            variant={BannerVariants.WARNING_OUTLINE}
                            icon={<IcExclamationCircleFilled />}
                            largeRadius
                        >
                            {getBoldFormattedText(
                                c('Info')
                                    .t`**This will disable end-to-end encrypted email forwardings:** you can set them up again later.`
                            )}
                        </Banner>
                    )}
                    {showRecoveryWarning && (
                        <Banner
                            variant={BannerVariants.WARNING_OUTLINE}
                            icon={<IcExclamationCircleFilled />}
                            largeRadius
                        >
                            {getBoldFormattedText(
                                c('Info')
                                    .t`**Your recovery phrase and recovery file will be invalidated:** you can generate new ones later on.`
                            )}
                        </Banner>
                    )}
                </div>
                <div className="flex flex-row items-start">
                    <Checkbox
                        id="understood-pqc-force-upgrade"
                        className="mt-2 mr-2"
                        checked={understoodForceUpgrade}
                        onChange={() => setUnderstoodForceUpgrade(!understoodForceUpgrade)}
                    />
                    <Label htmlFor="understood-pqc-force-upgrade" className="flex-1">
                        {c('Force upgrade safety review')
                            .t`I understand that I will no longer be able to sign in to older versions of ${BRAND_NAME} apps.`}
                    </Label>
                </div>
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={onClose}>{c('Action').t`Cancel`}</Button>
                <Button
                    color="danger"
                    disabled={loading || !understoodForceUpgrade}
                    data-testid="confirm-pqc-opt-in"
                    onClick={onConfirm}
                >
                    {c('PQC optin').t`Enable and generate keys`}
                </Button>
            </ModalTwoFooter>
        </>
    );
};

const keepRecoveryPhraseFormId = 'pqc-keep-recovery-phrase';

export const KeepRecoveryPhraseStep = ({
    onKeep,
    onSkip,
}: {
    onKeep: (mnemonic: string) => void;
    onSkip: () => void;
}) => {
    const dispatch = useDispatch();
    const handleError = useErrorHandler();
    const { validator, onFormSubmit } = useFormErrors();
    const [mnemonic, setMnemonic] = useState('');
    const [phraseError, setPhraseError] = useState(false);
    const wrongPhraseError = c('Error').t`Wrong recovery phrase. Try again or create a new one.`;
    const mnemonicValidation = useMnemonicInputValidation(mnemonic, { invalidFormatError: wrongPhraseError });
    const [submitting, withSubmitting] = useLoading();
    const wordCount = mnemonic.trim() ? mnemonic.trim().split(/\s+/).length : 0;

    const handleSubmit = () => {
        if (!onFormSubmit()) {
            return;
        }
        setPhraseError(false);
        void withSubmitting(
            (async () => {
                const isValid = await dispatch(validateMnemonicThunk({ mnemonic }));
                if (!isValid) {
                    setPhraseError(true);
                    return;
                }
                onKeep(mnemonic);
            })().catch(handleError)
        );
    };

    return (
        <>
            <ModalTwoHeader title={c('PQC optin').t`Keep your current recovery phrase?`} />
            <ModalTwoContent>
                <Form id={keepRecoveryPhraseFormId} onSubmit={handleSubmit}>
                    <p className="mt-0 mb-4 color-weak">
                        {c('PQC optin')
                            .t`Enter your recovery phrase to keep using it with your new keys. If you skip this, you'll need to create a new one.`}
                    </p>
                    <MnemonicInputField
                        disableChange={submitting}
                        value={mnemonic}
                        onValue={(value: string) => {
                            setPhraseError(false);
                            setMnemonic(value);
                        }}
                        autoFocus
                        assistiveText={
                            <span className="flex flex-nowrap justify-space-between w-full">
                                <span>{c('Label').t`12 words, separated by spaces`}</span>
                                <span>{`${wordCount} / 12`}</span>
                            </span>
                        }
                        error={validator([
                            requiredValidator(mnemonic),
                            ...mnemonicValidation,
                            phraseError ? wrongPhraseError : '',
                        ])}
                        data-testid="pqc-keep-recovery-phrase-input"
                    />
                </Form>
            </ModalTwoContent>
            <ModalTwoFooter className="flex flex-column gap-2">
                <Button type="submit" form={keepRecoveryPhraseFormId} color="norm" fullWidth loading={submitting}>
                    {c('PQC optin').t`Keep recovery phrase`}
                </Button>
                <Button shape="ghost" color="norm" fullWidth disabled={submitting} onClick={onSkip}>
                    {c('PQC optin').t`I don't have it, create a new one`}
                </Button>
            </ModalTwoFooter>
        </>
    );
};

const progressStages: PqcOptInStage[] = ['optIn', 'accountKey', 'addressKeys', 'recoveryPhrase'];

export const ProgressStep = ({
    stage,
    withRecoveryPhrase,
    isResume,
}: {
    stage?: PqcOptInStage;
    withRecoveryPhrase: boolean;
    isResume: boolean;
}) => (
    <>
        <ModalTwoHeader title={c('PQC optin').t`Enabling post-quantum protection...`} hasClose={false} />
        <ModalTwoContent>
            <div className="text-center" role="alert">
                <div className="inline-block">
                    <LoadingTextStepper
                        steps={[
                            c('pqc-optin: Progress status').t`Opting into post-quantum protection`,
                            c('pqc-optin: Progress status').t`Generating post-quantum account key`,
                            c('pqc-optin: Progress status').t`Generating post-quantum address keys for each address`,
                            ...(withRecoveryPhrase
                                ? [c('pqc-optin: Progress status').t`Updating recovery phrase`]
                                : []),
                        ]}
                        stepIndex={stage ? progressStages.indexOf(stage) : 0}
                        hideFutureSteps={false}
                    />
                </div>
            </div>
        </ModalTwoContent>
        <ModalTwoFooter>
            <Button disabled>{c('Action').t`Cancel`}</Button>
            {!isResume && (
                <Button color="danger" loading data-testid="confirm-pqc-opt-in">
                    {c('PQC optin').t`Enable and generate keys`}
                </Button>
            )}
        </ModalTwoFooter>
    </>
);

export const RecoveryKitStep = ({
    recoveryKitData: initialRecoveryKitData,
    onDone,
}: {
    recoveryKitData: DeferredMnemonicData;
    onDone: () => void;
}) => {
    const [recoveryKitData, setRecoveryKitData] = useState(initialRecoveryKitData);
    const { loading, saveRecoveryKit } = useSaveRecoveryKit({ onSent: setRecoveryKitData });

    return (
        <>
            <ModalTwoHeader title={c('Title').t`Download your recovery phrase`} hasClose={false} />
            <ModalTwoContent>
                <div className="flex flex-column gap-6 pb-6">
                    <RecoveryKitAction
                        cardClasses="rounded-xl border border-solid border-norm"
                        recoveryKitData={recoveryKitData}
                        loading={loading}
                        onSaveRecoveryKit={saveRecoveryKit}
                    />
                    <p className="m-0">
                        {getBoldFormattedText(
                            c('RecoveryPhrase: Info')
                                .t`**Make sure you keep your recovery phrase accessible after creating it.** For security reasons, we do not store the phrase after saving your changes, and you won’t be able to see it again in the ${BRAND_NAME} app.`
                        )}
                    </p>
                    <Button
                        color="norm"
                        fullWidth
                        disabled={!recoveryKitData.hasSentPayload}
                        onClick={onDone}
                        data-testid="pqc-recovery-kit-done"
                    >
                        {c('Action').t`Done`}
                    </Button>
                </div>
            </ModalTwoContent>
        </>
    );
};

export const SuccessStep = ({
    recoveryPhraseFailed,
    onClose,
}: {
    recoveryPhraseFailed?: boolean;
    onClose?: () => void;
}) => {
    const recoverySettingsLink = (
        <SettingsLink key="recovery-settings" path="/recovery" onClick={onClose}>
            {c('Link').t`Recovery settings`}
        </SettingsLink>
    );

    return (
        <>
            <ModalTwoHeader
                title={c('PQC optin').t`Post-quantum protection is on`}
                leadingContent={<img src={lockWithCheckIllustration} width={80} height={80} alt="" className="mb-4" />}
                className="flex flex-column items-center text-center"
                closeButtonProps={{ pill: true, className: 'absolute right-0 top-0 mt-2 mr-2' }}
            />
            <ModalTwoContent>
                <p className="m-0 text-center">
                    {c('pqc-optin: Info').t`Your account is now protected by quantum-resistant encryption keys.`}
                </p>
                {recoveryPhraseFailed && (
                    <Banner
                        variant={BannerVariants.WARNING_OUTLINE}
                        icon={<IcExclamationCircleFilled />}
                        largeRadius
                        className="mt-4"
                        data-testid="pqc-recovery-phrase-failed"
                    >
                        {c('pqc-optin: Info')
                            .jt`Your recovery phrase couldn't be updated. Set up a new one in ${recoverySettingsLink}.`}
                    </Banner>
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button color="weak" fullWidth onClick={onClose} data-testid="pqc-success-done">
                    {c('Action').t`Done`}
                </Button>
            </ModalTwoFooter>
        </>
    );
};

const getErrorMessage = (failedStage: PqcOptInStage) => {
    if (failedStage === 'optIn') {
        return <p>{c('PQC optin').t`Please try again. If that doesn’t work, contact our customer support team.`}</p>;
    }
    const encryptionAndKeysSettingsTitle = getMailRouteTitles().keys;
    const goToSettingsLink = (
        <SettingsLink
            path="/encryption-keys#pqc-optin"
            key="post-quantum-section-link"
            className="link inline-block"
            target="_blank"
        >
            {c('PQC optin').t`Go to ${encryptionAndKeysSettingsTitle}`}
        </SettingsLink>
    );
    return (
        <>
            <p>
                {failedStage === 'accountKey'
                    ? c('PQC account key generation')
                          .t`Couldn’t generate keys. To activate post-quantum protection, you’ll need to finish generating your new post-quantum encryption keys.`
                    : c('PQC adress key generation')
                          .t`Couldn’t generate address keys. To activate post-quantum protection, you’ll need to finish generating your new post-quantum encryption keys for each address.`}
            </p>
            <p>{c('PQC optin').jt`${goToSettingsLink} and select 'Generate missing keys'.`}</p>
        </>
    );
};

export const ErrorStep = ({ failedStage, onClose }: { failedStage: PqcOptInStage; onClose?: () => void }) => (
    <>
        <ModalTwoHeader title={c('PQC optin').t`Couldn't enable post-quantum protection`} />
        <ModalTwoContent>{getErrorMessage(failedStage)}</ModalTwoContent>
        <ModalTwoFooter>
            <Button onClick={onClose} data-testid="pqc-error-close">
                {c('pqc-optin: Action').t`Close`}
            </Button>
        </ModalTwoFooter>
    </>
);
