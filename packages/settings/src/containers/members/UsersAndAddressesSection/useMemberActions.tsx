import { useMemo, useState } from 'react';

import { c, msgid } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useCustomDomains } from '@proton/account/domains/hooks';
import {
    attachMemberSSO,
    deleteMember,
    detachMemberSSO,
    disableMember,
    enableMember,
} from '@proton/account/members/actions';
import { useMemberAddressRules, useMemberCapabilities } from '@proton/account/members/hooks';
import { MemberUnprivatizationMode, getMemberUnprivatizationMode } from '@proton/account/members/memberUnprivatization';
import { useMemberAddresses } from '@proton/account/members/useMemberAddresses';
import { useMemberRoles } from '@proton/account/members/useMemberRoles';
import { getDomainError } from '@proton/account/members/validateAddUser';
import { useOrganization } from '@proton/account/organization/hooks';
import { useOrganizationKeyInfo } from '@proton/account/organizationKey/hooks';
import { accessMemberThunk } from '@proton/account/organizationKey/memberAccessAction';
import { useProtonDomains } from '@proton/account/protonDomains/hooks';
import { getSSODomainsSet } from '@proton/account/samlSSO/helper';
import { useSamlSSO } from '@proton/account/samlSSO/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useSilentApi } from '@proton/app-context/useSilentApi';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { useAccountSpotlights } from '@proton/components/containers/account/spotlights/AccountSpotlightsProvider';
import { isB2bPlanSupportingScribe } from '@proton/components/helpers/assistant';
import useAssistantFeatureEnabled from '@proton/components/hooks/assistant/useAssistantFeatureEnabled';
import { useErrorWrapper } from '@proton/components/hooks/useErrorHandler';
import CreateMissingKeysAddressModal from '@proton/mail-settings/addresses/missingKeys/CreateMissingKeysAddressModal';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { revokeSessions } from '@proton/shared/lib/api/memberSessions';
import { resendUnprivatizationLink } from '@proton/shared/lib/api/members';
import {
    APPS,
    type APP_NAMES,
    MEMBER_TYPE,
    ORGANIZATION_FLAGS,
    ORGANIZATION_STATE,
} from '@proton/shared/lib/constants';
import { hasBit } from '@proton/shared/lib/helpers/bitset';
import { hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import { type EnhancedMember, MEMBER_STATE, type Member } from '@proton/shared/lib/interfaces/Member';
import { useFlag } from '@proton/unleash/useFlag';

import { useAddAddressModal } from '../../addresses/useAddAddressModal';
import AttachSSOMemberPrompt from '../AttachSSOMemberPrompt';
import ChangeMemberPasswordModal from '../ChangeMemberPasswordModal';
import ChangeSSOEmailModal from '../ChangeSSOEmailModal';
import InviteUserCreateSubUserModal from '../InviteUserCreateSubUserModal';
import LoginMemberModal from '../LoginMemberModal';
import ResendInvitePrompt from '../ResendInvitePrompt';
import SubUserCreateModal from '../SubUserCreateModal';
import SubUserDeleteModal from '../SubUserDeleteModal';
import SubUserEditModal from '../SubUserEditModal';
import UserInviteOrEditModal from '../UserInviteOrEditModal';
import UserRemoveModal from '../UserRemoveModal';
import { canConfigureLumoSeats } from './canConfigureLumoSeats';
import { useMemberRoleAssignmentRetry } from './useMemberRoleAssignmentRetry';

export const useMemberActions = ({
    app,
    members,
    loadingMembers,
    syncMembers,
}: {
    app: APP_NAMES;
    members: EnhancedMember[] | undefined;
    loadingMembers: boolean;
    syncMembers: () => void;
}) => {
    const { value: memberAddressesMap, retry } = useMemberAddresses({ members, partial: true });
    const { value: memberRolesMap, requiresOrgKeyPromotionMap } = useMemberRoles({ members });
    const { pausedMembers, resumingMemberID, handleRetryMemberRoleAssignment, handleToggleRoleAssignments } =
        useMemberRoleAssignmentRetry();
    const api = useSilentApi();
    const dispatch = useDispatch();
    const [userPermission] = useUserPermissions();
    const { permissions } = userPermission;

    const {
        passOnboardingSpotlights: { setupOrgSpotlight },
    } = useAccountSpotlights();

    const [allSubscriptions, loadingSubscriptions] = useAllSubscriptions();
    const [organization, loadingOrganization] = useOrganization();
    const [customDomains, loadingCustomDomains] = useCustomDomains();
    const [, loadingAddresses] = useAddresses();
    const [user, loadingUser] = useUser();
    const { organizationKeyInfo } = useOrganizationKeyInfo();
    const [samlSSO] = useSamlSSO();
    const accessToAssistant = useAssistantFeatureEnabled();
    const [, loadingProtonDomains] = useProtonDomains();
    const ssoDomainsSet = useMemo(() => {
        return getSSODomainsSet({ domains: customDomains, ssoConfigs: samlSSO?.configs });
    }, [customDomains, samlSSO?.configs]);

    const wrapError = useErrorWrapper();
    const { createNotification } = useNotifications();

    const [tmpMemberID, setTmpMemberID] = useState<string | null>(null);
    const cleanOption = {
        onExit: () => setTmpMemberID(null),
    };
    const isSubsidiaryOrg = !!organization?.IsSubsidiary;
    const isMSPStorageOptionEnabled = useFlag('MSPStorageOptionEnabled');
    const [
        {
            hasExternalMemberCapableB2BPlan,
            planSupportsMemberStorage,
            allowVpnAccessConfiguration,
            allowPrivateMemberConfiguration,
            lumoIncludedForEveryMember,
            isFamilyGroup: isOrgAFamilyPlan,
            maxInvitations,
            canInviteProtonUsers,
        },
        loadingCapabilities,
    ] = useMemberCapabilities();
    const [{ verifiedMailDomains, hasMaxAddresses, useEmail, showAddressesSection, showAddAddress }] =
        useMemberAddressRules();
    const allowStorageConfiguration = planSupportsMemberStorage && (!isSubsidiaryOrg || isMSPStorageOptionEnabled);
    // The features column shows per-member storage (and VPN connections), so it follows the same rule.
    const showFeaturesColumn = planSupportsMemberStorage;
    // Allow to display a toggle in the UI
    const allowAIAssistantConfiguration = accessToAssistant.enabled && isB2bPlanSupportingScribe(organization, user);
    // Allow to update seats (this should be done automatically for visionary, family and duo plans)
    const allowAIAssistantUpdate = accessToAssistant.enabled;

    // Allow to display a toggle in the UI
    const allowLumoConfiguration =
        !isSubsidiaryOrg &&
        canConfigureLumoSeats({ maxLumo: organization?.MaxLumo ?? 0, subscriptions: allSubscriptions }) &&
        !lumoIncludedForEveryMember &&
        app !== APPS.PROTONVPN_SETTINGS &&
        app !== APPS.PROTONPASS;

    // Pass-only organizations (Pass Basic) can only invite users, so they confirm they own their email
    const invitationsOnly = hasBit(organization?.Flags, ORGANIZATION_FLAGS.PASS_ONLY);

    const showMultipleUserUploadButton = hasExternalMemberCapableB2BPlan;

    const { MaxAI = 0, UsedAI = 0, MaxLumo = 0, UsedLumo = 0 } = organization || {};
    const aiSeatsRemaining = MaxAI > UsedAI;
    const lumoSeatsRemaining = MaxLumo > UsedLumo;

    /**
     * No domain a new user's address could be created on. An unverified domain counts as none: the create modal
     * would open onto an empty domain list. Organizations whose users bring their own email, and those that invite
     * existing Proton users, need no domain. An admin who cannot read the domains gets an empty list, which says
     * nothing about the organization, so they are left as before. Not concluded while the domains are loading.
     */
    const hasNoVerifiedMailDomain =
        !loadingOrganization &&
        !loadingCustomDomains &&
        !useEmail &&
        !canInviteProtonUsers &&
        userPermission.canReadDomains &&
        verifiedMailDomains.length === 0;

    const disableAddUserButton =
        loadingSubscriptions ||
        loadingOrganization ||
        loadingCustomDomains ||
        permissions === null ||
        hasNoVerifiedMailDomain ||
        (organization?.UsedMembers || 0) >= (organization?.MaxMembers || 0);

    const hasReachedInvitationLimit = organization?.InvitationsRemaining === 0;
    const disableInviteUserButton =
        loadingSubscriptions || loadingOrganization || loadingCustomDomains || hasReachedInvitationLimit;

    const loadingAddAddresses = loadingOrganization || loadingCustomDomains || loadingMembers;
    const disableAddAddress =
        loadingAddAddresses || permissions === null || organization?.State === ORGANIZATION_STATE.DELINQUENT;

    const hasSetupActiveOrganizationWithKeys =
        organization?.State === ORGANIZATION_STATE.ACTIVE && hasOrganizationSetupWithKeys(organization);

    const loading =
        loadingSubscriptions ||
        loadingOrganization ||
        loadingCapabilities ||
        loadingCustomDomains ||
        loadingMembers ||
        loadingProtonDomains ||
        loadingUser ||
        loadingAddresses ||
        permissions === null;
    const {
        addAddress: handleAddAddress,
        modals: addAddressModals,
        isOpen: isAddAddressModalOpen,
    } = useAddAddressModal(members);
    const [subUserCreateModalProps, setSubUserCreateModalOpen, renderSubUserCreateModal] = useModalState();
    const [attachSSOPromptProps, setAttachSSOPrompt, renderAttachSSOPrompt] = useModalState(cleanOption);
    const [changeSSOEmailModalProps, setChangeSSOEmailModalOpen, renderChangeSSOEmailModal] =
        useModalState(cleanOption);
    const [resendInviteProps, setResendInviteModalOpen, renderResendInviteModal] = useModalState(cleanOption);
    const [subUserEditModalProps, setSubUserEditModalOpen, renderSubUserEditModal] = useModalState(cleanOption);
    const [loginMemberModalProps, setLoginMemberModalOpen, renderLoginMemberModal] = useModalState(cleanOption);
    const [changeMemberPasswordModalProps, setChangeMemberPasswordModalOpen, renderChangeMemberPasswordModal] =
        useModalState(cleanOption);
    const [subUserDeleteModalProps, setSubUserDeleteModalOpen, renderSubUserDeleteModal] = useModalState(cleanOption);
    const [userRemoveModalProps, setUserRemoveModalOpen, renderUserRemoveModal] = useModalState(cleanOption);
    const [userSetupModal, setUserSetupModal, renderUserSetupModal] = useModalState(cleanOption);
    const [inviteOrCreateUserModalProps, setInviteOrCreateUserModalOpen, renderInviteOrCreateUserModal] =
        useModalState(cleanOption);
    const [userInviteOrEditModalProps, setUserInviteOrEditModalOpen, renderUserInviteOrEditModal] =
        useModalState(cleanOption);

    const handleDeleteUserConfirm = wrapError(async (member: Member) => {
        await dispatch(deleteMember({ api, member }));
        await syncMembers();
        createNotification({ text: c('Success message').t`User deleted` });
    });

    const handleSetupUser = (member: EnhancedMember) => {
        setTmpMemberID(member.ID);
        retry([member]);
        setUserSetupModal(true);
    };

    const handleResendMagicLinkInvite = wrapError(async (member: EnhancedMember) => {
        await api(resendUnprivatizationLink(member.ID));
        await syncMembers();
        createNotification({ text: c('Success message').t`Invitation resent` });
    });

    const handleDeleteUser = (member: EnhancedMember) => {
        setTmpMemberID(member.ID);

        //  We can remove members if the user is a Proton member (excluding logged user)
        if (member.Type === MEMBER_TYPE.PROTON && !member.Self) {
            setUserRemoveModalOpen(true);
        } else {
            setSubUserDeleteModalOpen(true);
        }
    };

    const handleAttachSSO = wrapError(async (member: EnhancedMember) => {
        await dispatch(attachMemberSSO({ api, member }));
        const n = 1;
        createNotification({
            text: c('sso').ngettext(msgid`${n} user converted to SSO`, `${n} users converted to SSO`, n),
        });
        setTmpMemberID(member.ID);
        setAttachSSOPrompt(true);
    });

    const handleDetachSSO = wrapError(async (member: EnhancedMember) => {
        await dispatch(detachMemberSSO({ api, member }));
        const n = 1;
        createNotification({
            text: c('sso').ngettext(msgid`${n} user detached from SSO`, `${n} users detached from SSO`, n),
        });
    });

    const handleChangeSSOEmail = (member: EnhancedMember) => {
        setTmpMemberID(member.ID);
        setChangeSSOEmailModalOpen(true);
    };

    const handleRevokeUserSessions = wrapError(async (member: EnhancedMember) => {
        await api(revokeSessions(member.ID));
        await syncMembers();
        createNotification({ text: c('Success message').t`Sessions revoked` });
    });

    const handleInviteUser = () => {
        setUserInviteOrEditModalOpen(true);
    };

    const handleEditUser = (member: EnhancedMember) => {
        setTmpMemberID(member.ID);

        // We can open the invite modal if the user is a Proton member (excluding logged user)
        if (member.Type === MEMBER_TYPE.PROTON && !member.Self && member.State === MEMBER_STATE.STATUS_INVITED) {
            setUserInviteOrEditModalOpen(true);
        } else {
            setSubUserEditModalOpen(true);
        }
    };

    const handleAddUser = () => {
        // Visionary can either create a sub user or invite existing users
        if (canInviteProtonUsers) {
            setInviteOrCreateUserModalOpen(true);
            return;
        }

        if (!useEmail && !verifiedMailDomains.length) {
            createNotification({ text: getDomainError(), type: 'error' });
            return;
        }
        setSubUserCreateModalOpen(true);
    };

    const handleLoginUser = wrapError(async (member: EnhancedMember) => {
        setTmpMemberID(member.ID);
        await dispatch(accessMemberThunk({ member }));
        setLoginMemberModalOpen(true);
    });

    const handleUpdateMemberState = wrapError(async (member: EnhancedMember, status: MEMBER_STATE) => {
        const action = status === MEMBER_STATE.STATUS_DISABLED ? disableMember : enableMember;
        await dispatch(action({ api, member }));
        const text =
            status === MEMBER_STATE.STATUS_DISABLED
                ? c('Success message').t`User disabled`
                : c('Success message').t`User enabled`;
        await syncMembers();
        createNotification({ text });
    });

    const handleChangeMemberPassword = (member: EnhancedMember) => {
        setTmpMemberID(member.ID);
        setChangeMemberPasswordModalOpen(true);
    };

    const tmpMember = members?.find((member) => tmpMemberID === member.ID);

    const modals = (
        <>
            {renderUserSetupModal && (
                <CreateMissingKeysAddressModal
                    member={tmpMember}
                    addressesToGenerate={(() => {
                        if (!tmpMember) {
                            return [];
                        }
                        const addresses = memberAddressesMap[tmpMember.ID];
                        return (
                            addresses?.filter((address): address is Address => {
                                return 'HasKeys' in address && !address.HasKeys;
                            }) ?? []
                        );
                    })()}
                    {...userSetupModal}
                />
            )}
            {addAddressModals}
            {renderSubUserDeleteModal && (
                <SubUserDeleteModal
                    member={tmpMember}
                    onDelete={handleDeleteUserConfirm}
                    {...subUserDeleteModalProps}
                />
            )}
            {renderUserRemoveModal && (
                <UserRemoveModal member={tmpMember} organization={organization} {...userRemoveModalProps} />
            )}
            {renderSubUserCreateModal && (
                <SubUserCreateModal
                    organization={organization}
                    verifiedDomains={verifiedMailDomains}
                    app={app}
                    onSuccess={setupOrgSpotlight.close}
                    useEmail={useEmail}
                    optionalName={hasExternalMemberCapableB2BPlan}
                    members={members}
                    aiSeatsRemaining={aiSeatsRemaining}
                    lumoSeatsRemaining={lumoSeatsRemaining}
                    allowStorageConfiguration={allowStorageConfiguration}
                    allowVpnAccessConfiguration={allowVpnAccessConfiguration}
                    allowPrivateMemberConfiguration={allowPrivateMemberConfiguration}
                    allowAIAssistantConfiguration={allowAIAssistantConfiguration}
                    allowLumoConfiguration={allowLumoConfiguration}
                    invitationsOnly={invitationsOnly}
                    showMultipleUserUploadButton={showMultipleUserUploadButton}
                    disableStorageValidation={!allowStorageConfiguration}
                    disableDomainValidation={useEmail}
                    disableAddressValidation={hasExternalMemberCapableB2BPlan}
                    {...subUserCreateModalProps}
                />
            )}
            {renderResendInviteModal && tmpMember && (
                <ResendInvitePrompt
                    email={tmpMember.Unprivatization?.InvitationEmail || tmpMember.Name || ''}
                    onResend={() => handleResendMagicLinkInvite(tmpMember)}
                    {...resendInviteProps}
                />
            )}
            {renderSubUserEditModal && tmpMember && (
                <SubUserEditModal
                    member={tmpMember}
                    aiSeatsRemaining={aiSeatsRemaining}
                    lumoSeatsRemaining={lumoSeatsRemaining}
                    allowStorageConfiguration={allowStorageConfiguration}
                    allowVpnAccessConfiguration={allowVpnAccessConfiguration}
                    allowPrivateMemberConfiguration={allowPrivateMemberConfiguration}
                    allowAIAssistantConfiguration={allowAIAssistantConfiguration && !Boolean(tmpMember.SSO)}
                    allowLumoConfiguration={allowLumoConfiguration && !Boolean(tmpMember.SSO)}
                    showAddressesSection={(() => {
                        const unprivatization = getMemberUnprivatizationMode(tmpMember);
                        return (
                            showAddressesSection && unprivatization.mode !== MemberUnprivatizationMode.MagicLinkInvite
                        );
                    })()}
                    {...subUserEditModalProps}
                />
            )}
            {renderUserInviteOrEditModal && (
                <UserInviteOrEditModal
                    member={tmpMember}
                    organization={organization}
                    aiSeatsRemaining={aiSeatsRemaining}
                    lumoSeatsRemaining={lumoSeatsRemaining}
                    allowAIAssistantConfiguration={allowAIAssistantConfiguration && !Boolean(tmpMember?.SSO)}
                    allowAIAssistantUpdate={allowAIAssistantUpdate}
                    allowStorageConfiguration={allowStorageConfiguration}
                    allowVpnAccessConfiguration={allowVpnAccessConfiguration}
                    allowLumoConfiguration={allowLumoConfiguration && !Boolean(tmpMember?.SSO)}
                    {...userInviteOrEditModalProps}
                />
            )}
            {renderLoginMemberModal && tmpMember && (
                <LoginMemberModal app={app} member={tmpMember} {...loginMemberModalProps} />
            )}
            {renderChangeMemberPasswordModal && tmpMember && (
                <ChangeMemberPasswordModal member={tmpMember} {...changeMemberPasswordModalProps} />
            )}
            {renderAttachSSOPrompt && tmpMember && (
                <AttachSSOMemberPrompt member={tmpMember} {...attachSSOPromptProps} />
            )}
            {renderChangeSSOEmailModal && tmpMember && (
                <ChangeSSOEmailModal
                    member={tmpMember}
                    addresses={memberAddressesMap[tmpMember.ID]}
                    ssoDomainsSet={ssoDomainsSet}
                    {...changeSSOEmailModalProps}
                />
            )}
            {renderInviteOrCreateUserModal && (
                <InviteUserCreateSubUserModal
                    members={members}
                    organization={organization}
                    aiSeatsRemaining={aiSeatsRemaining}
                    lumoSeatsRemaining={lumoSeatsRemaining}
                    verifiedDomains={verifiedMailDomains}
                    allowAIAssistantConfiguration={allowAIAssistantConfiguration}
                    allowLumoConfiguration={allowLumoConfiguration}
                    onInviteUser={handleInviteUser}
                    app={app}
                    {...inviteOrCreateUserModalProps}
                />
            )}
        </>
    );

    const actions = {
        handleAddUser,
        handleEditUser,
        handleAddAddress,
        handleAttachSSO,
        handleDetachSSO,
        handleChangeSSOEmail,
        handleLoginUser,
        handleSetupUser,
        handleDeleteUser,
        handleChangeMemberPassword,
        handleUpdateMemberState,
        handleRevokeUserSessions,
        handleInviteUser,
        handleDeleteUserConfirm,
        handleResendMagicLinkInvite: (member: Member) => {
            setTmpMemberID(member.ID);
            setResendInviteModalOpen(true);
        },
        handleRetryMemberRoleAssignment,
        handleToggleRoleAssignments,
    };

    const meta = {
        showFeaturesColumn,
        allowStorageConfiguration,
        allowPrivateMemberConfiguration,
        isOrgAFamilyPlan,
        useEmail,
        hasExternalMemberCapableB2BPlan,
        disableAddUserButton,
        hasNoVerifiedMailDomain,
        showAddAddress,
        canInviteProtonUsers,
        disableInviteUserButton,
        disableAddAddress,
        hasSetupActiveOrganizationWithKeys,
        hasMaxAddresses,
        hasReachedInvitationLimit,
        maxInvitations,
        pausedMembers,
        resumingMemberID,
        isSubUserEditModalRendered: renderSubUserEditModal,
        loading,
        // Keep in sync with `modals`.
        hasOpenModal:
            renderUserSetupModal ||
            isAddAddressModalOpen ||
            renderSubUserDeleteModal ||
            renderUserRemoveModal ||
            renderSubUserCreateModal ||
            renderResendInviteModal ||
            renderSubUserEditModal ||
            renderUserInviteOrEditModal ||
            renderLoginMemberModal ||
            renderChangeMemberPasswordModal ||
            renderAttachSSOPrompt ||
            renderChangeSSOEmailModal ||
            renderInviteOrCreateUserModal,
    };

    const models = {
        memberAddressesMap,
        memberRolesMap,
        requiresOrgKeyPromotionMap,
        user,
        organization,
        organizationKeyInfo,
        ssoDomainsSet,
    };

    return {
        models,
        modals,
        actions,
        meta,
    };
};

export type UseUserMemberActions = ReturnType<typeof useMemberActions>;
