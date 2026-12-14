import { c } from 'ttag';

/** Status line at the top of the notes of the gradient panel. */
export const FreeTrialGmailConnected = () => (
    <div className="flex flex-column gap-1">
        <div className="flex flex-nowrap items-center gap-2">
            <span
                className="bg-success w-custom h-custom rounded-full"
                style={{ '--w-custom': '0.625rem', '--h-custom': '0.625rem' }}
            />
            <span className="text-semibold">{c('Info').t`Gmail connected`}</span>
        </div>
        <span className="color-weak text-sm">{c('Info').t`Importing in the background.`}</span>
    </div>
);
