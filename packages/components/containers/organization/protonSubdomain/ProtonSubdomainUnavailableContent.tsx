import { c } from 'ttag';

import { BRAND_NAME } from '@proton/shared/lib/constants';

/**
 * Shown when the apex could not be read. Without it the form renders a name field whose suffix is a bare dot and
 * a submit button that can never be enabled, with nothing on screen saying why.
 */
const ProtonSubdomainUnavailableContent = () => {
    return (
        <p className="m-0" role="alert">
            {c('Error')
                .t`${BRAND_NAME} subdomains are unavailable right now. Please try again later, or connect a domain you own.`}
        </p>
    );
};

export default ProtonSubdomainUnavailableContent;
