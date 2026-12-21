import { c } from 'ttag';

import { TRANSLATE_API_CREDITS_PER_MILLION_CHARACTERS, formatCredits } from '@proton/lumo-usage/apiTokenPricing';

/** The Translate API's price: input characters only, as that's all it bills */
const TranslatePricingCard = () => (
    <section className="flex flex-column gap-2 p-4 mb-6 rounded-lg bg-weak" aria-labelledby="translate-pricing-title">
        <h3 id="translate-pricing-title" className="m-0 text-rg text-bold">
            {c('Title').t`Pay as you go`}
        </h3>
        <p className="m-0 text-sm color-weak">
            {c('Info').t`Pay only for the characters you send to translate. Prices in credits per 1M characters.`}
        </p>
        <dl className="m-0 flex justify-space-between gap-4">
            <dt>{c('Label').t`Input`}</dt>
            <dd className="m-0 text-semibold">{formatCredits(TRANSLATE_API_CREDITS_PER_MILLION_CHARACTERS)}</dd>
        </dl>
    </section>
);

export default TranslatePricingCard;
