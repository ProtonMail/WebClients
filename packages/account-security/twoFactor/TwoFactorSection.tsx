import { useState } from 'react';

import { c, msgid } from 'ttag';

import { selectAvailableRecoveryMethods } from '@proton/account/recovery/sessionRecoverySelectors';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGrid, DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Href } from '@proton/atoms/Href/Href';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { useModalState } from '@proton/atoms/Modal/useModalState';
import { Table } from '@proton/atoms/Table/Table';
import { TableBody } from '@proton/atoms/Table/TableBody';
import { TableCell } from '@proton/atoms/Table/TableCell';
import { TableRow } from '@proton/atoms/Table/TableRow';
import { SettingsCardSection } from '@proton/components/containers/account/SettingsCardSection';
import { SettingsIconRow } from '@proton/components/containers/account/SettingsIconRow';
import { SettingsToggleRow } from '@proton/components/containers/account/SettingsToggleRow';
import { getSettingsCardTableProps } from '@proton/components/containers/account/getSettingsCardTableProps';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { IcExclamationTriangleFilled } from '@proton/icons/icons/IcExclamationTriangleFilled';
import { IcLock } from '@proton/icons/icons/IcLock';
import { IcPen } from '@proton/icons/icons/IcPen';
import { IcPinCode } from '@proton/icons/icons/IcPinCode';
import { IcSecurityKey } from '@proton/icons/icons/IcSecurityKey';
import { IcTrash } from '@proton/icons/icons/IcTrash';
import { useDispatch, useSelector } from '@proton/redux-shared-store/sharedProvider';
import { getHasFIDO2Support } from '@proton/shared/lib/authentication/twoFactor';
import { APPS, BRAND_NAME } from '@proton/shared/lib/constants';
import { hasBit } from '@proton/shared/lib/helpers/bitset';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import { FIDO2_CREDENTIALS_PIN_VALUE } from '@proton/shared/lib/interfaces/UserSettings';
import { getHasFIDO2SettingEnabled, getHasTOTPSettingEnabled } from '@proton/shared/lib/settings/twoFactor';
import { getHasWebAuthnSupport } from '@proton/shared/lib/webauthn/helper';
import { getId } from '@proton/shared/lib/webauthn/id';
import { Fido2CredentialFlags } from '@proton/shared/lib/webauthn/interface';

import AuthenticatorPromotionBanner from '../authenticatorPromotion/AuthenticatorPromotionBanner';
import AddSecurityKeyModal from '../fido/AddSecurityKeyModal';
import EditSecurityKeyModal from '../fido/EditSecurityKeyModal';
import RemoveSecurityKeyModal from '../fido/RemoveSecurityKeyModal';
import { maxReliableSecurityKeyLength } from '../fido/constants';
import { setSecurityKeyRequirePinFlag } from '../fido/setSecurityKeyRequirePinFlag';
import DisableTOTPModal from '../totp/DisableTOTPModal';
import EnableTOTPModal from '../totp/EnableTOTPModal';
import { getSecurityKeySigningWarning } from '../totp/getSecurityKeySigningWarning';
import LostTwoFAModal from './LostTwoFAModal';

const defaultTmpRemove = { keys: [], type: 'all' as const };

interface Props {
    /** The level of each method's heading: h3 inside a page section titled with an h2, h2 on its own page */
    headingLevel?: 2 | 3;
}

/**
 * Two-factor authentication: the description, then each method in its own group. The page or section around it
 * gives the title (Security › Two-factor authentication, Account and password, VPN settings)
 */
const TwoFactorSection = ({ headingLevel = 3 }: Props) => {
    const dispatch = useDispatch();
    const { APP_NAME } = useConfig();
    const [userSettings] = useUserSettings();
    const { createNotification } = useNotifications();
    const handleError = useErrorHandler();
    const [loading, withLoading] = useLoading();
    const [enableTOTPModal, setEnableTOTPModalOpen, renderEnableTOTPModal] = useModalState();
    const [disableTOTPModal, setDisableTOTPModalOpen, renderDisableTOTPModal] = useModalState();
    const [addSecurityKeyModal, setAddSecurityKeyModal, renderAddSecurityKeyModal] = useModalState();
    const [removeSecurityKeyModal, setRemoveSecurityKeyModal, renderRemoveSecurityKeyModal] = useModalState();
    const [editSecurityKeyModal, setEditSecurityKeyModal, renderEditSecurityKeyModal] = useModalState();
    const [lostTwoFAModal, setLostTwoFAModal, renderLostTwoFAModal] = useModalState();
    const { availableRecoveryMethods, hasRecoveryMethod } = useSelector(selectAvailableRecoveryMethods);
    const [tmpRemove, setTmpRemove] = useState<{ keys: { name: string; id: string }[]; type: 'all' | 'single' }>(
        defaultTmpRemove
    );
    const [tmpEdit, setTmpEdit] = useState<{ name: string; id: string } | undefined>(undefined);

    const hasTOTPEnabled = getHasTOTPSettingEnabled(userSettings);
    const hasFIDO2Enabled = getHasFIDO2SettingEnabled(userSettings);

    const registeredKeys = userSettings['2FA']?.RegisteredKeys || [];
    // shortcut: falls back to the previous limit while the API doesn't return one
    const maxSecurityKeyLength = userSettings['2FA']?.MaxRegisteredKeys || 4;

    const handleChangeTOTP = () => {
        if (hasTOTPEnabled) {
            setDisableTOTPModalOpen(true);
        } else {
            setEnableTOTPModalOpen(true);
        }
    };

    const handleChangeKey = () => {
        const keys = registeredKeys.map((RegisteredKey) => ({ id: getId(RegisteredKey), name: RegisteredKey.Name }));
        if (hasFIDO2Enabled && keys.length) {
            setTmpRemove({ keys, type: 'all' });
            setRemoveSecurityKeyModal(true);
            return;
        }
        setAddSecurityKeyModal(true);
    };

    const handleSecurityKeyRequirePinToggle = async (value: boolean) => {
        try {
            await dispatch(setSecurityKeyRequirePinFlag(value));

            createNotification({
                type: 'info',
                text: value
                    ? c('fido2: Info').t`PIN requirement for security keys enabled`
                    : c('fido2: Info').t`PIN requirement for security keys disabled`,
            });
        } catch (e) {
            handleError(e);
        }
    };

    const twoFactorAuthLink =
        APP_NAME === APPS.PROTONVPN_SETTINGS
            ? 'https://protonvpn.com/support/two-factor-authentication'
            : getKnowledgeBaseUrl('/two-factor-authentication-2fa');

    const hasSecurityKeySupport =
        getHasWebAuthnSupport() && getHasFIDO2Support({ appName: APP_NAME, hostname: location.hostname });

    const description = (
        <>
            {c('Info')
                .jt`Add another layer of security to your account. You’ll need to verify yourself with 2FA every time you sign in.`}{' '}
            <Href href={twoFactorAuthLink}>{c('Info').t`Learn more`}</Href>
        </>
    );

    const authenticatorRow = (
        <SettingsIconRow icon={<IcPinCode size={6} className="color-weak" />}>
            <SettingsToggleRow
                id="twoFactorToggle"
                label={
                    <>
                        <SettingsToggleRow.Label>{c('Label').t`Authenticator app`}</SettingsToggleRow.Label>
                        <SettingsToggleRow.Description>
                            {c('Info').t`Enter a time-based one-time password from an app`}
                        </SettingsToggleRow.Description>
                    </>
                }
                toggle={<SettingsToggleRow.Toggle checked={hasTOTPEnabled} onChange={handleChangeTOTP} />}
            />
        </SettingsIconRow>
    );

    const securityKeyRow = (
        <SettingsIconRow icon={<IcSecurityKey size={6} className="color-weak" />}>
            <SettingsToggleRow
                id="twoFactorKeyToggle"
                label={
                    <>
                        <SettingsToggleRow.Label>{c('fido2: Info').t`Security key`}</SettingsToggleRow.Label>
                        <SettingsToggleRow.Description>
                            {c('fido2: Info').t`Use a physical U2F or FIDO2 key`}
                        </SettingsToggleRow.Description>
                    </>
                }
                toggle={<SettingsToggleRow.Toggle checked={hasFIDO2Enabled} onChange={handleChangeKey} />}
            />
        </SettingsIconRow>
    );

    const requirePinRow = (
        <SettingsIconRow icon={<IcLock size={6} className="color-weak" />}>
            <SettingsToggleRow
                id="requireSecurityKey"
                label={
                    <>
                        <SettingsToggleRow.Label>{c('fido2: Info')
                            .t`Require PIN for security key`}</SettingsToggleRow.Label>
                        <SettingsToggleRow.Description>
                            {c('fido2: Info')
                                .t`Enter your PIN each time you use your security key with ${BRAND_NAME}, when the key supports it. This only applies to keys that have a PIN set up.`}
                        </SettingsToggleRow.Description>
                    </>
                }
                toggle={
                    <SettingsToggleRow.Toggle
                        loading={loading}
                        checked={userSettings.Flags.Fido2CredentialsPinOptIn === FIDO2_CREDENTIALS_PIN_VALUE.ENABLED}
                        onChange={({ target: { checked } }) => withLoading(handleSecurityKeyRequirePinToggle(checked))}
                    />
                }
            />
        </SettingsIconRow>
    );

    const lostAccessLink =
        (hasTOTPEnabled || hasFIDO2Enabled) && hasRecoveryMethod ? (
            <InlineLinkButton onClick={() => setLostTwoFAModal(true)}>
                {c('Action').t`Lost access to your 2FA device?`}
            </InlineLinkButton>
        ) : null;

    const modals = (
        <>
            {renderEnableTOTPModal && <EnableTOTPModal {...enableTOTPModal} />}
            {renderLostTwoFAModal && (
                <LostTwoFAModal availableRecoveryMethods={availableRecoveryMethods} {...lostTwoFAModal} />
            )}
            {renderDisableTOTPModal && <DisableTOTPModal {...disableTOTPModal} />}
            {hasSecurityKeySupport && (
                <>
                    {renderAddSecurityKeyModal && <AddSecurityKeyModal {...addSecurityKeyModal} />}
                    {renderRemoveSecurityKeyModal && tmpRemove.keys.length && (
                        <RemoveSecurityKeyModal
                            keys={tmpRemove.keys}
                            type={tmpRemove.type}
                            {...removeSecurityKeyModal}
                            onExit={() => {
                                removeSecurityKeyModal.onExit();
                                setTmpRemove(defaultTmpRemove);
                            }}
                        />
                    )}
                    {renderEditSecurityKeyModal && tmpEdit && (
                        <EditSecurityKeyModal
                            id={tmpEdit.id}
                            name={tmpEdit.name}
                            {...editSecurityKeyModal}
                            onExit={() => {
                                editSecurityKeyModal.onExit();
                                setTmpEdit(undefined);
                            }}
                        />
                    )}
                </>
            )}
        </>
    );

    const securityKeySigningWarning = hasFIDO2Enabled && !hasTOTPEnabled && (
        <Banner
            className="p-1"
            variant={BannerVariants.WARNING}
            iconCentered
            icon={<IcExclamationTriangleFilled className="mr-1" />}
        >
            {getSecurityKeySigningWarning()}
        </Banner>
    );

    const hasReachedKeyLimit = registeredKeys.length >= maxSecurityKeyLength;

    const registeredKeysCard = hasSecurityKeySupport && registeredKeys.length > 0 && (
        <DashboardCard>
            {hasReachedKeyLimit && (
                <Banner variant={BannerVariants.INFO} noIcon borderless className="rounded-none px-4 py-2">
                    {/* translator: shown when no more security keys can be added */}
                    {c('fido2: Info').ngettext(
                        msgid`You've reached the maximum of ${maxSecurityKeyLength} security key.`,
                        `You've reached the maximum of ${maxSecurityKeyLength} security keys.`,
                        maxSecurityKeyLength
                    )}
                </Banner>
            )}
            {registeredKeys.length > maxReliableSecurityKeyLength && (
                <Banner
                    borderless
                    iconCentered
                    variant={BannerVariants.WARNING}
                    icon={<IcExclamationTriangleFilled className="mr-1" />}
                    className="rounded-none px-4 py-2"
                >
                    {c('fido2: Warning').ngettext(
                        msgid`With more than ${maxReliableSecurityKeyLength} security key, signing in can fail on older versions of macOS and iOS, for example in Safari and Firefox. If it does, remove the keys you no longer use.`,
                        `With more than ${maxReliableSecurityKeyLength} security keys, signing in can fail on older versions of macOS and iOS, for example in Safari and Firefox. If it does, remove the keys you no longer use.`,
                        maxReliableSecurityKeyLength
                    )}
                </Banner>
            )}
            {/* Above the table, not in its header row, so they stay when the rows stack. The button drops under
            the title, full width, once both no longer fit on one line */}
            <div className="flex flex-wrap items-center gap-2 p-4 border-bottom border-weak">
                <p
                    className="text-rg text-semibold m-0 grow-custom min-w-custom"
                    style={{ '--grow-custom': '999', '--min-w-custom': '12rem' }}
                >
                    {/* translator: title of the list of the user's registered security keys, followed by how many there are */}
                    {c('fido2: Title').t`Security keys`}{' '}
                    <span className="color-weak text-normal">
                        ({registeredKeys.length}/{maxSecurityKeyLength})
                    </span>
                </p>
                {!hasReachedKeyLimit && (
                    <Button color="weak" shape="outline" className="grow" onClick={() => setAddSecurityKeyModal(true)}>
                        {c('fido2: Action').t`New security key`}
                    </Button>
                )}
            </div>
            <Table
                // The card has no padding of its own: the cells carry it, also once rows stack
                {...getSettingsCardTableProps()}
                hasActions
                // Stack below 35rem: the name, badge and buttons fit above that. Not the sessions table's 50rem, as the
                // Security subpage's card is narrower than that, so the rows would always stack
                responsiveBreakpoint="normal"
                aria-label={c('fido2: Title').t`Security keys`}
            >
                <TableBody>
                    {registeredKeys.map((registeredKey) => {
                        const id = getId(registeredKey);
                        const keyName = registeredKey.Name;
                        const isCompromised = hasBit(registeredKey.Flags, Fido2CredentialFlags.Compromised);
                        const compromisedBadge = isCompromised && (
                            <StatusBadge status={StatusBadgeStatus.Warning} text={c('Info').t`Compromised`} />
                        );
                        return (
                            // Once stacked, the name and its buttons stay side by side (flex-when-stacked)
                            <TableRow key={id} data-testid="fido2:security-key" className="flex-when-stacked">
                                {/* Half the width for the name; the badge is centred in what's left beside the buttons */}
                                <TableCell className="w-1/2 flex-1 min-w-0">
                                    <div className="flex flex-nowrap items-center gap-3">
                                        <IcSecurityKey className="shrink-0 color-weak" size={6} />
                                        <div className="flex-1 min-w-0">
                                            {/* Zero width so a long name truncates instead of widening the column */}
                                            <div className="text-ellipsis w-0 min-w-full" title={keyName}>
                                                {keyName}
                                            </div>
                                            {/* The badge under the name once stacked */}
                                            {compromisedBadge && (
                                                <div className="show-when-stacked mt-1">{compromisedBadge}</div>
                                            )}
                                        </div>
                                    </div>
                                </TableCell>
                                <TableCell className="hide-when-stacked text-center">{compromisedBadge}</TableCell>
                                <TableCell className="shrink-0 text-nowrap">
                                    <div className="flex flex-nowrap justify-end gap-2">
                                        <Button
                                            aria-label={c('Action').t`Edit security key ${keyName}`}
                                            icon
                                            shape="ghost"
                                            size="small"
                                            data-testid="fido2:edit-key"
                                            onClick={() => {
                                                setTmpEdit({ id, name: keyName });
                                                setEditSecurityKeyModal(true);
                                            }}
                                        >
                                            <IcPen />
                                        </Button>
                                        <Button
                                            aria-label={c('Action').t`Delete security key ${keyName}`}
                                            icon
                                            shape="ghost"
                                            size="small"
                                            data-testid="fido2:delete-key"
                                            onClick={() => {
                                                setTmpRemove({ keys: [{ id, name: keyName }], type: 'single' });
                                                setRemoveSecurityKeyModal(true);
                                            }}
                                        >
                                            <IcTrash />
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </DashboardCard>
    );

    // Each method is its own group. A grid holds one section header, so each group gets its own grid
    return (
        <div className="flex flex-column gap-8">
            {modals}
            <div className="flex flex-column items-start gap-4">
                <p className="m-0 color-weak">{description}</p>
                {lostAccessLink}
            </div>
            <DashboardGrid>
                <SettingsCardSection title={c('Label').t`Authenticator app`} headingLevel={headingLevel}>
                    {authenticatorRow}
                </SettingsCardSection>
                <AuthenticatorPromotionBanner flowId="2fa-settings" />
            </DashboardGrid>
            {hasSecurityKeySupport && (
                <DashboardGrid>
                    <DashboardGridSectionHeader
                        title={c('fido2: Title').t`Security keys`}
                        headingLevel={headingLevel}
                    />
                    {securityKeySigningWarning}
                    <DashboardCard>
                        <DashboardCardContent>
                            {securityKeyRow}
                            <DashboardCardDivider />
                            {requirePinRow}
                        </DashboardCardContent>
                    </DashboardCard>
                    {registeredKeysCard}
                </DashboardGrid>
            )}
        </div>
    );
};

export default TwoFactorSection;
