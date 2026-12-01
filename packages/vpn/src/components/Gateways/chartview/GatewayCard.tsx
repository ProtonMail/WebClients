import { Card } from '@proton/atoms/Card/Card';
import { CountryFlagAndName } from '@proton/components/components/country/CountryFlagAndName';
import { getLocalizedCountryByAbbr } from '@proton/payments/core/countries';

import type { Gateway } from '../../../types/Gateway';
import { useGatewaysChartViewContext } from './GatewaysChartViewContext';

interface Props {
    gateway: Gateway;
}

export const GatewayCard = ({ gateway }: Props) => {
    const { countryOptions } = useGatewaysChartViewContext();

    const logicalServerPair = (gateway.Logicals ?? []).flatMap((logical) =>
        (logical.Servers ?? []).map((server) => ({ logical, server }))
    );

    return (
        <Card as="section" rounded="xl" bordered={false} aria-label={gateway.Name} className="flex flex-column gap-4">
            <h3 className="text-lg text-semibold text-ellipsis" title={gateway.Name}>
                {gateway.Name}
            </h3>

            {logicalServerPair.length > 0 && (
                <ul className="unstyled">
                    {logicalServerPair.map(({ logical, server }) => {
                        const countryName = getLocalizedCountryByAbbr(logical.ExitCountry, countryOptions);
                        const place = logical.City ? `${countryName} - ${logical.City}` : countryName;

                        return (
                            <li key={server.ID}>
                                <CountryFlagAndName countryCode={logical.ExitCountry} countryName={place} />
                                <span className="user-select">{server.ExitIPv4}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Card>
    );
};
