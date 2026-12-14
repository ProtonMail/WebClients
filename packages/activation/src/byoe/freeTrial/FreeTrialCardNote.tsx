import { c, msgid } from 'ttag';

import { MAIL_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import type { FreeTrialPlan } from './useFreeTrialPlan';

interface MeterProps {
    label: string;
    value: string;
    /** Share of the bar that is filled, from 0 to 1. */
    ratio: number;
    highlighted?: boolean;
}

const Meter = ({ label, value, ratio, highlighted = false }: MeterProps) => (
    <div className="flex flex-column gap-2">
        <div
            className={`flex flex-nowrap justify-space-between text-sm ${highlighted ? 'color-primary' : 'color-weak'}`}
        >
            <span className={highlighted ? 'text-semibold' : undefined}>{label}</span>
            <span>{value}</span>
        </div>
        <div className="w-full h-custom rounded-full" style={{ '--h-custom': '0.375rem' }}>
            <div
                className={`h-full rounded-full ${highlighted ? 'bg-primary' : 'free-trial-byoe-note-free'}`}
                style={{ inlineSize: `${ratio * 100}%` }}
            />
        </div>
    </div>
);

type Props = Pick<FreeTrialPlan, 'plusStorageBytes' | 'plusAddresses' | 'freeStorageBytes'>;

/** Right side of the card step: the "Gmail connected" note with the storage the import needs. */
export const FreeTrialCardNote = ({ plusStorageBytes, plusAddresses, freeStorageBytes }: Props) => (
    <div
        className="free-trial-byoe-note flex flex-column gap-4 w-full max-w-custom px-6 pt-4 pb-6 rounded-xl"
        style={{ '--max-w-custom': '18.5rem' }}
        aria-hidden="true"
    >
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
        <hr className="m-0 border-weak" />
        <span className="text-semibold">{c('Title').t`Storage for your import`}</span>
        {plusStorageBytes !== undefined && (
            <>
                <Meter
                    label={c('Label').t`Free`}
                    value={humanSize({ bytes: freeStorageBytes, fraction: 0 })}
                    ratio={freeStorageBytes / plusStorageBytes}
                />
                <Meter
                    label={`${MAIL_SHORT_APP_NAME} Plus`}
                    value={humanSize({ bytes: plusStorageBytes, fraction: 0 })}
                    ratio={1}
                    highlighted
                />
            </>
        )}
        {plusAddresses !== undefined && (
            <span className="color-primary text-sm">
                {c('Info').ngettext(
                    msgid`+ ${plusAddresses} address and your own domain`,
                    `+ ${plusAddresses} addresses and your own domain`,
                    plusAddresses
                )}
            </span>
        )}
    </div>
);
