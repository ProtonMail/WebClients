import { c } from 'ttag';

import { useAccountSessions } from '@proton/account/accountSessions/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { SimpleDropdown } from '@proton/atoms/Dropdown/SimpleDropdown';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { hasInboxDesktopFeature } from '@proton/desktop/ipcHelpers';
import { getSessionDisplayData } from '@proton/shared/lib/authentication/sessionDisplay';
import {
    APPS,
    APP_UPSELL_REF_PATH,
    MAIL_APP_NAME,
    MAIL_UPSELL_PATHS,
    UPSELL_COMPONENT,
} from '@proton/shared/lib/constants';
import { getUpsellRef } from '@proton/shared/lib/helpers/ref';
import protonDesktop from '@proton/styles/assets/img/illustrations/proton-desktop.svg';

import useAuthentication from '../../../hooks/useAuthentication';
import AccountSessionsList from '../../heading/AccountSessionsList';
import { freeTrialUpgradeClick } from '../openExternalLink';
import useInboxFreeTrial from './useInboxFreeTrial';

const TrialAccountSwitcher = () => {
    const authentication = useAuthentication();
    const { hasList, state } = useAccountSessions();

    if (!hasList || authentication.mode !== 'sso' || !hasInboxDesktopFeature('MultiAccount')) {
        return null;
    }

    if (state.value.length === 2) {
        const { email, name, path } = getSessionDisplayData(state.value[1]);
        const account = email || name;
        return (
            <ButtonLike as="a" href={path} shape="ghost" color="norm" fullWidth className="mt-2">
                <span className="text-ellipsis">{c('Action to switch accounts').t`Switch to ${account}`}</span>
            </ButtonLike>
        );
    }

    return (
        <SimpleDropdown
            as={Button}
            shape="ghost"
            color="norm"
            fullWidth
            className="mt-2 justify-center"
            content={c('Action').t`Switch account`}
        >
            <AccountSessionsList sessions={state.value} />
        </SimpleDropdown>
    );
};

export const InboxDesktopFreeTrialOnboardingModal = ({ onClose, ...modalState }: ModalProps) => {
    const { startFreeTrial } = useInboxFreeTrial();

    const upsellRef = getUpsellRef({
        app: APP_UPSELL_REF_PATH.INBOX_DESKTOP_REF_PATH,
        component: UPSELL_COMPONENT.MODAL,
        feature: MAIL_UPSELL_PATHS.TRIAL_WELCOME,
    });

    const handleStartFreeTrial = () => {
        onClose?.();
        startFreeTrial();
    };

    return (
        <Modal size="small" {...modalState} data-testid="inbox-desktop-free-trial-modal">
            <ModalContent className="text-center mt-8 mb-4 flex gap-6 flex-column">
                <img src={protonDesktop} alt={c('Free trial desktop').t`${MAIL_APP_NAME} desktop app`} />
                <div>
                    <h1 className="text-bold mb-2 text-2xl">{c('Free trial desktop').t`Try the new desktop app`}</h1>
                    <p className="my-0">{c('Free trial desktop')
                        .t`Enjoy fast, secure, and distraction-free access to your inbox and calendar.`}</p>
                </div>
                <div>
                    <Button
                        color="norm"
                        size="large"
                        onClick={handleStartFreeTrial}
                        fullWidth
                        data-testid="inbox-desktop-start-free-trial-modal-button"
                    >{c('Free trial desktop').t`Start free trial`}</Button>
                    <div className="text-center flex flex-column color-weak text-sm gap-0.5 mt-4">
                        <p className="m-0">{c('Free trial desktop').t`14-day desktop app trial.`}</p>
                        <p className="m-0">{c('Free trial desktop').t`No credit card required.`}</p>
                    </div>
                    <TrialAccountSwitcher />
                </div>
            </ModalContent>
            <ModalFooter className="flex text-sm text-center mb-8 flex-column mt-0">
                <hr className="mb-4" />
                <p className="m-0 color-weak">{c('Free trial desktop')
                    .t`Get unlimited access with any ${MAIL_APP_NAME} plan.`}</p>
                <Button
                    color="norm"
                    shape="underline"
                    className="m-0 p-0 text-semibold"
                    onClick={() => freeTrialUpgradeClick(upsellRef, APPS.PROTONMAIL)}
                >{c('Free trial desktop').t`Upgrade now`}</Button>
            </ModalFooter>
        </Modal>
    );
};
