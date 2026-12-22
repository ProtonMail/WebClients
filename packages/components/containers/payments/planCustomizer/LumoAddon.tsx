import { type ReactElement, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcBrandLumo } from '@proton/icons/icons/IcBrandLumo';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import useSubscriptionModalTelemetry from '@proton/payments-hooks/telemetry/useSubscriptionModalTelemetry';
import type { PaymentTelemetryContext } from '@proton/payments/telemetry/helpers';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import { BRAND_NAME, LUMO_APP_NAME } from '@proton/shared/lib/constants';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import { CondensedAddonRow } from './CondensedAddonRow';
import { NumberCustomiser, type NumberCustomiserProps } from './NumberCustomiser';

const getLumoAddonDescription = () =>
    c('collider_2025: Info')
        .t`${LUMO_APP_NAME} is a privacy-first AI that helps you get more done while keeping your data secure. Unlock its full potential and enjoy early access to new features as they’re introduced.`;

const LumoAddonBanner = ({ onClick, price }: { onClick: () => void; price: ReactElement }) => (
    <div
        className="border p-4 flex flex-column lg:flex-row gap-2 flex-nowrap items-start lg:items-center rounded-lg"
        data-testid="lumo-addon-banner"
    >
        <div className="w-full">
            <p className="m-0 mb-1 text-lg">
                <strong className="block lg:inline">{c('collider_2025: Info').t`Add ${LUMO_APP_NAME}`}</strong>{' '}
                {c('mail_signup_2024: Info').jt`for ${price}`}
            </p>
            <p className="m-0 text-sm color-weak">{getLumoAddonDescription()}</p>
        </div>
        <Button color="norm" shape="outline" className="shrink-0 flex items-center gap-1" pill onClick={onClick}>
            <IcPlus className="shrink-0" />
            <span data-testid="lumo-addon-banner-add-button">{c('Action').t`Add`}</span>
        </Button>
    </div>
);

interface LumoAddonProps extends Omit<NumberCustomiserProps, 'label' | 'tooltip'> {
    price: ReactElement;
    addon: Plan;
    onAddLumo: () => void;
    telemetryContext: PaymentTelemetryContext;
    condensed?: boolean;
}

const LumoAddon = ({ price, onAddLumo, value, telemetryContext, condensed = false, ...rest }: LumoAddonProps) => {
    const { reportAddLumo } = useSubscriptionModalTelemetry();
    const scribeToLumo = useFlag(MailFeatureFlag.ScribeToLumo);

    const [showLumoBanner, setShowLumoBanner] = useState(value === 0);

    const handleAdd = () => {
        setShowLumoBanner(false);
        onAddLumo();
        void reportAddLumo();
        checkoutTelemetry.reportAddLumo({ context: telemetryContext });
    };

    if (showLumoBanner) {
        if (condensed) {
            return (
                <CondensedAddonRow
                    icon={<IcBrandLumo size={5} />}
                    name={LUMO_APP_NAME}
                    subtitle={c('collider_2025: Info').t`Privacy-first AI assistant`}
                    price={price}
                    description={getLumoAddonDescription()}
                    onAdd={handleAdd}
                    testId="lumo-addon-row"
                />
            );
        }

        return (
            <div>
                <LumoAddonBanner price={price} onClick={handleAdd} />
            </div>
        );
    }

    return (
        <NumberCustomiser
            label={LUMO_APP_NAME}
            value={value}
            tooltip={
                scribeToLumo
                    ? c('Info').t`${LUMO_APP_NAME} includes the writing assistant`
                    : c('Info').t`${LUMO_APP_NAME} includes ${BRAND_NAME} Scribe writing assistant`
            }
            {...rest}
        />
    );
};

export default LumoAddon;
