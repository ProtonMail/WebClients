import { c } from 'ttag';

import Time from '@proton/components/components/time/Time';
import type { IconComponent } from '@proton/icons/component';
import { IcClock } from '@proton/icons/icons/IcClock';
import { IcDesktop } from '@proton/icons/icons/IcDesktop';
import { IcDevices } from '@proton/icons/icons/IcDevices';
import { IcGlobe } from '@proton/icons/icons/IcGlobe';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { IcMapPin } from '@proton/icons/icons/IcMapPin';
import { IcServers } from '@proton/icons/icons/IcServers';

import type { SessionVerificationRequest } from './slice';

const DETAIL_ICONS: Record<string, IconComponent> = {
    device: IcDesktop,
    location: IcMapPin,
    isp: IcServers,
    ip: IcGlobe,
};

interface Props {
    request: SessionVerificationRequest;
}

// The backend filters, localizes and orders `Details` by the user's settings
const SessionVerificationDetails = ({ request }: Props) => {
    const items = [
        {
            Icon: IcClock,
            label: c('Header').t`Time`,
            value: <Time format="PPp">{request.Time}</Time>,
        },
        {
            Icon: IcDevices,
            label: c('Header').t`App`,
            value: request.LocalizedClientName || c('Info').t`Unknown app`,
        },
        ...request.Details.map(({ Icon, Title, Value }) => ({
            Icon: DETAIL_ICONS[Icon] ?? IcInfoCircle,
            label: Title,
            value: Icon === 'ip' ? <code>{Value}</code> : Value,
        })),
    ];

    return (
        <>
            <div className="border border-weak rounded">
                {items.map(({ Icon, label, value }, index) => (
                    <div key={label}>
                        {index > 0 && <hr className="border-weak border-bottom m-0" />}
                        <div className="flex flex-nowrap items-center gap-4 px-4 py-3">
                            <Icon className="color-weak shrink-0" size={5} />
                            <div className="flex flex-column">
                                <span className="color-weak text-sm">{label}</span>
                                <span className="text-semibold text-break">{value}</span>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
            {request.Details.length === 0 && (
                <p className="color-weak text-sm mt-2 mb-0">
                    {c('Info')
                        .t`No device or location details are available for this sign-in. Only confirm if you're signing in right now.`}
                </p>
            )}
        </>
    );
};

export default SessionVerificationDetails;
