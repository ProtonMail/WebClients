import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { c } from 'ttag';

import { useAddressesKeys } from '@proton/account/addressKeys/hooks';
import { useUserKeys } from '@proton/account/userKeys/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import useLoading from '@proton/hooks/useLoading';
import { IcLink } from '@proton/icons/icons/IcLink';
import { textToClipboard } from '@proton/shared/lib/helpers/browser';

import { useModalTwoStatic } from '../../../components/modalTwo/useModalTwo';
import useSearchParamsEffect from '../../../hooks/useSearchParamsEffect';
import { SettingsCardSection } from '../../account/SettingsCardSection';
import PostQuantumOptInModal, { PostQuantumSetupStep } from './PostQuantumOptInModal';
import { usePostQuantumOptInAvailability } from './usePostQuantumOptInAvailability';

const PostQuantumKeysOptInSection = () => {
    const [userSettings] = useUserSettings(); // loading state not needed since settings are prefetched in bootstrap
    const { loading, canOptIn } = usePostQuantumOptInAvailability();
    const [optInModal, showOptInModal] = useModalTwoStatic(PostQuantumOptInModal);
    const { createNotification } = useNotifications();
    const [userKeys = [], loadingUserKeys] = useUserKeys();
    const [addresses = [], loadingAddressesKeys] = useAddressesKeys();
    const [loadingWhileOptin, withLoadingWhileOptin] = useLoading();
    const isLoading = loading || loadingUserKeys || loadingAddressesKeys;

    // Opens the opt-in from a link, e.g. Mail's spotlight
    useSearchParamsEffect(
        (params) => {
            if (isLoading || params.get('action') !== 'enable-post-quantum-protection') {
                return;
            }
            if (canOptIn) {
                showOptInModal({ withLoadingWhileInProgress: withLoadingWhileOptin });
            }
            params.delete('action');
            return params;
        },
        [isLoading, canOptIn]
    );

    if (isLoading) {
        return <Loader />;
    }

    // section title rendering is handled here temporarily, since it depends on whether the section is shown,
    // based on the sessions
    const id = 'pqc-optin';
    const title = c('Title').t`Post-quantum protection`;
    // handle with key setup issues: allow resuming key generation if we detect a missing account PQC key
    // or address key. No need to check for PQC key algo since v6 keys can only be imported after opt-in.
    const needsResumeGeneratePQCAccountKey =
        !!userSettings.Flags.SupportPgpV6Keys && !!userKeys[0] && !userKeys[0].privateKey.isPrivateKeyV6();
    const needsResumeGeneratePQCAddressKeys =
        needsResumeGeneratePQCAccountKey ||
        (!!userSettings.Flags.SupportPgpV6Keys &&
            addresses.some(({ keys: addressKeys }) =>
                addressKeys.every(({ privateKey }) => !privateKey.isPrivateKeyV6())
            ));
    let resumeKeyGenerationStep;
    if (needsResumeGeneratePQCAccountKey) {
        resumeKeyGenerationStep = PostQuantumSetupStep.IN_PROGRESS_ACCOUNT_KEY;
    } else if (needsResumeGeneratePQCAddressKeys) {
        resumeKeyGenerationStep = PostQuantumSetupStep.IN_PROGRESS_ADDRESS_KEYS;
    }

    const handleLinkClick = () => {
        const hash = document.location.hash;
        const dehashedHref = document.location.href.replace(hash, '');

        const urlToCopy = `${dehashedHref}#${id}`;
        textToClipboard(urlToCopy);

        createNotification({
            text: c('Info').t`Link copied to clipboard`,
        });
    };

    const linkElement = (
        <Link
            to={`#${id}`}
            onClick={handleLinkClick}
            className="sub-settings-section-anchor absolute group-hover:opacity-100"
            aria-hidden="true"
            tabIndex={-1}
        >
            <IcLink />
        </Link>
    );

    const renderSection = ({ description, action }: { description: ReactNode; action?: ReactNode }) => (
        <div className="group-hover-opacity-container relative">
            {linkElement}
            <SettingsCardSection title={title} description={description} actions={action} />
        </div>
    );

    const isEnabled = !!userSettings.Flags.SupportPgpV6Keys;

    return (
        <>
            {optInModal}
            {isEnabled &&
                renderSection({
                    description: (
                        <>
                            {c('Info').t`Support for post-quantum keys is enabled for your account.`}
                            {resumeKeyGenerationStep && (
                                <>
                                    <br />
                                    {c('Info')
                                        .t`To enable post-quantum protection, you’ll need to finish generating your new post-quantum encryption keys.`}
                                </>
                            )}
                        </>
                    ),
                    action: loadingWhileOptin ? (
                        <Loader />
                    ) : (
                        resumeKeyGenerationStep && (
                            <Button
                                shape="outline"
                                onClick={() =>
                                    showOptInModal({
                                        resumeKeyGenerationStep,
                                        withLoadingWhileInProgress: withLoadingWhileOptin,
                                    })
                                }
                                data-testid="postQuantumResumeKeyGeneration"
                            >
                                {c('Action').t`Generate missing keys`}
                            </Button>
                        )
                    ),
                })}
            {canOptIn &&
                renderSection({
                    description: c('Info')
                        .t`Protect your account from quantum computing threats with quantum-resistant cryptographic keys.`,
                    action: (
                        <Button
                            shape="outline"
                            onClick={() => showOptInModal({ withLoadingWhileInProgress: withLoadingWhileOptin })}
                            data-testid="postQuantumOptIn"
                        >
                            {c('Action').t`Enable post-quantum protection`}
                        </Button>
                    ),
                })}
        </>
    );
};
export default PostQuantumKeysOptInSection;
