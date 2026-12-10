import { Redirect, Route, Switch, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { OverviewSection } from '@proton/account-recovery/recovery/OverviewSection';
import RecoveryPageTelemetry from '@proton/account-recovery/recovery/RecoveryPageTelemetry';
import EmergencyContacts, {
    IncomingEmergencyContacts,
} from '@proton/account-recovery/recovery/navItems/EmergencyContacts';
import RecoveryContacts from '@proton/account-recovery/recovery/navItems/RecoveryContacts';
import RecoveryDevice from '@proton/account-recovery/recovery/navItems/RecoveryDevice';
import RecoveryEmail from '@proton/account-recovery/recovery/navItems/RecoveryEmail';
import RecoveryFile from '@proton/account-recovery/recovery/navItems/RecoveryFile';
import RecoveryPhone from '@proton/account-recovery/recovery/navItems/RecoveryPhone';
import RecoveryPhrase from '@proton/account-recovery/recovery/navItems/RecoveryPhrase';
import RecoveryQrCode, {
    RecoveryQrCodeDisabledByAdministrator,
} from '@proton/account-recovery/recovery/navItems/RecoveryQrCode';
import SignedInReset, {
    SignedInResetDisabledByAdministrator,
} from '@proton/account-recovery/recovery/navItems/SignedInReset';
import { RecoverySettingsTelemetryVariantProvider } from '@proton/account-recovery/recovery/recoverySettingsTelemetry';
import PrivateMainSettingsArea from '@proton/components/containers/layout/PrivateMainSettingsArea';
import PrivateMainSubSettingsArea from '@proton/components/containers/layout/PrivateMainSubSettingsArea';
import SettingsNavGroup from '@proton/components/containers/layout/SettingsNavGroup';
import { getIsSubsectionAvailable, getSectionPath, getSubroutePath } from '@proton/components/containers/layout/helper';
import { SettingsCardMaxWidth, SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import type { getAccountAppRoutes } from '../routes';
import PasswordReminderRecoverySettings from './PasswordReminderRecoverySettings';
import DeviceBasedRecoverySubpage from './recoverySubpages/DeviceBasedRecoverySubpage';
import { EmergencyContactSubpage, IncomingEmergencyContactSubpage } from './recoverySubpages/EmergencyContactSubpage';
import { RecoveryContactSubpage } from './recoverySubpages/RecoveryContactSubpage';
import RecoveryEmailSubpage from './recoverySubpages/RecoveryEmailSubpage';
import RecoveryFileSubpage from './recoverySubpages/RecoveryFileSubpage';
import RecoveryPhoneSubpage from './recoverySubpages/RecoveryPhoneSubpage';
import RecoveryPhraseSubpage from './recoverySubpages/RecoveryPhraseSubpage';
import { SessionRecoverySubpage } from './recoverySubpages/SessionRecoverySubpage';
import SignInWithAnotherDeviceSubpage from './recoverySubpages/SignInWithAnotherDeviceSubpage';
import { PasswordResetOptionRequiredWarningInGroup } from './recoverySubpages/shared/PasswordResetOptionRequiredWarning';

interface Props {
    app: APP_NAMES;
    recovery: ReturnType<typeof getAccountAppRoutes>['routes']['recovery'];
    path: string;
}

const RedesignRecoverySettingsRouter = ({ app, recovery, path }: Props) => {
    const recoverySubrouteGroups = recovery.subrouteGroups;
    if (!recoverySubrouteGroups) {
        throw new Error('Missing sub groups');
    }
    const { passwordReset, dataRecovery, advancedRecovery } = recoverySubrouteGroups;

    const recoveryPath = getSectionPath(path, recovery);

    return (
        <Switch>
            <Route path={getSubroutePath(recoveryPath, passwordReset.subroutes.email)}>
                <PrivateMainSubSettingsArea
                    title={passwordReset.subroutes.email.text}
                    backTo={recoveryPath}
                    backLabel={c('Title').t`Recovery`}
                    variant={passwordReset.subroutes.email.variant}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <RecoveryEmailSubpage />
                </PrivateMainSubSettingsArea>
            </Route>
            <Route path={getSubroutePath(recoveryPath, passwordReset.subroutes.phone)}>
                <PrivateMainSubSettingsArea
                    title={passwordReset.subroutes.phone.text}
                    backTo={recoveryPath}
                    backLabel={c('Title').t`Recovery`}
                    variant={passwordReset.subroutes.phone.variant}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <RecoveryPhoneSubpage />
                </PrivateMainSubSettingsArea>
            </Route>
            <Route path={getSubroutePath(recoveryPath, dataRecovery.subroutes.deviceRecovery)}>
                <PrivateMainSubSettingsArea
                    title={dataRecovery.subroutes.deviceRecovery.text}
                    backTo={recoveryPath}
                    backLabel={c('Title').t`Recovery`}
                    variant={dataRecovery.subroutes.deviceRecovery.variant}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <DeviceBasedRecoverySubpage
                        emailSubpagePath={getSubroutePath(recoveryPath, passwordReset.subroutes.email)}
                    />
                </PrivateMainSubSettingsArea>
            </Route>
            <Route path={getSubroutePath(recoveryPath, dataRecovery.subroutes.backupFile)}>
                <PrivateMainSubSettingsArea
                    title={dataRecovery.subroutes.backupFile.text}
                    backTo={recoveryPath}
                    backLabel={c('Title').t`Recovery`}
                    variant={dataRecovery.subroutes.backupFile.variant}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <RecoveryFileSubpage
                        emailSubpagePath={getSubroutePath(recoveryPath, passwordReset.subroutes.email)}
                    />
                </PrivateMainSubSettingsArea>
            </Route>
            <Route path={getSubroutePath(recoveryPath, advancedRecovery.subroutes.phrase)}>
                <PrivateMainSubSettingsArea
                    title={c('Title').t`Recovery phrase`}
                    backTo={recoveryPath}
                    backLabel={c('Title').t`Recovery`}
                    variant={advancedRecovery.subroutes.phrase.variant}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <RecoveryPhraseSubpage />
                </PrivateMainSubSettingsArea>
            </Route>
            <Route path={getSubroutePath(recoveryPath, dataRecovery.subroutes.recoveryContacts)}>
                <PrivateMainSubSettingsArea
                    title={dataRecovery.subroutes.recoveryContacts.text}
                    backTo={recoveryPath}
                    backLabel={c('Title').t`Recovery`}
                    variant={dataRecovery.subroutes.recoveryContacts.variant}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <RecoveryContactSubpage
                        app={app}
                        emailSubpagePath={getSubroutePath(recoveryPath, passwordReset.subroutes.email)}
                    />
                </PrivateMainSubSettingsArea>
            </Route>
            {getIsSubsectionAvailable(advancedRecovery.subroutes.emergencyContacts) && (
                <Route path={getSubroutePath(recoveryPath, advancedRecovery.subroutes.emergencyContacts)}>
                    <PrivateMainSubSettingsArea
                        title={advancedRecovery.subroutes.emergencyContacts.text}
                        backTo={recoveryPath}
                        backLabel={c('Title').t`Recovery`}
                        variant={advancedRecovery.subroutes.emergencyContacts.variant}
                        maxWidth={SettingsCardMaxWidth.Medium}
                    >
                        <EmergencyContactSubpage app={app} />
                    </PrivateMainSubSettingsArea>
                </Route>
            )}
            {getIsSubsectionAvailable(advancedRecovery.subroutes.incomingEmergencyContacts) && (
                <Route path={getSubroutePath(recoveryPath, advancedRecovery.subroutes.incomingEmergencyContacts)}>
                    <PrivateMainSubSettingsArea
                        title={advancedRecovery.subroutes.incomingEmergencyContacts.text}
                        backTo={recoveryPath}
                        backLabel={c('Title').t`Recovery`}
                        variant={advancedRecovery.subroutes.incomingEmergencyContacts.variant}
                        maxWidth={SettingsCardMaxWidth.Medium}
                    >
                        <IncomingEmergencyContactSubpage app={app} />
                    </PrivateMainSubSettingsArea>
                </Route>
            )}
            {getIsSubsectionAvailable(advancedRecovery.subroutes.signedInReset) && (
                <Route path={getSubroutePath(recoveryPath, advancedRecovery.subroutes.signedInReset)}>
                    <PrivateMainSubSettingsArea
                        title={c('Title').t`Signed-in reset`}
                        backTo={recoveryPath}
                        backLabel={c('Title').t`Recovery`}
                        variant={advancedRecovery.subroutes.signedInReset.variant}
                        maxWidth={SettingsCardMaxWidth.Narrow}
                    >
                        <SessionRecoverySubpage />
                    </PrivateMainSubSettingsArea>
                </Route>
            )}
            {getIsSubsectionAvailable(advancedRecovery.subroutes.qrCode) && (
                <Route path={getSubroutePath(recoveryPath, advancedRecovery.subroutes.qrCode)}>
                    <PrivateMainSubSettingsArea
                        title={c('Title').t`QR code sign-in`}
                        backTo={recoveryPath}
                        backLabel={c('Title').t`Recovery`}
                        variant={advancedRecovery.subroutes.qrCode.variant}
                        maxWidth={SettingsCardMaxWidth.Narrow}
                    >
                        <SignInWithAnotherDeviceSubpage />
                    </PrivateMainSubSettingsArea>
                </Route>
            )}
            <Route>
                <PrivateMainSettingsArea
                    config={{
                        ...recovery,
                        subsections: [
                            ...recovery.subsections.filter(({ id }) => id === 'checklist'),
                            { id: passwordReset.id, invisibleTitle: true },
                            {
                                id: dataRecovery.id,
                                invisibleTitle: true,
                                available: Object.values(dataRecovery.subroutes).some((s) => s.available !== false),
                            },
                            { id: advancedRecovery.id, invisibleTitle: true },
                            ...recovery.subsections.filter(({ id }) => id === 'password-reminder'),
                        ],
                    }}
                    maxWidth={SettingsCardMaxWidth.Medium}
                    variant={SettingsLayoutVariant.Card}
                >
                    <OverviewSection />
                    <SettingsNavGroup
                        title={passwordReset.title}
                        description={passwordReset.description}
                        subsections={Object.values(passwordReset.subroutes)}
                    >
                        <RecoveryEmail to={getSubroutePath(recoveryPath, passwordReset.subroutes.email)} />
                        <RecoveryPhone to={getSubroutePath(recoveryPath, passwordReset.subroutes.phone)} />
                    </SettingsNavGroup>
                    <SettingsNavGroup
                        title={dataRecovery.title}
                        description={dataRecovery.description}
                        subsections={Object.values(dataRecovery.subroutes)}
                        header={
                            <PasswordResetOptionRequiredWarningInGroup
                                emailSubpagePath={getSubroutePath(recoveryPath, passwordReset.subroutes.email)}
                            />
                        }
                    >
                        <RecoveryDevice to={getSubroutePath(recoveryPath, dataRecovery.subroutes.deviceRecovery)} />
                        <RecoveryFile to={getSubroutePath(recoveryPath, dataRecovery.subroutes.backupFile)} />
                        <RecoveryContacts to={getSubroutePath(recoveryPath, dataRecovery.subroutes.recoveryContacts)} />
                    </SettingsNavGroup>
                    <SettingsNavGroup
                        title={advancedRecovery.title}
                        description={advancedRecovery.description}
                        subsections={Object.values(advancedRecovery.subroutes)}
                    >
                        <RecoveryPhrase to={getSubroutePath(recoveryPath, advancedRecovery.subroutes.phrase)} />
                        <SignedInReset to={getSubroutePath(recoveryPath, advancedRecovery.subroutes.signedInReset)} />
                        <SignedInResetDisabledByAdministrator />
                        <RecoveryQrCode to={getSubroutePath(recoveryPath, advancedRecovery.subroutes.qrCode)} />
                        <RecoveryQrCodeDisabledByAdministrator />
                        <EmergencyContacts
                            to={getSubroutePath(recoveryPath, advancedRecovery.subroutes.emergencyContacts)}
                        />
                        <IncomingEmergencyContacts
                            to={getSubroutePath(recoveryPath, advancedRecovery.subroutes.incomingEmergencyContacts)}
                        />
                    </SettingsNavGroup>
                    <PasswordReminderRecoverySettings />
                </PrivateMainSettingsArea>
            </Route>
        </Switch>
    );
};

const RecoverySettingsRouter = ({ app, recovery, path }: Props) => {
    const recoveryPath = getSectionPath(path, recovery);
    const location = useLocation();

    if (location.pathname === recoveryPath) {
        const params = new URLSearchParams(location.search);
        const action = params.get('action');
        const { dataRecovery, advancedRecovery } = recovery.subrouteGroups;

        if (action === 'view') {
            return (
                <Redirect
                    to={{
                        pathname: getSubroutePath(recoveryPath, advancedRecovery.subroutes.emergencyContacts),
                        search: location.search,
                    }}
                />
            );
        } else if (action === 'generate-recovery-phrase') {
            return (
                <Redirect
                    to={{
                        pathname: getSubroutePath(recoveryPath, advancedRecovery.subroutes.phrase),
                        search: location.search,
                    }}
                />
            );
        } else if (action === 'help-recover' || action === 'recover-info' || action === 'recover-token') {
            return (
                <Redirect
                    to={{
                        pathname: getSubroutePath(recoveryPath, dataRecovery.subroutes.recoveryContacts),
                        search: location.search,
                    }}
                />
            );
        }
    }

    return (
        <RecoverySettingsTelemetryVariantProvider value={'B'}>
            <RecoveryPageTelemetry />
            <RedesignRecoverySettingsRouter app={app} recovery={recovery} path={path} />
        </RecoverySettingsTelemetryVariantProvider>
    );
};

export default RecoverySettingsRouter;
