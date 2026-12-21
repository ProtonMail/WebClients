import type { FC } from 'react';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import Checkbox from '@proton/components/components/input/Checkbox';
import { PASS_APP_NAME, PASS_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { UpsellRef } from '../../../constants';
import { selectVisibleNonTrashedSshKeyItems } from '../../../store/selectors/items';
import { selectIsPassEssentials, selectUserSshAgentAllowed } from '../../../store/selectors/user';
import type { Maybe } from '../../../types/utils';
import { SpotlightMessage } from '../../../types/worker/spotlight';
import { getErrorMessage } from '../../../utils/errors/get-error-message';
import { logger } from '../../../utils/logger';
import { usePassCore } from '../../Core/PassCoreProvider';
import { InfoButton } from '../../Layout/Button/InfoButton';
import { useSpotlightFor } from '../../Spotlight/WithSpotlight';
import { UpgradeButton } from '../../Upsell/UpgradeButton';
import { SettingsPanel } from '../SettingsPanel';
import { SSHAgentInstructionsModal } from './SSHAgentInstructionsModal';

type SSHModalState = { show: true; hideFooter: boolean } | { show: false };

const SshAgentDesktop: FC = () => {
    const { sshAgent } = usePassCore();
    const { createNotification } = useNotifications();
    const sshKeys = useSelector(selectVisibleNonTrashedSshKeyItems);
    const instructionsSpotlight = useSpotlightFor(SpotlightMessage.SSH_AGENT_INSTRUCTIONS);

    const [socketPath, setSocketPath] = useState<Maybe<string>>(undefined);
    const [modal, setModal] = useState<SSHModalState>({ show: false });
    const sshAgentAllowed = useSelector(selectUserSshAgentAllowed);

    const [loading, setLoading] = useState(false);
    const enabled = Boolean(socketPath);

    const updateSocketPath = async () => setSocketPath((await window.ctxBridge?.sshAgent.getStatus())?.socketPath);

    const handleSshAgentToggle = async () => {
        setLoading(true);
        try {
            if (enabled) {
                await sshAgent?.destroy();
                setSocketPath(undefined);
                createNotification({ text: c('Success').t`SSH agent successfully stopped` });
            } else {
                await sshAgent?.start();
                await sshAgent?.sync();
                await updateSocketPath();

                createNotification({ text: c('Success').t`SSH agent successfully started` });
                if (instructionsSpotlight.open) setModal({ show: true, hideFooter: false });
            }
        } catch (error) {
            logger.error(`[SSH agent] Could not toggle`, error);
            const errorMessage = getErrorMessage(error);
            createNotification({
                type: 'error',
                text: enabled
                    ? c('Error').t`Failed to stop SSH agent: ${errorMessage}`
                    : c('Error').t`Failed to start SSH agent: ${errorMessage}`,
            });
        } finally {
            setLoading(false);
        }
    };

    const handleModalCancel = async () => {
        setModal({ show: false });
        await sshAgent?.destroy();
        setSocketPath(undefined);
    };

    const handleModalClose = () => setModal({ show: false });

    const handleModalDone = (dontShowAgain?: boolean) => {
        handleModalClose();
        if (dontShowAgain) instructionsSpotlight.close();
    };

    const handleInfoClick = () => setModal({ show: true, hideFooter: true });

    useEffect(() => {
        void updateSocketPath();
    }, []);

    return (
        <SettingsPanel
            title={c('Title').t`SSH Agent`}
            {...(!sshAgentAllowed
                ? {
                      contentClassname: 'opacity-50 py-4',
                      actions: [
                          <UpgradeButton upsellRef={UpsellRef.SSH_AGENT} inline className="text-sm" key="upgrade" />,
                      ],
                      subTitle: c('Warning').t`SSH agent requires using SSH keys, which is not available in your plan.`,
                  }
                : {})}
        >
            <div className="flex flex-column gap-2">
                <div className="flex items-start items-center gap-2">
                    <Checkbox
                        id="ssh-agent-checkbox"
                        checked={enabled}
                        onChange={handleSshAgentToggle}
                        loading={loading}
                        // Free plan should never have this enabled in the first place, but still
                        // allow user to disable (e.g after downgrade)
                        disabled={!sshAgentAllowed && !enabled}
                    />
                    <div className="flex-1">
                        <div className="flex items-center gap-1">
                            <label htmlFor="ssh-agent-checkbox" className="cursor-pointer">
                                {c('Label').t`Use ${PASS_APP_NAME} as SSH agent`}
                            </label>
                            <InfoButton onClick={handleInfoClick} />
                        </div>
                        <span className="block color-weak text-sm">
                            {c('Info').t`${PASS_APP_NAME} will use the SSH keys saved in your vaults.`}
                        </span>
                    </div>
                </div>
                {sshKeys.length === 0 && (
                    <div className="text-sm color-weak">
                        {c('Info')
                            .t`No SSH keys found in ${PASS_SHORT_APP_NAME}. Create SSH key items to use with the agent.`}
                    </div>
                )}
                {modal.show && (
                    <SSHAgentInstructionsModal
                        socketPath={socketPath}
                        onClose={handleModalClose}
                        onCancel={handleModalCancel}
                        onDone={handleModalDone}
                        hideFooter={modal.hideFooter}
                    />
                )}
            </div>
        </SettingsPanel>
    );
};

export const SshAgent: FC = () => {
    const isPassEssentials = useSelector(selectIsPassEssentials);
    if (!DESKTOP_BUILD || isPassEssentials) return null;
    return <SshAgentDesktop />;
};
