import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { getZoneManagerDetails } from '@proton/shared/lib/domains/zoneManagerDetails';
import type { ZoneManager } from '@proton/shared/lib/domains/zoneManagers';

interface Props {
    zoneManager: ZoneManager;
    domainName: string;
}

const DnsSettingsLink = ({ zoneManager, domainName }: Props) => {
    const { name: providerName, getDnsConsoleUrl } = getZoneManagerDetails(zoneManager);
    const dnsSettingsLink = (
        <Href href={getDnsConsoleUrl(domainName)} key="dns-settings">
            {c('Link').t`${providerName} DNS settings`}
        </Href>
    );

    return <p className="mt-4 mb-0">{c('Info').jt`Open your ${dnsSettingsLink} to add the records`}</p>;
};

export default DnsSettingsLink;
