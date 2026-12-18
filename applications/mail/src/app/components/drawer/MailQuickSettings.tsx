import { useMemo } from 'react';

import { logger } from '@protontech/logger';
import { c } from 'ttag';

import { useKTActivation } from '@proton/account/kt/hooks';
import { userSettingsActions } from '@proton/account/userSettings';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import DefaultQuickSettings from '@proton/components/components/drawer/views/quickSettings/DefaultQuickSettings';
import DrawerAllSettingsView from '@proton/components/components/drawer/views/quickSettings/DrawerAllSettingsView';
import DrawerDownloadApps from '@proton/components/components/drawer/views/quickSettings/DrawerDownloadApps';
import { DrawerReplayOnboarding } from '@proton/components/components/drawer/views/quickSettings/DrawerReplayOnboarding';
import QuickSettingsButton from '@proton/components/components/drawer/views/quickSettings/QuickSettingsButton';
import QuickSettingsButtonSection from '@proton/components/components/drawer/views/quickSettings/QuickSettingsButtonSection';
import { QuickSettingsRequestNotifications } from '@proton/components/components/drawer/views/quickSettings/QuickSettingsRequestNotifications';
import QuickSettingsSectionRow from '@proton/components/components/drawer/views/quickSettings/QuickSettingsSectionRow';
import type { QuickSettingsReminders } from '@proton/components/components/drawer/views/quickSettings/interface';
import DrawerAppScrollContainer from '@proton/components/components/drawer/views/shared/DrawerAppScrollContainer';
import DrawerAppSection from '@proton/components/components/drawer/views/shared/DrawerAppSection';
import KeyTransparencyDetailsModal from '@proton/components/components/keyTransparency/KeyTransparencyDetailsModal';
import Info from '@proton/components/components/link/Info';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Option from '@proton/components/components/option/Option';
import SelectTwo from '@proton/components/components/selectTwo/SelectTwo';
import { useElectronDefaultApp } from '@proton/components/containers/desktop/defaultApp/useElectronDefaultApp';
import ShortcutsToggle from '@proton/components/containers/general/ShortcutsToggle';
import ToggleAssistant from '@proton/components/containers/general/ToggleAssistant/ToggleAssistant';
import ToggleAssistantEnvironment from '@proton/components/containers/general/ToggleAssistant/ToggleAssistantEnvironment';
import useAssistantFeatureEnabled from '@proton/components/hooks/assistant/useAssistantFeatureEnabled';
import useAssistantSubscriptionStatus from '@proton/components/hooks/assistant/useAssistantSubscriptionStatus';
import useKeyTransparencyNotification from '@proton/components/hooks/useKeyTransparencyNotification';
import { hasInboxDesktopFeature, invokeInboxDesktopIPC } from '@proton/desktop/ipcHelpers';
import useLoading from '@proton/hooks/useLoading';
import type { IconComponent } from '@proton/icons/component';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { IcColumnOne } from '@proton/icons/icons/IcColumnOne';
import { IcColumnTwo } from '@proton/icons/icons/IcColumnTwo';
import { IcDensityHigh } from '@proton/icons/icons/IcDensityHigh';
import { IcDensityLow } from '@proton/icons/icons/IcDensityLow';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { IcWindowMaximised } from '@proton/icons/icons/IcWindowMaximised';
import { IcWindowSmall } from '@proton/icons/icons/IcWindowSmall';
import { useAssistant } from '@proton/llm/lib/hooks/useAssistant';
import MailShortcutsModal from '@proton/mail-settings/mail/MailShortcutsModal';
import { useUpdateMailSetting } from '@proton/mail/hooks/useUpdateMailSetting';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { updateDensity } from '@proton/shared/lib/api/settings';
import { DENSITY, LUMO_SHORT_APP_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { KEY_TRANSPARENCY_REMINDER_UPDATE } from '@proton/shared/lib/drawer/interfaces';
import { isChromiumBased, isFirefox, openNewTab } from '@proton/shared/lib/helpers/browser';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import { KeyTransparencyActivation } from '@proton/shared/lib/interfaces/KeyTransparency';
import { AI_ASSISTANT_ACCESS, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import { COMPOSER_MODE, VIEW_LAYOUT } from '@proton/shared/lib/mail/mailSettings';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';

import { useCanReplayOnboarding } from '../../hooks/useCanReplayOnboarding';
import { CategoriesQuickSettings } from '../categoryView/CategoriesQuickSettings';
import { MailDebugButton } from '../debug/MailDebugButton';
import ClearBrowserDataModal from '../header/ClearBrowserDataModal';
import MailDefaultHandlerModal from '../header/MailDefaultHandlerModal';
import OneTimeCodeQuickSettings from '../onetimecode/OneTimeCodeQuickSettings';
import ContentSearchQuickSettings from './ContentSearchQuickSettings';
import LumoInMailToggle from './LumoInMailToggle';
import LumoModelSetting from './LumoModelSetting';

interface QuickSettingsSelectOption {
    value: any;
    text: string;
    icon?: IconComponent;
}

const MailQuickSettings = () => {
    const { update, isLoading } = useUpdateMailSetting();
    const api = useApi();
    const dispatch = useDispatch();
    const { createNotification } = useNotifications();

    const [{ Density, AIAssistantFlags }] = useUserSettings();
    const [{ ComposerMode, ViewLayout }] = useMailSettings();
    const {
        openedAssistants,
        resetAssistantState,
        closeAssistant,
        handleSettingChange,
        handleCheckHardwareCompatibility,
    } = useAssistant();

    const assistantFeatureEnabled = useAssistantFeatureEnabled();
    const { isAssistantLockedBehindUpsell } = useAssistantSubscriptionStatus();

    const keyTransparencyNotification = useKeyTransparencyNotification();
    const ktActivation = useKTActivation();
    const showKT = ktActivation === KeyTransparencyActivation.SHOW_UI;

    const [loadingDensity, withLoadingDensity] = useLoading();
    const [loadingDownloadLogs, withLoadingDownloadLogs] = useLoading();
    const collectLogs = useFlag('CollectLogs');
    const scribeToLumo = useFlag('ScribeToLumo');
    const isLumoInMailFlagOn = useFlag(MailFeatureFlag.LumoInMail);
    const [clearBrowserDataProps, setClearBrowserDataModalOpen] = useModalState();
    const [mailDefaultHandlerProps, setDefaultHandlerModalOpen] = useModalState();
    const [mailShortcutsProps, setMailShortcutsModalOpen] = useModalState();
    const [keyTransparencyDetailsModalProps, setKeyTransparencyDetailsModalOpen] = useModalState();

    const handleClearBrowserData = async () => {
        if (isElectronMail && hasInboxDesktopFeature('ClearAppModal')) {
            void invokeInboxDesktopIPC({ type: 'clearAppData' });
        } else {
            setClearBrowserDataModalOpen(true);
        }
    };

    const viewLayoutOptions: QuickSettingsSelectOption[] = [
        {
            icon: IcColumnTwo,
            value: VIEW_LAYOUT.COLUMN,
            text: c('Layout mode').t`Column`,
        },
        {
            icon: IcColumnOne,
            value: VIEW_LAYOUT.ROW,
            text: c('Layout mode').t`Row`,
        },
    ];
    const defaultViewLayoutOption =
        viewLayoutOptions.find((option) => option.value === ViewLayout) || viewLayoutOptions[0];

    const densityOptions: QuickSettingsSelectOption[] = [
        {
            icon: IcDensityLow,
            value: DENSITY.COMFORTABLE,
            text: c('Density mode').t`Comfortable`,
        },
        {
            icon: IcDensityHigh,
            value: DENSITY.COMPACT,
            text: c('Density mode').t`Compact`,
        },
    ];
    const defaultDensityOption = densityOptions.find((option) => option.value === Density) || densityOptions[0];

    const composerSizeOptions: QuickSettingsSelectOption[] = [
        {
            icon: IcWindowSmall,
            value: COMPOSER_MODE.POPUP,
            text: c('Composer size').t`Normal`,
        },
        {
            icon: IcWindowMaximised,
            value: COMPOSER_MODE.MAXIMIZED,
            text: c('Composer size').t`Maximized`,
        },
    ];
    const defaultComposerModeOption =
        composerSizeOptions.find((option) => option.value === ComposerMode) || composerSizeOptions[0];

    const handleChangeViewLayout = (layout: VIEW_LAYOUT) => {
        update('ViewLayout', layout);
    };

    const handleChangeDensity = async (density: number) => {
        const { UserSettings } = await api<{ UserSettings: UserSettings }>(updateDensity(density));
        dispatch(userSettingsActions.set({ UserSettings }));
        createNotification({ text: c('Success').t`Preference saved` });
    };

    const handleChangeComposerMode = (mode: number) => {
        update('ComposerMode', mode);
    };

    const handleShowKeyTransparencyModal = () => {
        // Update local storage value
        document.dispatchEvent(
            new CustomEvent(KEY_TRANSPARENCY_REMINDER_UPDATE, {
                detail: {
                    value: true,
                },
            })
        );

        setKeyTransparencyDetailsModalOpen(true);
    };

    const mailReminders: QuickSettingsReminders[] = useMemo(() => {
        const ktReminder: QuickSettingsReminders | undefined = showKT
            ? {
                  color: keyTransparencyNotification,
                  icon: keyTransparencyNotification ? IcExclamationCircleFilled : undefined,
                  text: c('loc_nightly: Key transparency details').t`Key verification`,
                  callback: handleShowKeyTransparencyModal,
                  testID: 'key-verification',
              }
            : undefined;

        return [ktReminder].filter(isTruthy);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-5FEDB2
    }, [showKT, keyTransparencyNotification]);

    const handleDisableAssistant = () => {
        for (const { id: otherComposerID } of openedAssistants) {
            closeAssistant(otherComposerID, true);
        }
        resetAssistantState();
    };

    const handleEnableAssistantLocal = async () => {
        const { hasCompatibleHardware, hasCompatibleBrowser } = await handleCheckHardwareCompatibility();
        // If more than one assistant, we want to close them all when switching to local mode,
        // otherwise users will get several assistant opened at the same time and we still don't have a queue mechanism
        if (!hasCompatibleBrowser || !hasCompatibleHardware || openedAssistants.length > 1) {
            for (const { id: otherComposerID } of openedAssistants) {
                closeAssistant(otherComposerID, true);
            }
        } else {
            handleSettingChange?.();
        }
    };

    const aiFlag = AIAssistantFlags === AI_ASSISTANT_ACCESS.UNSET ? AI_ASSISTANT_ACCESS.SERVER_ONLY : AIAssistantFlags;

    const showOnboardingModalTrigger = useCanReplayOnboarding();
    const {
        enabled: electronDefaultAppEnabled,
        isDefault: isElectronDefaultApp,
        shouldCheck: shouldCheckElectronDefaultApp,
        triggerPrompt: triggerElectronDefaultAppPrompt,
        Prompt: ElectronDefaultAppPrompt,
    } = useElectronDefaultApp();

    const isNgc = useIsNgc();

    return (
        <DrawerAppScrollContainer>
            <DrawerAllSettingsView />
            <DrawerDownloadApps />

            {showOnboardingModalTrigger ? <DrawerReplayOnboarding /> : null}

            <DrawerAppSection>
                <QuickSettingsSectionRow
                    // translator: As in Mailbox layout
                    label={c('Label').t`Layout`}
                    isNgc={isNgc}
                    action={
                        <SelectTwo
                            unstyled={!isNgc}
                            originalPlacement="bottom-end"
                            value={defaultViewLayoutOption.value}
                            onValue={(value: VIEW_LAYOUT) => handleChangeViewLayout(value)}
                            renderSelected={(selected) => {
                                const value = viewLayoutOptions.find((option) => option.value === selected);
                                return <>{value?.text}</>;
                            }}
                            disabled={isLoading('ViewLayout')}
                            loading={isLoading('ViewLayout')}
                            data-testid="mail-quick-settings:mailbox-layout-select"
                            selectButtonClassName={clsx(isNgc && 'quickSettingsSectionRow-button')}
                            caretIcon={isNgc ? <IcChevronDown /> : undefined}
                        >
                            {viewLayoutOptions.map((option) => {
                                return (
                                    <Option
                                        key={option.value}
                                        value={option.value}
                                        title={option.text}
                                        className="flex items-center flex-nowrap gap-2 shrink-0"
                                    >
                                        <>
                                            {option.icon && <option.icon className="shrink-0" />}
                                            <span className="text-nowrap">{option.text}</span>
                                        </>
                                    </Option>
                                );
                            })}
                        </SelectTwo>
                    }
                />

                <QuickSettingsSectionRow
                    // translator: As in Mailbox layout
                    label={c('Label').t`Density`}
                    isNgc={isNgc}
                    action={
                        <SelectTwo
                            unstyled={!isNgc}
                            originalPlacement="bottom-end"
                            value={defaultDensityOption.value}
                            onValue={(value: number) => withLoadingDensity(handleChangeDensity(value))}
                            renderSelected={(selected) => {
                                const value = densityOptions.find((option) => option.value === selected);
                                return <>{value?.text}</>;
                            }}
                            disabled={loadingDensity}
                            loading={loadingDensity}
                            data-testid="mail-quick-settings:mailbox-density-select"
                            selectButtonClassName={clsx(isNgc && 'quickSettingsSectionRow-button')}
                            caretIcon={isNgc ? <IcChevronDown /> : undefined}
                        >
                            {densityOptions.map((option) => {
                                return (
                                    <Option
                                        key={option.value}
                                        value={option.value}
                                        title={option.text}
                                        className="flex items-center flex-nowrap gap-2 shrink-0"
                                    >
                                        <>
                                            {option.icon && <option.icon className="shrink-0" />}
                                            <span className="shrink-0">{option.text}</span>
                                        </>
                                    </Option>
                                );
                            })}
                        </SelectTwo>
                    }
                />

                <QuickSettingsSectionRow
                    // translator: As in Composer size
                    label={c('Label').t`Composer`}
                    isNgc={isNgc}
                    action={
                        <SelectTwo
                            unstyled={!isNgc}
                            originalPlacement="bottom-end"
                            value={defaultComposerModeOption.value}
                            onValue={(value: number) => handleChangeComposerMode(value)}
                            renderSelected={(selected) => {
                                const value = composerSizeOptions.find((option) => option.value === selected);
                                return <>{value?.text}</>;
                            }}
                            disabled={isLoading('ComposerMode')}
                            loading={isLoading('ComposerMode')}
                            data-testid="mail-quick-settings:composer-size-select"
                            selectButtonClassName={clsx(isNgc && 'quickSettingsSectionRow-button')}
                            caretIcon={isNgc ? <IcChevronDown /> : undefined}
                        >
                            {composerSizeOptions.map((option) => {
                                return (
                                    <Option
                                        key={option.value}
                                        value={option.value}
                                        title={option.text}
                                        className="flex items-center flex-nowrap gap-2 shrink-0"
                                    >
                                        <>
                                            {option.icon && <option.icon className="shrink-0" />}
                                            <span className="text-nowrap shrink-0">{option.text}</span>
                                        </>
                                    </Option>
                                );
                            })}
                        </SelectTwo>
                    }
                />
            </DrawerAppSection>

            <CategoriesQuickSettings />

            <DrawerAppSection>
                <QuickSettingsSectionRow
                    label={c('Label').t`Keyboard shortcuts`}
                    isNgc={isNgc}
                    labelInfo={
                        <Info
                            title={c('Info').t`Open shortcut cheat sheet`}
                            onClick={() => setMailShortcutsModalOpen(true)}
                            data-testid="mail-quick-settings:keyboard-shortcuts-info"
                        />
                    }
                    labelProps={{ htmlFor: 'toggle-shortcuts' }}
                    action={
                        <ShortcutsToggle
                            id="toggle-shortcuts"
                            data-testid="mail-quick-settings:keyboard-shortcuts-toggle"
                        />
                    }
                />
            </DrawerAppSection>

            <ContentSearchQuickSettings />

            <OneTimeCodeQuickSettings />

            {isLumoInMailFlagOn && (
                <DrawerAppSection>
                    <QuickSettingsSectionRow
                        isNgc={isNgc}
                        label={c('Label').t`${LUMO_SHORT_APP_NAME} AI assistant`}
                        labelInfo={
                            <Info
                                title={c('Info')
                                    .t`Chat with ${LUMO_SHORT_APP_NAME} to search, read, organize and draft your emails.`}
                                data-testid="mail-quick-settings:lumo-info"
                            />
                        }
                        labelProps={{ htmlFor: 'toggle-lumo-in-mail' }}
                        action={<LumoInMailToggle id="toggle-lumo-in-mail" />}
                    />
                    <LumoModelSetting isNgc={isNgc} />
                </DrawerAppSection>
            )}

            {assistantFeatureEnabled.enabled && !isAssistantLockedBehindUpsell && (
                <DrawerAppSection>
                    <QuickSettingsSectionRow
                        isNgc={isNgc}
                        hasBottomBorder={false}
                        label={
                            scribeToLumo
                                ? c('Label').t`${LUMO_SHORT_APP_NAME} writing assistant`
                                : c('Label').t`Writing assistant`
                        }
                        labelInfo={
                            aiFlag === AI_ASSISTANT_ACCESS.OFF ? (
                                <Info
                                    title={c('Info').t`Learn more`}
                                    onClick={() => openNewTab(getKnowledgeBaseUrl('/proton-scribe-writing-assistant'))}
                                />
                            ) : undefined
                        }
                        labelProps={{ htmlFor: 'assistantSelect' }}
                        action={
                            <ToggleAssistant
                                id="assistantSelect"
                                aiFlag={aiFlag}
                                onDisableSetting={handleDisableAssistant}
                            />
                        }
                    />
                    {/* Need to use handleSettingChange because at this stage we're still on the server mode, so we need to start the local init process*/}
                    {aiFlag !== AI_ASSISTANT_ACCESS.OFF && (
                        <ToggleAssistantEnvironment
                            className={clsx(isNgc && 'pt-0')}
                            aiFlag={AIAssistantFlags}
                            onEnableLocal={handleEnableAssistantLocal}
                            onEnableServer={resetAssistantState}
                        />
                    )}
                </DrawerAppSection>
            )}

            <DefaultQuickSettings inAppReminders={mailReminders} />

            <QuickSettingsButtonSection>
                {isElectronMail &&
                    electronDefaultAppEnabled &&
                    !isElectronDefaultApp &&
                    shouldCheckElectronDefaultApp && (
                        <QuickSettingsButton onClick={triggerElectronDefaultAppPrompt}>
                            {c('Action').t`Set ${MAIL_APP_NAME} as default email application`}
                        </QuickSettingsButton>
                    )}

                {!isElectronMail && (isFirefox() || isChromiumBased()) && (
                    <QuickSettingsButton
                        onClick={() => setDefaultHandlerModalOpen(true)}
                        data-testid="mail-quick-settings:default-mail-app-button"
                    >
                        {c('Action').t`Make ${MAIL_APP_NAME} your default email application`}
                    </QuickSettingsButton>
                )}

                <QuickSettingsRequestNotifications />

                <Tooltip
                    title={
                        isElectronMail
                            ? c('Info').t`Removes all data associated with this app (including downloaded messages, …)`
                            : c('Info').t`Clears browser data (including downloaded messages, …)`
                    }
                >
                    <QuickSettingsButton
                        onClick={handleClearBrowserData}
                        data-testid="mail-quick-settings:clear-cache-button"
                    >
                        {isElectronMail ? c('Action').t`Clear application data` : c('Action').t`Clear browser data`}
                    </QuickSettingsButton>
                </Tooltip>

                {collectLogs && (
                    <Tooltip title={c('Info').t`Download application logs for troubleshooting`}>
                        <QuickSettingsButton
                            onClick={() => withLoadingDownloadLogs(logger.downloadLogs())}
                            data-testid="mail-quick-settings:download-logs-button"
                            loading={loadingDownloadLogs}
                        >
                            {c('Action').t`Download application logs`}
                        </QuickSettingsButton>
                    </Tooltip>
                )}
            </QuickSettingsButtonSection>

            {ElectronDefaultAppPrompt}
            <MailDefaultHandlerModal {...mailDefaultHandlerProps} />
            <ClearBrowserDataModal {...clearBrowserDataProps} />
            <MailShortcutsModal {...mailShortcutsProps} />
            <KeyTransparencyDetailsModal {...keyTransparencyDetailsModalProps} />
            <MailDebugButton />
        </DrawerAppScrollContainer>
    );
};

export default MailQuickSettings;
