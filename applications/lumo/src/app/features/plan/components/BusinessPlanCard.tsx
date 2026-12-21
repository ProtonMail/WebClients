import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Card } from '@proton/atoms/Card/Card';
import { PlanTierFeatureList } from '@proton/lumo-plans/components/PlanTierCard';
import { PLAN_NAMES, PLANS } from '@proton/payments/core/constants';
import { BRAND_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import { useLumoBusinessUrl } from '../../../upsells/components/B2BUpsellLink';

/** How organizations get Lumo. */
const getBusinessFeatures = () => {
    const workspacePremium = PLAN_NAMES[PLANS.BUNDLE_BIZ_2025];
    const lumoProfessional = PLAN_NAMES[PLANS.LUMO_BUSINESS];
    const mailProfessional = PLAN_NAMES[PLANS.MAIL_BUSINESS];
    const driveProfessional = PLAN_NAMES[PLANS.DRIVE_BUSINESS];

    return [
        {
            id: 'workspace-premium',
            // translator: Lumo comes with a business plan. Full sentence: "Lumo included in Proton Workspace Premium". ${BRAND_NAME} ${workspacePremium} is the plan name.
            text: c('lumo_2026: feature').t`${LUMO_SHORT_APP_NAME} included in ${BRAND_NAME} ${workspacePremium}`,
        },
        {
            id: 'lumo-professional-addon',
            // translator: Organizations on Mail Professional or Drive Professional can add Lumo Professional to their plan. All three are plan names.
            text: c('lumo_2026: feature')
                .t`${lumoProfessional} add-on for ${mailProfessional} and ${driveProfessional}`,
        },
        {
            id: 'admin-controls',
            // translator: Organization administrators decide who can use Lumo and how many API credits they get.
            text: c('lumo_2026: feature').t`Admins manage access and API credits`,
        },
    ];
};

interface BusinessPlanCardProps {
    /**
     * Alone in its row: the pitch and action on one side, the features on the other. Otherwise laid out like
     * `PlanTierCard`, with empty price rows, so it lines up with the plan card next to it.
     */
    wide?: boolean;
}

/** Points Ultra subscribers, who have no personal plan left to buy, to Lumo's business plans. */
export const BusinessPlanCard = ({ wide = false }: BusinessPlanCardProps) => {
    const href = useLumoBusinessUrl();
    const features = getBusinessFeatures();

    const header = (
        <div className="flex flex-column flex-nowrap gap-1.5">
            <h3 className="m-0 lumo-title-large">{c('lumo_2026:Title').t`${LUMO_SHORT_APP_NAME} for business`}</h3>
            <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                {
                    // translator: Short description of Lumo's business plans, on a card next to the user's plan.
                    c('lumo_2026: Info').t`For teams and organizations`
                }
            </p>
        </div>
    );
    const action = (
        <ButtonLike
            as="a"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            shape="outline"
            color="weak"
            fullWidth={!wide}
            className="lumo-plan-tier-card__action inline-flex items-center justify-center gap-2"
        >
            <LumoIcon name="ExternalLink" size={16} aria-hidden="true" />
            {c('collider_2025:Action').t`Check out business plans`}
        </ButtonLike>
    );

    if (wide) {
        return (
            <Card
                as="section"
                background={false}
                padded={false}
                rounded="xl"
                className="lumo-business-plan-card--wide min-w-0 p-5 text-break lumo-border-mid lumo-bg-panel"
            >
                <div className="flex flex-column flex-nowrap items-start gap-4">
                    {header}
                    {action}
                </div>
                <PlanTierFeatureList
                    features={features}
                    className="unstyled flex flex-column flex-nowrap gap-3 m-0 lumo-body-medium"
                />
            </Card>
        );
    }

    return (
        <Card
            as="section"
            background={false}
            padded={false}
            rounded="xl"
            className="lumo-plan-tier-card relative flex flex-column flex-nowrap gap-6 min-w-0 px-5 py-7 text-break lumo-border-mid lumo-bg-panel"
        >
            {header}

            <div className="lumo-plan-tier-card__pricing" />

            {action}

            <PlanTierFeatureList
                features={features}
                className="lumo-plan-tier-card__features unstyled flex flex-column flex-nowrap gap-3 m-0 lumo-body-medium"
            />
        </Card>
    );
};
