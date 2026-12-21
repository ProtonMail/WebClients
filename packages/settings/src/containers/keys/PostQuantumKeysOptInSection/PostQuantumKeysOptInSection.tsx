import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { c } from 'ttag';

import { useAddressesKeys } from '@proton/account/addressKeys/hooks';
import { useUserKeys } from '@proton/account/userKeys/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Href } from '@proton/atoms/Href/Href';
import { Loader } from '@proton/atoms/Loader/Loader';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';
import { SettingsCardSection } from '@proton/components/containers/account/SettingsCardSection';
import useSearchParamsEffect from '@proton/components/hooks/useSearchParamsEffect';
import { IcLink } from '@proton/icons/icons/IcLink';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { textToClipboard } from '@proton/shared/lib/helpers/browser';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import PostQuantumOptInModal from './PostQuantumOptInModal';
import { getPostQuantumResumeStages } from './postQuantumOptInState';
import { usePostQuantumOptInAvailability } from './usePostQuantumOptInAvailability';

const PostQuantumKeysOptInSection = () => {
    const [userSettings] = useUserSettings(); // loading state not needed since settings are prefetched in bootstrap
    const { loading, canOptIn, incompatibilityReason } = usePostQuantumOptInAvailability();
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
            {!isEnabled &&
                incompatibilityReason === 'outdatedSession' &&
                renderSection({
                    description: (
                        <>
                            {c('Info')
                                .t`Enabling post-quantum protection requires having updated ${BRAND_NAME} apps across all your devices. To get access, sign out of sessions on outdated apps, or update your apps. We recommend updating apps where possible. If you choose to sign out and turn on PQC, you will be locked out on that app/device until you upgrade your app.`}{' '}
                            <Href href={getKnowledgeBaseUrl('/mail-post-quantum-protection')}>
                                {c('Link').t`Learn more`}
                            </Href>
                        </>
                    ),
                    action: (
                        <ButtonLike as={SettingsLink} path="/security/sessions" shape="outline">
                            {c('Action').t`See where you’re signed in`}
                        </ButtonLike>
                    ),
                })}
            {!isEnabled &&
                incompatibilityReason === 'delegatedAccess' &&
                renderSection({
                    description: c('Info')
                        .t`Post-quantum protection can’t be enabled while an emergency access or data recovery is in progress.`,
                })}
            {!isEnabled &&
                incompatibilityReason === 'nonPrivateVisionaryAdmin' &&
                renderSection({
                    description: c('Info')
                        .t`Enabling post-quantum protection requires the Private user setting on your account. To get access, edit your user in user management and turn on Private user.`,
                    action: (
                        <ButtonLike as={SettingsLink} path="/users-addresses" shape="outline">
                            {c('Action').t`Manage users`}
                        </ButtonLike>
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
