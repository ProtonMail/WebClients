import type { ReactNode } from 'react';

import { c } from 'ttag';

import { SettingsCardBody } from '@proton/components/containers/account/SettingsCardSection';
import { PrivateMainSettingsAreaBase } from '@proton/components/containers/layout/PrivateMainSettingsArea';
import type { SettingsAreaConfig, SettingsCardMaxWidth } from '@proton/components/containers/layout/interface';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import errorImg from '@proton/styles/assets/img/errors/error-generic.svg';
import type { FeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

interface Props {
    config: SettingsAreaConfig;
    maintenanceFlag: FeatureFlag;
    isSubsection?: boolean;
    children: ReactNode;
    /** Match the layout of the page in maintenance */
    variant?: SettingsLayoutVariant;
    maxWidth?: SettingsCardMaxWidth;
}

const MaintenanceLayout = ({ card = false }: { card?: boolean }) => {
    return (
        <div
            className={clsx('text-center', card ? 'py-4' : 'max-w-custom border rounded-xl p-8')}
            style={card ? undefined : { '--max-w-custom': '24em' }}
        >
            <img
                src={errorImg}
                alt={c('Maintenance mode').t`This feature is temporarily unavailable`}
                className="mb-4"
            />
            <h2 className="text-semibold text-rg m-0 mb-2">{c('Maintenance mode')
                .t`This feature is temporarily unavailable`}</h2>
            <p className="m-0">{c('Maintenance mode').t`Please check back in a few minutes.`}</p>
        </div>
    );
};

export const SettingsMaintenanceLayoutWrapper = ({
    config,
    isSubsection,
    children,
    maintenanceFlag,
    variant = SettingsLayoutVariant.Default,
    maxWidth,
}: Props) => {
    const isInMaintenance = useFlag(maintenanceFlag);

    if (isInMaintenance) {
        const isCard = variant === SettingsLayoutVariant.Card;
        const maintenance = isCard ? (
            // The card fills its parent's height, so it needs a parent sized by its content
            <div>
                <SettingsCardBody>
                    <MaintenanceLayout card />
                </SettingsCardBody>
            </div>
        ) : (
            <MaintenanceLayout />
        );

        return isSubsection ? (
            maintenance
        ) : (
            <PrivateMainSettingsAreaBase
                title={config.text}
                description={config.description}
                variant={variant}
                maxWidth={maxWidth}
            >
                {maintenance}
            </PrivateMainSettingsAreaBase>
        );
    }

    return <>{children}</>;
};
