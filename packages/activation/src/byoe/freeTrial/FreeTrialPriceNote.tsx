import { c } from 'ttag';

interface Props {
    /** Already formatted in the currency of the user. Nothing is shown until the price is known. */
    monthlyPrice: string | undefined;
}

/** What the trial costs once it is over. Shared by the modals so the translation is written only once. */
export const FreeTrialPriceNote = ({ monthlyPrice }: Props) => {
    if (!monthlyPrice) {
        return null;
    }

    return (
        <p className="m-0 color-weak text-sm text-center">{c('Description')
            .t`Then ${monthlyPrice}/month. Cancel anytime.`}</p>
    );
};
