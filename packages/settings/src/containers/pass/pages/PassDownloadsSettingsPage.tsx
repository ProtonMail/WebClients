import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { usePlans } from '@proton/account/plans/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useApi } from '@proton/app-context/useApi';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { DashboardGrid, DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import PromotionButton from '@proton/components/components/button/PromotionButton/PromotionButton';
import DownloadClientCard from '@proton/components/components/downloadClientCard/DownloadClientCard';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { PromotionBanner } from '@proton/components/containers/banner/PromotionBanner';
import { SettingsCardMaxWidth } from '@proton/components/containers/layout/interface';
import { getTelemetryUserTier } from '@proton/components/helpers/getTelemetryUserTier';
import { mapTelemetryOsVersionWithStore } from '@proton/components/helpers/mapTelemetryOsVersionWithStore';
import { IcBrandProtonPassFilled } from '@proton/icons/icons/IcBrandProtonPassFilled';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import { clients } from '@proton/pass/clients';
import { Clients } from '@proton/pass/constants';
import { getCheckoutPath } from '@proton/payments/core/checkout';
import { PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { TelemetryAccountDashboardEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { APPS, PASS_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import { hasPassLifetime, hasPassViaSimpleLogin } from '@proton/shared/lib/user/helpers';

import androidLogo from './logos/android.svg';
import braveLogo from './logos/brave.svg';
import chromeLogo from './logos/chrome.svg';
import cliLogo from './logos/cli.svg';
import edgeLogo from './logos/edge.svg';
import firefoxLogo from './logos/firefox.svg';
import iosLogo from './logos/ios.svg';
import linuxLogo from './logos/linux.svg';
import macosLogo from './logos/macos.svg';
import safariLogo from './logos/safari.svg';
import windowsLogo from './logos/windows.svg';

const logos: Record<Clients, string> = {
    [Clients.Windows]: windowsLogo,
    [Clients.macOS]: macosLogo,
    [Clients.Linux]: linuxLogo,
    [Clients.Android]: androidLogo,
    [Clients.iOS]: iosLogo,
    [Clients.Chrome]: chromeLogo,
    [Clients.Brave]: braveLogo,
    [Clients.Firefox]: firefoxLogo,
    [Clients.Edge]: edgeLogo,
    [Clients.Safari]: safariLogo,
    [Clients.CLI]: cliLogo,
};

// These links download the installer; the others open a store or web page
const directDownloads = new Set([Clients.Windows, Clients.macOS]);

// Their logos are black, so they're inverted in dark themes
const darkLogos = new Set([Clients.macOS, Clients.iOS]);

type Section = { header: string; platforms: Clients[] };

const getPassPlusUpgradePath = () => getCheckoutPath({ plan: PLANS.PASS });

const UpgradeBanner = ({ passPlusPlanName, className }: { passPlusPlanName: string; className?: string }) => {
    return (
        <PromotionBanner
            className={className}
            rounded="xl"
            mode="banner"
            contentCentered={false}
            description={
                // translator: Variable here is a plan name
                c('Upgrade').t`Upgrade to ${passPlusPlanName} to get unlimited hide-my-email aliases`
            }
            cta={
                // Full width when the banner stacks on narrow screens
                <ButtonLike color="norm" as={SettingsLink} path={getPassPlusUpgradePath()} fullWidth>
                    {c('Action').t`Upgrade`}
                </ButtonLike>
            }
        />
    );
};

const PaidDownloadClientTitle = ({ title }: { title: string }) => {
    return (
        <div className="flex items-center justify-center gap-2">
            <div>{title}</div>
            <Tooltip title={c('Label').t`Only available on ${PASS_SHORT_APP_NAME} paid plans`} openDelay={200}>
                <PromotionButton
                    as={SettingsLink}
                    path={getPassPlusUpgradePath()}
                    aria-label={c('Action').t`Upgrade`}
                    iconComponent={IcBrandProtonPassFilled}
                    size="small"
                    className="flex items-center px-2 py-1"
                >
                    <IcPlus size={2.5} className="shrink-0" />
                </PromotionButton>
            </Tooltip>
        </div>
    );
};

const PassDownloadsSettingsPage = () => {
    const api = useApi();
    const [user] = useUser();
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();
    const [plansResult, loadingPlans] = usePlans();

    const passPlan = plansResult?.plans?.find(({ Name }) => Name === PLANS.PASS);
    const showUpsell = !loadingPlans && user.isFree && passPlan && !hasPassLifetime(user);
    // Free users see the CLI as an upsell. Lifetime and SimpleLogin users get Pass outside a subscription
    const showCli =
        user.isFree ||
        hasPassLifetime(user) ||
        hasPassViaSimpleLogin(user) ||
        (!loadingEntitlements && entitlements.hasEntitlement(EntitlementName.PassCli));

    const handleDownloadClick = (destination: string) => {
        void sendTelemetryReport({
            api,
            delay: false,
            event: TelemetryAccountDashboardEvents.downloadCtaClick,
            measurementGroup: TelemetryMeasurementGroups.accountDashboard,
            dimensions: {
                app: APPS.PROTONPASS,
                download_destination: mapTelemetryOsVersionWithStore(destination),
                user_tier: getTelemetryUserTier(user),
            },
        });
    };

    const sections: Section[] = [
        {
            header: c('Title').t`Browser extensions`,
            platforms: [Clients.Chrome, Clients.Firefox, Clients.Brave, Clients.Edge, Clients.Safari],
        },
        { header: c('Title').t`Mobile`, platforms: [Clients.Android, Clients.iOS] },
        {
            header: c('Title').t`Desktop`,
            platforms: [Clients.Windows, Clients.macOS, Clients.Linux, ...(showCli ? [Clients.CLI] : [])],
        },
    ];

    return (
        <>
            {showUpsell && (
                <div className="max-w-custom mb-6" style={{ '--max-w-custom': SettingsCardMaxWidth.Narrow }}>
                    <UpgradeBanner passPlusPlanName={passPlan.Title} />
                </div>
            )}
            {sections.map(({ header, platforms }) => (
                <DashboardGrid key={header} columns={5} className="mb-20">
                    <DashboardGridSectionHeader title={header} />
                    {platforms.map((platform) => {
                        const { icon, link } = clients[platform];
                        if (!link) {
                            return null;
                        }

                        const title =
                            platform === Clients.CLI && showUpsell ? (
                                <PaidDownloadClientTitle title={clients[platform].title} />
                            ) : (
                                clients[platform].title
                            );
                        return (
                            <DownloadClientCard
                                key={clients[platform].title}
                                title={title}
                                srTitle={clients[platform].title}
                                icon={icon}
                                logo={logos[platform]}
                                logoClassName={darkLogos.has(platform) ? 'dark:invert' : undefined}
                                external={!directDownloads.has(platform)}
                                link={link}
                                onClick={() => handleDownloadClick(Clients[platform])}
                                variant="dashboard"
                            />
                        );
                    })}
                </DashboardGrid>
            ))}
        </>
    );
};

export default PassDownloadsSettingsPage;
