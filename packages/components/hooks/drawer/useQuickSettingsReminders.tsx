import type { ReactNode } from 'react';
import { useContext } from 'react';

import type { ThemeColor } from '@proton/colors/types';
import isTruthy from '@proton/utils/isTruthy';

import { QuickSettingsRemindersContext } from '../../containers/drawer/QuickSettingsRemindersContext';
import { useRecoveryIndicator } from '../useRecoveryIndicators';

/**
 * Quick settings are now part of the drawer.
 * Some elements might trigger the display of a dot on the quick settings button.
 * Once the notification has been seen by the user, the dot needs to disappear on the button.
 * The  role of this context is keep track of these values correctly across the application,
 * because the value might change after a user action within the drawer, involving a change on the setting button
 */
export default function useQuickSettingsReminders() {
    const quickSettingsNotificationContext = useContext(QuickSettingsRemindersContext);

    if (!quickSettingsNotificationContext) {
        throw new Error('Quick Settings reminders provider not initialized');
    }

    const { reminders } = quickSettingsNotificationContext;

    return reminders;
}

export const QuickSettingsRemindersProvider = ({ children }: { children: ReactNode }) => {
    const recoveryNotification = useRecoveryIndicator('quickSettings');

    const reminders: ThemeColor[] = [recoveryNotification?.color].filter(isTruthy);

    return (
        <QuickSettingsRemindersContext.Provider value={{ reminders }}>
            {children}
        </QuickSettingsRemindersContext.Provider>
    );
};
