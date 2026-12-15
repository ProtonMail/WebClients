import type { ReactNode } from 'react';

import { c } from 'ttag';

import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Info from '@proton/components/components/link/Info';
import withPermissionGuard from '@proton/components/components/orgPermissions/withPermissionGuard';
import { SetupOrgSpotlight } from '@proton/components/containers/account/spotlights/passB2bOnboardingSpotlights/PassB2bOnboardingSpotlights';
import useCanClaimProtonSubdomain from '@proton/components/containers/organization/protonSubdomain/useCanClaimProtonSubdomain';
import { type APP_NAMES, BRAND_NAME } from '@proton/shared/lib/constants';

import SetUpDomainBanner from './SetUpDomainBanner';
import { getInvitationAcceptLimit, getInvitationLimit } from './helper';
import type { UseUserMemberActions } from './useMemberActions';

const GuardedAddUserButton = withPermissionGuard('account.user.create')(Button);

export const MembersTableHeader = ({
    app,
    searchInput,
    membersHook: { meta, actions },
}: {
    app: APP_NAMES;
    searchInput: ReactNode;
    membersHook: UseUserMemberActions;
}) => {
    const { isAvailable: canUseProtonSubdomain } = useCanClaimProtonSubdomain();
    const [{ permissions }] = useUserPermissions();

    const addUserButton = (
        <GuardedAddUserButton color="norm" disabled={meta.disableAddUserButton} onClick={actions.handleAddUser}>
            {c('Action').t`Add user`}
        </GuardedAddUserButton>
    );
    // A disabled button fires no pointer events, so the tooltip sits on a wrapper around it. An admin without the
    // permission already gets the guard's own tooltip, and no domain would let them add users anyway.
    const createUserButtonWithTooltip =
        meta.hasNoVerifiedMailDomain && permissions?.['account.user.create'] ? (
            <Tooltip
                title={
                    canUseProtonSubdomain
                        ? c('Info').t`Connect a custom domain or use a ${BRAND_NAME} subdomain to add users`
                        : c('Info').t`Connect a custom domain to add users`
                }
            >
                <span>{addUserButton}</span>
            </Tooltip>
        ) : (
            addUserButton
        );
    return (
        <>
            {meta.hasNoVerifiedMailDomain && <SetUpDomainBanner canUseProtonSubdomain={canUseProtonSubdomain} />}
            <div className="mb-4 flex items-start">
                <div className="mb-2 w-full lg:w-custom" style={{ '--lg-w-custom': '24em' }}>
                    {searchInput}
                </div>
                <div className="flex items-center mb-2 gap-2 ml-0 lg:ml-auto">
                    {!meta.showAddAddress && meta.hasSetupActiveOrganizationWithKeys && (
                        <SetupOrgSpotlight app={app}>{createUserButtonWithTooltip}</SetupOrgSpotlight>
                    )}
                    {meta.showAddAddress && (
                        <>
                            {meta.isOrgAFamilyPlan ? (
                                <GuardedAddUserButton
                                    color="norm"
                                    disabled={meta.disableInviteUserButton}
                                    onClick={actions.handleInviteUser}
                                >
                                    {c('Action').t`Invite user`}
                                </GuardedAddUserButton>
                            ) : (
                                createUserButtonWithTooltip
                            )}

                            {/* Only organizations with invitations (Duo, Family, Pass Family, Visionary) can invite existing Proton users */}
                            {meta.canInviteProtonUsers &&
                                (meta.hasReachedInvitationLimit ? (
                                    <Info className="color-danger" title={getInvitationLimit(meta.maxInvitations)} />
                                ) : (
                                    <Info title={getInvitationAcceptLimit(meta.maxInvitations)} />
                                ))}
                        </>
                    )}
                </div>
            </div>
        </>
    );
};
