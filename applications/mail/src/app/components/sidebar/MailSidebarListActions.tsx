import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import SidebarListItemHeaderLink from '@proton/components/components/sidebar/SidebarListItemHeaderLink';
import LabelsUpsellModal from '@proton/components/components/upsell/modals/LabelsUpsellModal';
import { useIsNgc } from '@proton/components/hooks/useIsNgc';
import { IcCogWheel } from '@proton/icons/icons/IcCogWheel';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import { APPS, MAIL_UPSELL_PATHS } from '@proton/shared/lib/constants';
import { hasReachedFolderLimit, hasReachedLabelLimit } from '@proton/shared/lib/helpers/folder';
import type { Folder } from '@proton/shared/lib/interfaces/Folder';
import type { Label } from '@proton/shared/lib/interfaces/Label';
import clsx from '@proton/utils/clsx';

import { useLabelActionsContext } from './EditLabelContext';

interface LabelsProps {
    type: 'label';
    items: Label[];
}

interface FoldersProps {
    type: 'folder';
    items: Folder[];
}

type Props = LabelsProps | FoldersProps;

const MailSidebarListActions = ({ type, items }: Props) => {
    const [user] = useUser();
    const isNgc = useIsNgc();
    const { createLabel } = useLabelActionsContext();

    const [upsellModalProps, handleUpsellModalDisplay, renderUpsellModal] = useModalState();

    const handleCreate = () => {
        const canCreate = type === 'folder' ? !hasReachedFolderLimit(user, items) : !hasReachedLabelLimit(user, items);

        if (canCreate) {
            createLabel(type);
        } else {
            handleUpsellModalDisplay(true);
        }
    };

    return (
        <div className={clsx('flex items-center', isNgc && 'pl-0.5 gap-1')}>
            <Tooltip title={type === 'label' ? c('Action').t`Create a new label` : c('Action').t`Create a new folder`}>
                <button
                    type="button"
                    className="flex navigation-link-header-group-control shrink-0"
                    onClick={handleCreate}
                    data-testid={type === 'label' ? 'navigation-link:add-label' : 'navigation-link:add-folder'}
                >
                    <IcPlus
                        alt={type === 'label' ? c('Action').t`Create a new label` : c('Action').t`Create a new folder`}
                    />
                </button>
            </Tooltip>
            <Tooltip title={type === 'label' ? c('Info').t`Manage your labels` : c('Info').t`Manage your folders`}>
                <SidebarListItemHeaderLink
                    to="/mail/folders-labels"
                    toApp={APPS.PROTONACCOUNT}
                    icon={IcCogWheel}
                    alt={type === 'label' ? c('Info').t`Manage your labels` : c('Link').t`Manage your folders`}
                    target="_self"
                    data-testid="navigation-link:labels-settings"
                />
            </Tooltip>
            {renderUpsellModal && (
                <LabelsUpsellModal
                    modalProps={upsellModalProps}
                    feature={
                        type === 'label' ? MAIL_UPSELL_PATHS.UNLIMITED_LABELS : MAIL_UPSELL_PATHS.UNLIMITED_FOLDERS
                    }
                />
            )}
        </div>
    );
};

export default MailSidebarListActions;
