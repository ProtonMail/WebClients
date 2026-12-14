import { type FC, useState } from 'react';

import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Info from '@proton/components/components/link/Info';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcCircleSlash } from '@proton/icons/icons/IcCircleSlash';
import { IcClock } from '@proton/icons/icons/IcClock';
import { IcEye } from '@proton/icons/icons/IcEye';
import { IcEyeSlash } from '@proton/icons/icons/IcEyeSlash';
import { IcShieldHalfFilled } from '@proton/icons/icons/IcShieldHalfFilled';
import clsx from '@proton/utils/clsx';

import { useConfirm } from '../../../hooks/useConfirm';
import { useFeatureFlag } from '../../../hooks/useFeatureFlag';
import { useActionRequest } from '../../../hooks/useRequest';
import type { AccessDTO } from '../../../lib/access/types';
import { AccessTarget } from '../../../lib/access/types';
import { shareEditMemberAccessIntent, shareRemoveMemberAccessIntent } from '../../../store/actions/creators/access';
import { vaultTransferOwnerIntent } from '../../../store/actions/creators/vault';
import { PassFeature } from '../../../types/api/features';
import { ShareRole } from '../../../types/data/shares';
import type { MaybeNull } from '../../../types/utils';
import { epochToDate, epochToRemainingDuration } from '../../../utils/time/format';
import { ConfirmationModal } from '../../Confirmation/ConfirmationModal';
import { useMaybeGroup } from '../../Groups/GroupsProvider';
import { MaybeGroupName } from '../../Groups/MaybeGroupName';
import { DropdownMenuButton } from '../../Layout/Dropdown/DropdownMenuButton';
import { QuickActionsDropdown } from '../../Layout/Dropdown/QuickActionsDropdown';
import { MaybeTooltip } from '../../Layout/Tooltip/MaybeTooltip';
import { ButtonIfNeeded } from '../../Utils/ButtonIfNeeded';
import { type InviteLabels, useInviteLabels } from '../useInviteLabels';
import { ShareMemberAvatar } from './ShareMemberAvatar';
import { ShareMemberExpirationModal } from './ShareMemberExpirationModal';
import { getShareRoleDefinition } from './ShareRoleOptions';

type Props = AccessDTO & {
    /** Hidden passwords only apply to vaults and login items */
    canHideSensitiveContent: boolean;
    canManage: boolean;
    canTransfer: boolean;
    className?: string;
    email: string;
    expireTime: MaybeNull<number>;
    hideSensitiveContent: boolean;
    isGroupShare: boolean;
    isManagerThroughGroup: boolean;
    me: boolean;
    owner: boolean;
    role: ShareRole;
    userShareId: string;
};

const getDefinition = (owner: boolean, target: AccessTarget, role: ShareRole, labels: InviteLabels) =>
    owner
        ? {
              title: c('Info').t`Owner`,
              description:
                  target === AccessTarget.Vault
                      ? c('Info').t`Can grant and revoke access to this vault, and delete it.`
                      : c('Info').t`Can grant and revoke access to this item, and delete it.`,
          }
        : getShareRoleDefinition(target, labels)[role];

export const ShareMember: FC<Props> = ({
    canHideSensitiveContent,
    canManage,
    canTransfer,
    className,
    email,
    expireTime,
    hideSensitiveContent,
    isGroupShare,
    isManagerThroughGroup,
    itemId,
    me,
    owner,
    role,
    shareId,
    target,
    userShareId,
}) => {
    const { maybeGroupProps, isMember, onShowMembers } = useMaybeGroup(email);

    // TODO: Remove this in IDTEAM-4660
    const labels = useInviteLabels();
    const { title, description } = getDefinition(owner, target, role, labels);
    const expiresIn = expireTime
        ? epochToRemainingDuration(expireTime, { format: (remaining) => c('Info').t`Expires in ${remaining}` })
        : null;
    const expirationDate = expireTime ? epochToDate(expireTime) : null;
    const expirationEnabled = useFeatureFlag(PassFeature.Pass__V1_44__ShareWithExpiration);
    const hiddenPasswordEnabled = useFeatureFlag(PassFeature.Pass__V1_44__ShareWithHiddenPassword);
    const canToggleSensitiveContent = hiddenPasswordEnabled && canHideSensitiveContent && role === ShareRole.READ;
    const passwordHidden = canManage && canToggleSensitiveContent && hideSensitiveContent;
    const [editingExpiration, setEditingExpiration] = useState(false);

    const removeAccess = useActionRequest(shareRemoveMemberAccessIntent);
    const editRole = useActionRequest(shareEditMemberAccessIntent);
    const transferOwner = useActionRequest(vaultTransferOwnerIntent);
    const transfer = useConfirm(transferOwner.dispatch);

    const remove = () =>
        removeAccess.dispatch({
            shareId,
            itemId,
            target,
            userShareId,
        });

    const edit = (shareRoleId: ShareRole) =>
        editRole.dispatch({
            shareId,
            itemId,
            target,
            userShareId,
            shareRoleId,
        });

    const editExpiration = (expireTime: MaybeNull<number>) => {
        setEditingExpiration(false);
        editRole.dispatch({ shareId, itemId, target, userShareId, expireTime });
    };

    const editHideSensitiveContent = (hideSensitiveContent: boolean) =>
        editRole.dispatch({ shareId, itemId, target, userShareId, hideSensitiveContent });

    /** This block deals with a complex scenario: we want to prevent a user
     * having manager access to a share through a group to remove their own access.
     * First we only consider group shares members and we receive from above the flag
     * that defined that we see this share from a group shares.
     * Then we only care about manager members and finally we check we're in the
     * group corresponding to the access */
    const dontShowGroupActions = (() => {
        if (!isGroupShare) return false;
        if (!isManagerThroughGroup) return false;
        if (role !== ShareRole.MANAGER) return false;
        if (!isMember) return false;
        return true;
    })();
    const showActions = canManage && !me && !owner && !dontShowGroupActions;
    const loading = transferOwner.loading || removeAccess.loading || editRole.loading;
    const showTransfer = !isGroupShare && canTransfer && role === ShareRole.MANAGER;

    return (
        <div
            className={clsx('flex flex-nowrap items-center border border-weak rounded-xl px-4 py-3 w-full', className)}
        >
            <ButtonIfNeeded onClick={onShowMembers}>
                <ShareMemberAvatar email={email} isGroup={isGroupShare} loading={loading} />
            </ButtonIfNeeded>

            <div className="flex-1">
                <div className="flex flex-nowrap flex-1 items-center gap-2">
                    {isGroupShare ? (
                        <ButtonIfNeeded onClick={onShowMembers}>
                            <MaybeGroupName {...maybeGroupProps} />
                        </ButtonIfNeeded>
                    ) : (
                        <>
                            <Tooltip openDelay={100} originalPlacement="bottom-start" title={email}>
                                <MaybeGroupName {...maybeGroupProps} />
                            </Tooltip>
                            {me && <span className="color-primary text-sm">({c('Info').t`me`})</span>}
                        </>
                    )}
                </div>

                <div className="flex items-center gap-1">
                    <span className="color-weak text-sm">
                        {title}
                        {canManage && expiresIn && ` • ${expiresIn}`}
                    </span>
                    {passwordHidden && (
                        <span className="flex items-center gap-1 color-weak text-sm">
                            {'•'}
                            <MaybeTooltip active title={c('Info').t`Passwords hidden`}>
                                <IcEyeSlash size={3.5} className="shrink-0" alt={c('Info').t`Passwords hidden`} />
                            </MaybeTooltip>
                        </span>
                    )}
                    <Info title={description} className="color-weak" questionMark />
                </div>

                {me && expirationDate && (
                    <span className="block color-weak text-sm">
                        {c('Info').t`Your access will be removed on ${expirationDate}`}
                    </span>
                )}
            </div>

            {showActions && (
                <QuickActionsDropdown color="weak" shape="ghost">
                    <DropdownMenuButton
                        label={c('Action').t`Make viewer`}
                        icon={role === ShareRole.READ ? IcCheckmark : undefined}
                        onClick={() => edit(ShareRole.READ)}
                        disabled={editRole.loading}
                        className={role !== ShareRole.READ ? 'pl-10' : ''}
                    />
                    <DropdownMenuButton
                        label={c('Action').t`Make editor`}
                        icon={role === ShareRole.WRITE ? IcCheckmark : undefined}
                        onClick={() => edit(ShareRole.WRITE)}
                        disabled={editRole.loading}
                        className={role !== ShareRole.WRITE ? 'pl-10' : ''}
                    />
                    <DropdownMenuButton
                        label={labels.singleAction}
                        icon={role === ShareRole.MANAGER ? IcCheckmark : undefined}
                        onClick={() => edit(ShareRole.MANAGER)}
                        disabled={editRole.loading}
                        className={role !== ShareRole.MANAGER ? 'pl-10' : ''}
                    />
                    {expirationEnabled && role !== ShareRole.MANAGER && (
                        <DropdownMenuButton
                            label={c('Action').t`Set expiration`}
                            icon={IcClock}
                            onClick={() => setEditingExpiration(true)}
                            disabled={editRole.loading}
                        />
                    )}
                    {canToggleSensitiveContent && (
                        <DropdownMenuButton
                            label={hideSensitiveContent ? c('Action').t`Show passwords` : c('Action').t`Hide passwords`}
                            icon={hideSensitiveContent ? IcEye : IcEyeSlash}
                            onClick={() => editHideSensitiveContent(!hideSensitiveContent)}
                            disabled={editRole.loading}
                        />
                    )}
                    {showTransfer && (
                        <DropdownMenuButton
                            label={c('Action').t`Transfer ownership`}
                            icon={IcShieldHalfFilled}
                            onClick={() => transfer.prompt({ shareId, userShareId })}
                        />
                    )}
                    <DropdownMenuButton
                        label={c('Action').t`Remove access`}
                        icon={IcCircleSlash}
                        danger
                        onClick={remove}
                    />
                </QuickActionsDropdown>
            )}

            {editingExpiration && (
                <ShareMemberExpirationModal
                    disabled={editRole.loading}
                    email={email}
                    expireTime={expireTime}
                    onChange={editExpiration}
                    onClose={() => setEditingExpiration(false)}
                />
            )}

            <ConfirmationModal
                title={c('Title').t`Transfer ownership`}
                open={transfer.pending}
                onClose={transfer.cancel}
                onSubmit={transfer.confirm}
                submitText={c('Action').t`Confirm`}
                alertText={c('Warning').t`Transfer ownership of this vault to ${email}?`}
            />
        </div>
    );
};
