import { CountryFlagAndName } from '@proton/components/components/country/CountryFlagAndName';
import { getLocalizedCountryByAbbr } from '@proton/payments/core/countries';

import type { GatewayLogical } from '../../../types/Gateway';
import { useGatewaysChartViewContext } from './GatewaysChartViewContext';

interface Props {
    logical: GatewayLogical;
}

export const ServerFlagAndPlace = ({ logical }: Props) => {
    const { countryOptions, locations } = useGatewaysChartViewContext();
    const countryName = getLocalizedCountryByAbbr(logical.ExitCountry, countryOptions);
    const city =
        locations.find((location) => location.Country === logical.ExitCountry && location.City === logical.City)
            ?.TranslatedCity || logical.City;
    const place = city ? `${countryName} - ${city}` : countryName;

    return (
        <CountryFlagAndName countryCode={logical.ExitCountry} countryName={place} alt="" className="m-0 keep-left" />
    );
};
