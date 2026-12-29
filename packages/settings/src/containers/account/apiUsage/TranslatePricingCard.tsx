import { c } from 'ttag';

import { TRANSLATE_API_CREDITS_PER_MILLION_CHARACTERS, formatCredits } from '@proton/lumo-usage/apiTokenPricing';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

/** The Translate API's price, up front: one rate, for the characters sent to translate */
const TranslatePricingCard = () => {
    const price = formatCredits(TRANSLATE_API_CREDITS_PER_MILLION_CHARACTERS);
    return (
        <section
            className="flex flex-column gap-2 p-4 mb-6 rounded-lg bg-weak"
            aria-labelledby="translate-pricing-title"
        >
            <h3 id="translate-pricing-title" className="m-0 text-rg text-bold">
                {c('Title').t`Pricing`}
            </h3>
            <p className="m-0">
                <span className="text-2xl text-semibold">{price}</span>{' '}
                <span className="color-weak">{c('Info').t`per 1 million characters`}</span>
            </p>
            <p className="m-0 text-sm color-weak">
                {c('Info')
                    .t`You pay only for the text you send to translate. Credits come out of your API balance, the same one the ${LUMO_SHORT_APP_NAME} API uses.`}
            </p>
        </section>
    );
};

export default TranslatePricingCard;
