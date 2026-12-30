import { useState } from 'react';

import { c } from 'ttag';

import { LastChanged } from '@proton/account-recovery/recovery/LastChanged';
import { RecoveryFieldForm } from '@proton/account-recovery/recovery/RecoveryFieldForm';
import RecoveryEmail from '@proton/account-recovery/recovery/email/RecoveryEmail';
import { getIsNonPrivateMemberRecoveryAvailable } from '@proton/account-recovery/recovery/memberRecovery';
import { useHasSentinelRecoveryRules } from '@proton/account-recovery/recovery/sentinelHooks';
import { useUpdateAccountRecovery } from '@proton/account-recovery/recovery/useUpdateAccountRecovery';
import { useUser } from '@proton/account/user/hooks';
import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGrid } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Href } from '@proton/atoms/Href/Href';
import { Loader } from '@proton/atoms/Loader/Loader';
import SettingsDescription from '@proton/components/containers/account/SettingsDescription';
import { SettingsToggleRow } from '@proton/components/containers/account/SettingsToggleRow';
import { StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import getBoldFormattedText from '@proton/components/helpers/getBoldFormattedText';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import { useTheme } from '@proton/theme/ThemeProvider';
import { useFlag } from '@proton/unleash/useFlag';

import darkIllustration from './assets/recovery-email-dark.svg';
import illustration from './assets/recovery-email.svg';
import SentinelBadge from './shared/SentinelBadge';

const RecoveryEmailSubpage = () => {
    const theme = useTheme();
    const isDarkTheme = theme.information.dark;
    const [{ hasSentinelRecoveryRules }, loadingHasSentinelRecoveryRules] = useHasSentinelRecoveryRules();
    const [maybeIsEditingRecoveryEmail, setIsEditingRecoveryEmail] = useState(false);
    const accountRecovery = useUpdateAccountRecovery();
    const [user] = useUser();
    const isMemberResetLinkEnabled = useFlag('MemberResetLink');
    const isManagedByOrganization = getIsNonPrivateMemberRecoveryAvailable(user, isMemberResetLinkEnabled);

    const { emailRecovery, loading } = accountRecovery.data;

    if (loading || loadingHasSentinelRecoveryRules) {
        return <Loader />;
    }

    // Handles the case where a user focuses the input and clears the value, gets the confirmation modal, and clicks confirm.
    // The change happens outside of the onSubmit handler, so this is an extra guard against that.
    const isEditingEmailAndHasValue = maybeIsEditingRecoveryEmail && !!emailRecovery.value;
    const isLocked = isManagedByOrganization && !!emailRecovery.value;

    return (
        <>
            {accountRecovery.el}
            <DashboardGrid>
                <SettingsDescription
                    right={
                        <img
                            src={isDarkTheme ? darkIllustration : illustration}
                            alt=""
                            className="shrink-0 hidden md:block"
                            width={80}
                            height={80}
                        />
                    }
                >
                    <SettingsDescription.Item>
                        {c('Info')
                            .t`We can use your recovery email to send you a verification code to reset your password, and to contact you if we notice suspicious activity.`}
                    </SettingsDescription.Item>
                    {!isManagedByOrganization && (
                        <SettingsDescription.Item>
                            {getBoldFormattedText(
                                c('Info')
                                    .t`**Your recovery email alone doesn't allow you to recover your encrypted data** after you reset your password.`
                            )}{' '}
                            <Href key="learn" href={getKnowledgeBaseUrl('/email-sms-recovery')}>{c('Link')
                                .t`Learn more`}</Href>
                        </SettingsDescription.Item>
                    )}
                </SettingsDescription>
                <DashboardCard>
                    <DashboardCardContent>
                        <RecoveryEmail
                            disableVerifyCta
                            {...accountRecovery.recoveryEmail.props}
                            onSubmit={async (value) => {
                                try {
                                    await accountRecovery.recoveryEmail.handleChangeEmailValue({
                                        value,
                                        autoStartVerificationFlowAfterSet: true,
                                    });
                                    setIsEditingRecoveryEmail(false);
                                } catch {}
                            }}
                            inputProps={{
                                label: c('Label').t`Your recovery email`,
                                readOnly: !isEditingEmailAndHasValue && !!emailRecovery.value,
                                placeholder: c('Placeholder').t`example@domain.com`,
                                onFocus: () => {
                                    if (!emailRecovery.value || isLocked) {
                                        return;
                                    }
                                    setIsEditingRecoveryEmail(true);
                                },
                            }}
                            renderForm={(formProps) => (
                                <RecoveryFieldForm
                                    {...formProps}
                                    value={emailRecovery.value}
                                    isVerified={emailRecovery.isVerified}
                                    isEditing={isEditingEmailAndHasValue}
                                    canEdit={!isLocked}
                                    onEdit={() => setIsEditingRecoveryEmail(true)}
                                    onKeep={() => {
                                        formProps.onReset();
                                        setIsEditingRecoveryEmail(false);
                                    }}
                                />
                            )}
                        />

                        {!!emailRecovery.value && (
                            <div className="fade-in">
                                <DashboardCardDivider />
                                <SettingsToggleRow
                                    id="passwordEmailResetToggle"
                                    label={
                                        <>
                                            <SettingsToggleRow.Label>
                                                {c('Label').t`Allow recovery by email`}
                                            </SettingsToggleRow.Label>
                                            <SettingsToggleRow.Description>
                                                {c('Info')
                                                    .t`If disabled, ${BRAND_NAME} will still use your recovery email to send security notifications.`}
                                            </SettingsToggleRow.Description>
                                        </>
                                    }
                                    toggle={
                                        <SettingsToggleRow.Toggle
                                            {...accountRecovery.recoveryEmail.toggleProps}
                                            /* Overridden for new design */
                                            checked={emailRecovery.hasReset}
                                            disabled={isLocked && emailRecovery.hasReset}
                                        />
                                    }
                                />
                            </div>
                        )}
                        {isLocked && (
                            <p className="color-weak m-0 mt-4">
                                {c('Info')
                                    .t`Your organization manages your recovery email. Contact your administrator to change it.`}
                            </p>
                        )}
                        {hasSentinelRecoveryRules && !emailRecovery.value && (
                            <SentinelBadge
                                className="mt-6"
                                status={StatusBadgeStatus.Warning}
                                text={c('Info').t`Add an email address in case we need to contact you`}
                            />
                        )}

                        {hasSentinelRecoveryRules && emailRecovery.value && emailRecovery.hasReset && (
                            <SentinelBadge
                                className="mt-6"
                                status={StatusBadgeStatus.Danger}
                                text={c('Info')
                                    .t`To ensure the highest possible security of your account, disable **Recovery by email**.`}
                            />
                        )}
                        {hasSentinelRecoveryRules && emailRecovery.value && !emailRecovery.hasReset && (
                            <SentinelBadge
                                className="mt-6"
                                status={StatusBadgeStatus.Success}
                                text={c('Info')
                                    .t`To ensure the highest possible security of your account, keep **Recovery by email** disabled.`}
                            />
                        )}
                    </DashboardCardContent>
                </DashboardCard>
                <LastChanged
                    className="block mt-2"
                    date={emailRecovery.updateTime}
                    data-testid="account:recovery:recovery-email:last-changed-date"
                />
            </DashboardGrid>
        </>
    );
};

export default RecoveryEmailSubpage;
