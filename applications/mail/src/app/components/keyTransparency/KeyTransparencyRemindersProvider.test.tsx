import { useContext } from 'react';

import { act, render, screen } from '@testing-library/react';

import { KEY_TRANSPARENCY_REMINDER_UPDATE } from '@proton/account/kt/reminderEvent';
import { mockUseUser } from '@proton/account/testing/mockUseUser';
import { ThemeColor } from '@proton/colors/types';
import { QuickSettingsRemindersContext } from '@proton/components/containers/drawer/QuickSettingsRemindersContext';

import KeyTransparencyRemindersProvider from './KeyTransparencyRemindersProvider';
import useKeyTransparencyNotification from './useKeyTransparencyNotification';

vi.mock('./useKeyTransparencyNotification');

const Reminders = () => {
    const context = useContext(QuickSettingsRemindersContext);
    return <span data-testid="reminders">{context?.reminders.join(',')}</span>;
};

const renderProvider = (reminders: ThemeColor[] = []) => {
    render(
        <QuickSettingsRemindersContext.Provider value={{ reminders }}>
            <KeyTransparencyRemindersProvider>
                <Reminders />
            </KeyTransparencyRemindersProvider>
        </QuickSettingsRemindersContext.Provider>
    );
};

/** Opening the key transparency details sends `true`, a successful self-audit sends `false` */
const sendReminderUpdate = (value: boolean) => {
    act(() => {
        document.dispatchEvent(new CustomEvent(KEY_TRANSPARENCY_REMINDER_UPDATE, { detail: { value } }));
    });
};

describe('KeyTransparencyRemindersProvider', () => {
    beforeEach(() => {
        window.localStorage.clear();
        mockUseUser([{ ID: 'user' }]);
        vi.mocked(useKeyTransparencyNotification).mockReturnValue(ThemeColor.Danger);
    });

    it('hides the key transparency reminder once the user has seen the details', () => {
        renderProvider();
        expect(screen.getByTestId('reminders')).toHaveTextContent(ThemeColor.Danger);

        sendReminderUpdate(true);

        expect(screen.getByTestId('reminders')).toBeEmptyDOMElement();
    });

    it('shows the key transparency reminder again after the next successful audit', () => {
        renderProvider();
        sendReminderUpdate(true);

        sendReminderUpdate(false);

        expect(screen.getByTestId('reminders')).toHaveTextContent(ThemeColor.Danger);
    });

    it('keeps the other reminders', () => {
        renderProvider([ThemeColor.Warning]);
        expect(screen.getByTestId('reminders')).toHaveTextContent(`${ThemeColor.Danger},${ThemeColor.Warning}`);

        sendReminderUpdate(true);

        expect(screen.getByTestId('reminders')).toHaveTextContent(ThemeColor.Warning);
    });
});
