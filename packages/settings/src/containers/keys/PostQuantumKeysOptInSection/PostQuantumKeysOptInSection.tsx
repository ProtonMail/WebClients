import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { c } from 'ttag';

import { useAddressesKeys } from '@proton/account/addressKeys/hooks';
import { useUserKeys } from '@proton/account/userKeys/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';
import { SettingsCardSection } from '@proton/components/containers/account/SettingsCardSection';
import useSearchParamsEffect from '@proton/components/hooks/useSearchParamsEffect';
import { IcLink } from '@proton/icons/icons/IcLink';
import { textToClipboard } from '@proton/shared/lib/helpers/browser';

import PostQuantumOptInModal from './PostQuantumOptInModal';
import { getPostQuantumResumeStages } from './postQuantumOptInState';
import { usePostQuantumOptInAvailability } from './usePostQuantumOptInAvailability';

const PostQuantumKeysOptInSection = () => {
    const [userSettings] = useUserSettings(); // loading state not needed since settings are prefetched in bootstrap
    const { loading, canOptIn } = usePostQuantumOptInAvailability();
    const [optInModal, showOptInModal] = useModalTwoStatic(PostQuantumOptInModal);
    const { createNotification } = useNotifications();
    const [userKeys = [], loadingUserKeys] = useUserKeys();
    const [addresses = [], loadingAddressesKeys] = useAddressesKeys();

    // Opens the opt-in from a link, e.g. Mail's spotlight
    useSearchParamsEffect(
        (params) => {
            if (loading || params.get('action') !== 'enable-post-quantum-protection') {
                return;
            }
            if (canOptIn) {
                showOptInModal({});
            }
            params.delete('action');
            return params;
        },
        [loading, canOptIn]
    );

    if (loading || loadingUserKeys || loadingAddressesKeys) {
        return <Loader />;
    }

    // section title rendering is handled here temporarily, since it depends on whether the section is shown,
    // based on the sessions
    const id = 'pqc-optin';
    const title = c('Title').t`Post-quantum protection`;
    // handle with key setup issues: allow resuming key generation if we detect a missing account PQC key
    // or address key
    const resumeStages = getPostQuantumResumeStages({
        supportsV6Keys: !!userSettings.Flags.SupportPgpV6Keys,
        userKeys,
        addresses,
    });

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
                            {resumeStages && (
                                <>
                                    <br />
                                    {c('Info')
                                        .t`To enable post-quantum protection, you’ll need to finish generating your new post-quantum encryption keys.`}
                                </>
                            )}
                        </>
                    ),
                    action: resumeStages && (
                        <Button
                            shape="outline"
                            onClick={() => showOptInModal({ resumeStages })}
                            data-testid="postQuantumResumeKeyGeneration"
                        >
                            {c('Action').t`Generate missing keys`}
                        </Button>
                    ),
                })}
            {canOptIn &&
                renderSection({
                    description: c('Info')
                        .t`Protect your account from quantum computing threats with quantum-resistant cryptographic keys.`,
                    action: (
                        <Button shape="outline" onClick={() => showOptInModal({})} data-testid="postQuantumOptIn">
                            {c('Action').t`Enable post-quantum protection`}
                        </Button>
                    ),
                })}
        </>
    );
};
export default PostQuantumKeysOptInSection;
