import { c } from 'ttag';

import { SettingsToggleRow } from '@proton/components/containers/account/SettingsToggleRow';
import { useUpdateMailSetting } from '@proton/mail/hooks/useUpdateMailSetting';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { MAIL_APP_NAME } from '@proton/shared/lib/constants';

const TOGGLE_ID = 'byoe-new-message-reminder-toggle';
const DESCRIPTION_ID = 'byoe-new-message-reminder-description';

const ByoeReminderToggle = () => {
    const [mailSettings, mailSettingsLoading] = useMailSettings();
    const { update, loading } = useUpdateMailSetting();

    return (
        <div className="flex flex-column flex-nowrap gap-2">
            <SettingsToggleRow
                id={TOGGLE_ID}
                label={
                    <SettingsToggleRow.Label>{c('BYOE reminder')
                        .t`Private email reminders in Gmail`}</SettingsToggleRow.Label>
                }
                toggle={
                    <SettingsToggleRow.Toggle
                        aria-describedby={DESCRIPTION_ID}
                        checked={!!mailSettings?.ByoeNewMessageReminder}
                        loading={loading || mailSettingsLoading}
                        onChange={({ target }) => {
                            update('ByoeNewMessageReminder', target.checked);
                        }}
                    />
                }
            />
            {/* Under the title and toggle, at full width, so the toggle lines up with the title */}
            <div
                id={DESCRIPTION_ID}
                className="flex flex-column gap-1 max-w-custom"
                style={{ '--max-w-custom': '43em' }}
            >
                <SettingsToggleRow.Description>
                    {c('BYOE reminder')
                        .t`Don’t miss private emails while you still check Gmail. Emails from other ${MAIL_APP_NAME} users stay in ${MAIL_APP_NAME}, so we’ll remind you in Gmail with the subject and a link.`}
                </SettingsToggleRow.Description>
                <SettingsToggleRow.Description>
                    {c('BYOE reminder').t`Applies to all your connected Gmail addresses.`}
                </SettingsToggleRow.Description>
            </div>
        </div>
    );
};

export default ByoeReminderToggle;
