import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Loader } from '@proton/atoms/Loader/Loader';
import PrimaryTimezoneSelector from '@proton/calendar-settings/settings/PrimaryTimezoneSelector';
import SecondaryTimezoneSelector from '@proton/calendar-settings/settings/SecondaryTimezoneSelector';
import ShowSecondaryTimezoneToggle from '@proton/calendar-settings/settings/ShowSecondaryTimezoneToggle';
import ViewPreferenceSelector from '@proton/calendar-settings/settings/ViewPreferenceSelector';
import CalendarShortcutsModal from '@proton/calendar-settings/shortcutsModal/CalendarShortcutsModal';
import { DEFAULT_CALENDAR_USER_SETTINGS } from '@proton/calendar/calendar';
import { useCalendarUserSettings } from '@proton/calendar/calendarUserSettings/hooks';
import { useConfirmActionModal } from '@proton/components/components/confirmActionModal/ConfirmActionModal';
import DefaultQuickSettings from '@proton/components/components/drawer/views/quickSettings/DefaultQuickSettings';
import DrawerAllSettingsView from '@proton/components/components/drawer/views/quickSettings/DrawerAllSettingsView';
import DrawerDownloadApps from '@proton/components/components/drawer/views/quickSettings/DrawerDownloadApps';
import QuickSettingsButtonSection from '@proton/components/components/drawer/views/quickSettings/QuickSettingsButtonSection';
import { QuickSettingsRequestNotifications } from '@proton/components/components/drawer/views/quickSettings/QuickSettingsRequestNotifications';
import QuickSettingsSectionRow from '@proton/components/components/drawer/views/quickSettings/QuickSettingsSectionRow';
import DrawerAppHeadline from '@proton/components/components/drawer/views/shared/DrawerAppHeadline';
import DrawerAppScrollContainer from '@proton/components/components/drawer/views/shared/DrawerAppScrollContainer';
import DrawerAppSection from '@proton/components/components/drawer/views/shared/DrawerAppSection';
import DrawerNgcInset from '@proton/components/components/drawer/views/shared/DrawerNgcInset';
import Info from '@proton/components/components/link/Info';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Toggle from '@proton/components/components/toggle/Toggle';
import ShortcutsToggle from '@proton/components/containers/general/ShortcutsToggle';
import WeekStartSelector from '@proton/components/containers/general/WeekStartSelector';
import useEventManager from '@proton/components/hooks/useEventManager';
import useLoading from '@proton/hooks/useLoading';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { updateCalendarUserSettings } from '@proton/shared/lib/api/calendars';
import type { CalendarUserSettings } from '@proton/shared/lib/interfaces/calendar/Calendar';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import clsx from '@proton/utils/clsx';

import NukeSearchIndexButton from '../../containers/calendar/confirmationModals/NukeSearchIndexButton';

interface Props {
    onBackFromSearch: () => void;
}

const CalendarQuickSettings = ({ onBackFromSearch }: Props) => {
    const api = useApi();
    const { call } = useEventManager();
    const { createNotification } = useNotifications();
    const [calendarShortcutsProps, setCalendarShortcutsModalOpen, renderCalendarShortcutsModal] = useModalState();

    const [calendarUserSettings = DEFAULT_CALENDAR_USER_SETTINGS, loadingCalendarUserSettings] =
        useCalendarUserSettings();

    const [loadingWeekNumberDisplay, withLoadingWeekNumberDisplay] = useLoading();
    const [loadingView, withLoadingView] = useLoading();

    const [confirmModal, showConfirmModal] = useConfirmActionModal();
    const isNgc = useIsNgc();

    const handleChange = async (data: Partial<CalendarUserSettings>) => {
        await api(updateCalendarUserSettings(data));
        await call();
        createNotification({ text: c('Success').t`Preference saved` });
    };

    const handleChangeShowWeekNumbers = async (show: number) => {
        await api(updateCalendarUserSettings({ DisplayWeekNumber: show }));
        await call();
        createNotification({ text: c('Success').t`Preference saved` });
    };

    if (loadingCalendarUserSettings) {
        return <Loader />;
    }

    return (
        <DrawerAppScrollContainer>
            <DrawerAllSettingsView />
            <DrawerDownloadApps />

            <DrawerAppSection>
                <QuickSettingsSectionRow
                    label={c('Label').t`Default view`}
                    isNgc={isNgc}
                    labelInfo={<Info title={c('Info').t`Week and month views only apply to desktop.`} />}
                    action={
                        <ViewPreferenceSelector
                            id="view-select"
                            view={calendarUserSettings.ViewPreference}
                            loading={loadingView}
                            onChange={(ViewPreference) => withLoadingView(handleChange({ ViewPreference }))}
                            className={clsx(
                                'w-auto',
                                isNgc ? 'quickSettingsSectionRow-button' : 'quickSettingsSectionRow-select'
                            )}
                            unstyledSelect={!isNgc}
                            caretIcon={isNgc ? <IcChevronDown /> : undefined}
                        />
                    }
                />

                <QuickSettingsSectionRow
                    label={c('Label').t`Week start`}
                    isNgc={isNgc}
                    action={
                        <WeekStartSelector
                            className={clsx(
                                'w-auto',
                                isNgc ? 'quickSettingsSectionRow-button' : 'quickSettingsSectionRow-select'
                            )}
                            unstyledSelect={!isNgc}
                            caretIcon={isNgc ? <IcChevronDown /> : undefined}
                            shortText
                        />
                    }
                />

                <QuickSettingsSectionRow
                    label={c('Label').t`Show week numbers`}
                    isNgc={isNgc}
                    action={
                        <Toggle
                            id="week-numbers-display"
                            aria-describedby="week-numbers-display"
                            checked={!!calendarUserSettings.DisplayWeekNumber}
                            loading={loadingWeekNumberDisplay}
                            onChange={({ target: { checked } }) =>
                                withLoadingWeekNumberDisplay(handleChangeShowWeekNumbers(+checked))
                            }
                        />
                    }
                />
            </DrawerAppSection>

            <DrawerAppSection>
                <DrawerNgcInset>
                    <DrawerAppHeadline>{c('Label').t`Time zone`}</DrawerAppHeadline>
                </DrawerNgcInset>

                <QuickSettingsSectionRow
                    // translator: As in Primary time zone
                    label={c('Label').t`Primary`}
                    isNgc={isNgc}
                    hasBottomBorder={false}
                    action={
                        <PrimaryTimezoneSelector
                            id="primary-timezone"
                            calendarUserSettings={calendarUserSettings}
                            className={clsx('w-auto', isNgc && 'quickSettingsSectionRow-button')}
                            abbreviatedTimezone="city"
                            unstyledSelect={!isNgc}
                            selectMaxHeight="20rem"
                            data-testid="quick-settings/primary-time-zone:dropdown"
                            tooltip
                        />
                    }
                />

                <QuickSettingsSectionRow
                    // translator: As in "Show secondary time zone"
                    label={c('Label').t`Secondary time zone`}
                    isNgc={isNgc}
                    action={<ShowSecondaryTimezoneToggle calendarUserSettings={calendarUserSettings} />}
                />

                {!!calendarUserSettings.DisplaySecondaryTimezone && (
                    <QuickSettingsSectionRow
                        // translator: As in secondary time zone
                        label={c('Label').t`Secondary`}
                        isNgc={isNgc}
                        action={
                            <SecondaryTimezoneSelector
                                id="secondary-timezone"
                                calendarUserSettings={calendarUserSettings}
                                className="w-auto"
                                abbreviatedTimezone="city"
                                unstyledSelect
                                selectMaxHeight="20rem"
                                data-testid="quick-settings/secondary-time-zone:dropdown"
                                tooltip
                            />
                        }
                    />
                )}
            </DrawerAppSection>

            <DrawerAppSection>
                <QuickSettingsSectionRow
                    label={c('Label').t`Keyboard shortcuts`}
                    isNgc={isNgc}
                    labelInfo={
                        <Info
                            title={c('Info').t`Open shortcut cheat sheet`}
                            onClick={() => setCalendarShortcutsModalOpen(true)}
                            data-testid="calendar-quick-settings:keyboard-shortcuts-info"
                        />
                    }
                    labelProps={{ htmlFor: 'toggle-shortcuts' }}
                    action={
                        <ShortcutsToggle
                            id="toggle-shortcuts"
                            data-testid="calendar-quick-settings:keyboard-shortcuts-toggle"
                        />
                    }
                />
            </DrawerAppSection>

            <DefaultQuickSettings />

            <QuickSettingsRequestNotifications />

            <QuickSettingsButtonSection>
                <NukeSearchIndexButton showConfirmModal={showConfirmModal} onBackFromSearch={onBackFromSearch} />
            </QuickSettingsButtonSection>
            {confirmModal}
            {renderCalendarShortcutsModal && <CalendarShortcutsModal {...calendarShortcutsProps} />}
        </DrawerAppScrollContainer>
    );
};

export default CalendarQuickSettings;
