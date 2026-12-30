import type { ReactNode } from 'react';
import { useEffect, useMemo } from 'react';

import { KEY_TRANSPARENCY_REMINDER_UPDATE } from '@proton/account/kt/reminderEvent';
import { useUser } from '@proton/account/user/hooks';
import type { ThemeColor } from '@proton/colors/types';
import { QuickSettingsRemindersContext } from '@proton/components/containers/drawer/QuickSettingsRemindersContext';
import useQuickSettingsReminders from '@proton/components/hooks/drawer/useQuickSettingsReminders';
import useLocalState from '@proton/components/hooks/useLocalState';
import isTruthy from '@proton/utils/isTruthy';

import useKeyTransparencyNotification from './useKeyTransparencyNotification';

interface Props {
    children: ReactNode;
}

/** Adds the key transparency reminder to the ones of the surrounding QuickSettingsRemindersProvider */
const KeyTransparencyRemindersProvider = ({ children }: Props) => {
    const [user] = useUser();
    const defaultReminders = useQuickSettingsReminders();

    const [keyTransparencyNotificationSeen, setKeyTransparencyNotificationSeen] = useLocalState(
        false,
        `${user.ID || 'item'}-seen-key-transparency-notification`
    );

    const keyTransparencyNotification = useKeyTransparencyNotification();
    const reminders: ThemeColor[] = useMemo(() => {
        const keyTransparencyReminder: ThemeColor | undefined =
            keyTransparencyNotification && !keyTransparencyNotificationSeen ? keyTransparencyNotification : undefined;

        return [keyTransparencyReminder, ...defaultReminders].filter(isTruthy);
    }, [keyTransparencyNotification, keyTransparencyNotificationSeen, defaultReminders]);

    useEffect(() => {
        const updateKeyTransparencyReminder = (event: CustomEvent<{ value: boolean }>) => {
            setKeyTransparencyNotificationSeen(event.detail.value);
        };

        document.addEventListener(KEY_TRANSPARENCY_REMINDER_UPDATE, updateKeyTransparencyReminder as EventListener);
        return () => {
            document.removeEventListener(
                KEY_TRANSPARENCY_REMINDER_UPDATE,
                updateKeyTransparencyReminder as EventListener
            );
        };
    }, [setKeyTransparencyNotificationSeen]);

    return (
        <QuickSettingsRemindersContext.Provider
            value={{
                reminders,
            }}
        >
            {children}
        </QuickSettingsRemindersContext.Provider>
    );
};

export default KeyTransparencyRemindersProvider;
