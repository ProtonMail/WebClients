import { c } from 'ttag';

import { userSettingsActions } from '@proton/account/userSettings';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Option } from '@proton/atoms/Option/Option';
import { SettingsIconRow } from '@proton/components/containers/account/SettingsIconRow';
import { SettingsSelectRow } from '@proton/components/containers/account/SettingsSelectRow';
import useLoading from '@proton/hooks/useLoading';
import { IcCalendarToday } from '@proton/icons/icons/IcCalendarToday';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { updateDateFormat } from '@proton/shared/lib/api/settings';
import { dateLocaleCode } from '@proton/shared/lib/i18n';
import { getBrowserLocale } from '@proton/shared/lib/i18n/helper';
import { loadDateLocale } from '@proton/shared/lib/i18n/loadLocale';
import { SETTINGS_DATE_FORMAT, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import { getDefaultDateFormat } from '@proton/shared/lib/settings/helper';

const getAutomaticText = (value: string) => c('Option').t`Automatic (${value})`;

export const DateFormatSection = () => {
    const api = useApi();
    const [userSettings] = useUserSettings();
    const dispatch = useDispatch();
    const { createNotification } = useNotifications();
    const [loading, withLoading] = useLoading();

    const handleDateFormat = async (value: SETTINGS_DATE_FORMAT) => {
        await loadDateLocale(dateLocaleCode, getBrowserLocale(), { ...userSettings, DateFormat: value });
        const { UserSettings } = await api<{ UserSettings: UserSettings }>(updateDateFormat(value));
        dispatch(userSettingsActions.set({ UserSettings }));
        createNotification({ text: c('Success').t`Preference saved` });
    };

    const defaultFormat = getDefaultDateFormat()?.toUpperCase();

    return (
        <SettingsIconRow icon={<IcCalendarToday size={6} className="color-weak" />}>
            <SettingsSelectRow
                id="date-format-select"
                label={<SettingsSelectRow.Label>{c('Label').t`Date format`}</SettingsSelectRow.Label>}
                select={
                    <SettingsSelectRow.Select
                        value={userSettings.DateFormat}
                        loading={loading}
                        onChange={({ value }) => withLoading(handleDateFormat(value))}
                    >
                        <Option title={getAutomaticText(defaultFormat)} value={SETTINGS_DATE_FORMAT.LOCALE_DEFAULT} />
                        <Option title="DD/MM/YYYY" value={SETTINGS_DATE_FORMAT.DDMMYYYY} />
                        <Option title="MM/DD/YYYY" value={SETTINGS_DATE_FORMAT.MMDDYYYY} />
                        <Option title="YYYY/MM/DD" value={SETTINGS_DATE_FORMAT.YYYYMMDD} />
                    </SettingsSelectRow.Select>
                }
            />
        </SettingsIconRow>
    );
};
