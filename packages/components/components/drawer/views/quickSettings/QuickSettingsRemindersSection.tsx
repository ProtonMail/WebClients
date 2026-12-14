import { useMemo } from 'react';

import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import isTruthy from '@proton/utils/isTruthy';

import { useRecoveryIndicator } from '../../../../hooks/useRecoveryIndicators';
import useSettingsLink from '../../../link/useSettingsLink';
import DrawerAppSection from '../shared/DrawerAppSection';
import DrawerNgcInset from '../shared/DrawerNgcInset';
import QuickSettingsReminder from './QuickSettingsReminder';
import type { QuickSettingsReminders } from './interface';

interface Props {
    inAppReminders?: QuickSettingsReminders[];
}
const QuickSettingsRemindersSection = ({ inAppReminders = [] }: Props) => {
    const goToSettings = useSettingsLink();

    const insideDropdownRecoveryNotification = useRecoveryIndicator('quickSettings');

    const reminders: QuickSettingsReminders[] = useMemo(() => {
        const recoveryNotificationReminder: QuickSettingsReminders | undefined = insideDropdownRecoveryNotification
            ? {
                  text: insideDropdownRecoveryNotification.text,
                  icon: IcExclamationCircleFilled,
                  color: insideDropdownRecoveryNotification.color,
                  callback: () => goToSettings(insideDropdownRecoveryNotification.path),
                  testID: 'recovery',
              }
            : undefined;

        return [...inAppReminders, recoveryNotificationReminder].filter(isTruthy);
    }, [insideDropdownRecoveryNotification, inAppReminders]);

    if (reminders.length === 0) {
        return null;
    }

    return (
        <DrawerAppSection>
            <DrawerNgcInset>
                {reminders.map((reminder) => {
                    return (
                        <QuickSettingsReminder
                            reminder={reminder}
                            key={reminder.text}
                            data-testid={`drawer-quick-settings:${reminder.testID}-button`}
                        />
                    );
                })}
            </DrawerNgcInset>
        </DrawerAppSection>
    );
};

export default QuickSettingsRemindersSection;
