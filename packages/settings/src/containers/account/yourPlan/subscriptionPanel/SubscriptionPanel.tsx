import { useMemo } from 'react';

import { c } from 'ttag';

import { useEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { Badge } from '@proton/atoms/Badge/Badge';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Meter from '@proton/components/components/progress/Meter';
import StripedItem from '@proton/components/components/stripedList/StripedItem';
import { StripedList } from '@proton/components/components/stripedList/StripedList';
import Time from '@proton/components/components/time/Time';
import PassSwitchToBasicPrompt from '@proton/components/containers/pass/dashboard/PassSwitchToBasicPrompt';
import type { Upsell } from '@proton/components/containers/payments/subscription/helpers/dashboard-upsells';
import {
    getSubscriptionPanelText,
    upsellsShowB2BUsersRow,
} from '@proton/components/containers/payments/subscription/helpers/subscriptionPanelHelpers';
import Panel from '@proton/components/containers/payments/subscription/panels/Panel';
import LearnMoreModal from '@proton/components/containers/topBanners/LearnMoreModal';
import { IcBrandProtonVpn } from '@proton/icons/icons/IcBrandProtonVpn';
import { IcCalendarCheckmark } from '@proton/icons/icons/IcCalendarCheckmark';
import { IcEarth } from '@proton/icons/icons/IcEarth';
import { IcEnvelope } from '@proton/icons/icons/IcEnvelope';
import { IcGlobe } from '@proton/icons/icons/IcGlobe';
import { IcMeetCamera } from '@proton/icons/icons/IcMeetCamera';
import { IcPenSparks } from '@proton/icons/icons/IcPenSparks';
import { IcPlay } from '@proton/icons/icons/IcPlay';
import { IcServers } from '@proton/icons/icons/IcServers';
import { IcShield } from '@proton/icons/icons/IcShield';
import { IcSpeechBubble } from '@proton/icons/icons/IcSpeechBubble';
import { IcStorage } from '@proton/icons/icons/IcStorage';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { getBasicFeatures, getVersionHistory } from '@proton/payments-hooks/features/drive';
import { getPassKeys, getSentinel, getSupport } from '@proton/payments-hooks/features/highlights';
import {
    getLumoFree2026Features,
    getLumoFreeFeatures,
    getLumoPlusFeatures,
} from '@proton/payments-hooks/features/lumo';
import {
    PAID_MAX_PARTICIPANTS,
    getMeetBusinessFeatures,
    getMeetFreeFeatures,
} from '@proton/payments-hooks/features/meet';
import {
    FREE_PASS_ALIASES,
    FREE_VAULTS,
    FREE_VAULT_SHARING,
    PASS_BASIC_ALIASES,
    PASS_BASIC_DEVICES,
    PASS_BASIC_VAULTS,
    PASS_PLUS_VAULTS,
    PASS_PLUS_VAULT_SHARING,
    get2FAAuthenticator,
    getDarkWebMonitoring,
    getDevices,
    getHideMyEmailAliases,
    getLinkSharing,
    getLoginsAndNotes,
    getPassAdminPanel,
    getPasswordManager,
    getProtonPassFeature,
    getSecureVaultSharing,
    getVaultSharing,
    getVaults,
} from '@proton/payments-hooks/features/pass';
import { getNetShield, getVPNConnectionsFeature } from '@proton/payments-hooks/features/vpn';
import { ADDON_PREFIXES, CYCLE, PLANS } from '@proton/payments/core/constants';
import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import { hasAddonFromPlanIDs } from '@proton/payments/core/plan/addons';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/helpers';
import {
    getHasVpnB2BPlan,
    getPlanIDs,
    getSubscriptionPlanTitle,
    hasDeprecatedVPN,
    hasDriveBusiness,
    hasLumo,
    hasLumoBusiness,
    hasMeetBusiness,
    hasPass,
    hasPassBasic,
    hasPassFamily,
    hasVPN2024,
    hasVPNPassBundle,
    hasVPNPassProfessional,
    isTrial,
} from '@proton/payments/core/subscription/helpers';
import type { FullPlansMap, Subscription } from '@proton/payments/core/subscription/interface';
import { getTrialInfoForSingleSubscription } from '@proton/payments/core/trials';
import { isPaidSubscription } from '@proton/payments/core/type-guards';
import { getIsLumoProductApp } from '@proton/shared/lib/authentication/apps';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS, DRIVE_SHORT_APP_NAME, FREE_VPN_CONNECTIONS, MAIL_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { getIsPassB2BPlan } from '@proton/shared/lib/payments/plan/helpers';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { getSpace } from '@proton/shared/lib/user/storage';
import { getFreeServers, getPlusServers } from '@proton/shared/lib/vpn/features';
import { VPN_SERVERS } from '@proton/shared/lib/vpn/vpnServers';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';
import isTruthy from '@proton/utils/isTruthy';
import percentage from '@proton/utils/percentage';

import { ActionButtons } from './ActionButtons';
import { GetMoreButton } from './GetMoreButton';
import type { Item } from './Item';
import { SubscriptionItems } from './SubscriptionItems';
import SubscriptionPanelManageUserButton from './SubscriptionPanelManageUserButton';

const TrialCopy = ({ subscription, onLearnMore }: { subscription: Subscription; onLearnMore: () => void }) => {
    const [paymentMethods, loadingPaymentMethods] = usePaymentMethods();

    if (loadingPaymentMethods) {
        return null;
    }

    const formattedPeriodEndDate = (
        <Time format="PPP" key="period-end" data-testid="period-end">
            {subscription.PeriodEnd}
        </Time>
    );

    const trialCancelled = subscription.Renew === Renew.Disabled;
    const paymentlessTrial = !paymentMethods?.length;

    if (trialCancelled || paymentlessTrial) {
        return (
            <div className="color-weak mt-1">{c('b2b_trials_2025_Info')
                .jt`Active until ${formattedPeriodEndDate}`}</div>
        );
    }

    return (
        <>
            <div className="color-weak mt-1">
                {c('Info').jt`On ${formattedPeriodEndDate}, your free trial ends and your paid plan starts.`}{' '}
                <InlineLinkButton className="color-weak" onClick={onLearnMore}>
                    {c('Link').t`Learn more`}
                </InlineLinkButton>
            </div>
        </>
    );
};

interface Props {
    app: APP_NAMES;
    user: UserModel;
    subscription: MaybeFreeSubscription;
    entitlements: EntitlementChecksForOrgAndUser;
    organization?: Organization;
    addresses?: Address[];
    upsells: Upsell[];
    plansMap?: FullPlansMap;
}

const SubscriptionPanel = ({
    app,
    subscription,
    organization,
    entitlements,
    user,
    addresses,
    upsells,
    plansMap,
}: Props) => {
    const { planTitle, planName } = getSubscriptionPlanTitle(user, subscription);
    const isPassB2bPlan = getIsPassB2BPlan(planName);
    const isPassBasic = hasPassBasic(subscription);
    const [entitlementCatalog] = useEntitlementCatalog();
    const trialInfo = useMemo(
        () => getTrialInfoForSingleSubscription(entitlementCatalog, subscription),
        [entitlementCatalog, subscription]
    );
    const [learnMoreModalProps, setLearnMoreModal, renderLearnMoreModal] = useModalState();
    const scribeToLumo = useFlag(MailFeatureFlag.ScribeToLumo);
    const lumoPlans2026 = useFlag('LumoPlans2026');

    const space = getSpace(user);

    const {
        MaxDomains = 0,
        UsedSpace = space.usedSpace,
        MaxSpace = space.maxSpace,
        MaxMembers = 1,
        MaxAI = 0,
        MaxLumo = 0,
        MaxMeet = 0,
    } = organization || {};

    if (!user.canPay) {
        return null;
    }

    // Referral and family trials are rendered by dedicated TrialInfo panels
    if (trialInfo.isReferralTrial || trialInfo.isFamilyTrial) {
        return null;
    }

    const storageItem = (() => {
        if (!space.splitStorage) {
            const humanUsedSpace = humanSize({ bytes: UsedSpace });
            const humanMaxSpace = humanSize({ bytes: MaxSpace });
            return (
                <StripedItem left={<IcStorage className="color-success" size={5} />}>
                    <span className="block">{c('Label').t`${humanUsedSpace} of ${humanMaxSpace}`}</span>
                    <Meter className="my-4" aria-hidden="true" value={Math.ceil(percentage(MaxSpace, UsedSpace))} />
                </StripedItem>
            );
        }

        const maxBaseSpace = humanSize({ bytes: space.maxBaseSpace, unit: 'GB', fraction: 0 });
        const maxDriveSpace = humanSize({ bytes: space.maxDriveSpace, unit: 'GB', fraction: 0 });
        const humanMaxSpace = humanSize({
            bytes: space.maxBaseSpace + space.maxDriveSpace,
            unit: 'GB',
            fraction: 0,
        });

        return (
            <StripedItem left={<IcStorage className="color-success" size={5} />}>
                <span>{humanMaxSpace}</span>
                <div className="text-sm">
                    {maxBaseSpace} {MAIL_SHORT_APP_NAME} + {maxDriveSpace} {DRIVE_SHORT_APP_NAME}
                </div>
            </StripedItem>
        );
    })();
    const alternate = user.isPaid ? undefined : 'odd';

    const getVpnAppFree = () => {
        const items: Item[] = [
            getVPNConnectionsFeature(FREE_VPN_CONNECTIONS),
            {
                id: 'free-servers',
                icon: IcEarth,
                text: getFreeServers(VPN_SERVERS.free.servers, VPN_SERVERS.free.countries),
            },
        ];

        return (
            <StripedList alternate="odd">
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const {
        addressText,
        domainsText,
        userText,
        calendarText,
        vpnText,
        serverText,
        maxVPNDevicesText,
        writingAssistantText,
        lumoText,
        meetText,
    } = getSubscriptionPanelText(user, organization, addresses, scribeToLumo);

    const getVpnPlusItems = (): Item[] => {
        return [
            {
                id: 'vpn-devices',
                icon: IcBrandProtonVpn,
                text: maxVPNDevicesText,
            },
            {
                id: 'net-shield',
                icon: IcShield,
                text: c('Subscription attribute').t`Built-in ad blocker (NetShield)`,
            },
            {
                id: 'streaming',
                icon: IcPlay,
                text: c('Subscription attribute').t`Access to streaming services globally`,
            },
            {
                id: 'vpn-servers',
                icon: IcEarth,
                text: getPlusServers(VPN_SERVERS.paid.servers, VPN_SERVERS.paid.countries),
            },
        ];
    };

    const getVpnPass = () => {
        const vpnItems = getVpnPlusItems();

        const items: Item[] = [
            ...vpnItems,
            getLoginsAndNotes(),
            getHideMyEmailAliases('unlimited'),
            get2FAAuthenticator(true),
            getVaultSharing(10),
        ];

        return (
            <StripedList alternate="odd">
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const getVpnPlus = () => {
        const items = getVpnPlusItems();
        return (
            <StripedList alternate="odd">
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const getPassAppFree = () => {
        const items: Item[] = [
            getLoginsAndNotes(),
            getDevices(),
            getVaults(FREE_VAULTS),
            getVaultSharing(FREE_VAULT_SHARING),
            getHideMyEmailAliases(FREE_PASS_ALIASES),
        ];

        return (
            <StripedList alternate={alternate}>
                {storageItem}
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const getPassAppPassPlus = () => {
        const items: Item[] = [
            getLoginsAndNotes(),
            getDevices(),
            getHideMyEmailAliases('unlimited'),
            getVaults(PASS_PLUS_VAULTS),
            getVaultSharing(PASS_PLUS_VAULT_SHARING),
            getLinkSharing(),
            get2FAAuthenticator(true),
            getDarkWebMonitoring(),
            getSentinel(true),
            getSupport('priority'),
        ];

        return (
            <StripedList>
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const b2bUsersItem: Item | false = !!userText &&
        (MaxMembers > 1 || entitlements.isB2B || upsellsShowB2BUsersRow(upsells)) && {
            id: 'users',
            icon: IcUsers,
            text: userText,
        };

    const lumoItem: Item | false = (() => {
        if (MaxLumo <= 0 || !lumoText) {
            return false;
        }
        const showGetMoreButton = MaxLumo < MaxMembers;
        const actionElement = showGetMoreButton ? <GetMoreButton /> : null;

        return {
            id: 'lumo',
            icon: IcSpeechBubble,
            text: lumoText,
            actionElement,
            isAddon: hasAddonFromPlanIDs(ADDON_PREFIXES.LUMO, getPlanIDs(subscription)),
        };
    })();

    const meetItem: Item | false = (() => {
        if (MaxMeet <= 0 || !meetText) {
            return false;
        }
        const showGetMoreButton = MaxMeet < MaxMembers;
        const actionElement = showGetMoreButton ? <GetMoreButton /> : null;

        return {
            id: 'meet',
            icon: IcMeetCamera,
            text: meetText,
            actionElement,
            isAddon: hasAddonFromPlanIDs(ADDON_PREFIXES.MEET, getPlanIDs(subscription)),
        };
    })();

    const scribeItem: Item | false = (() => {
        if (MaxAI <= 0 || !writingAssistantText) {
            return false;
        }

        const showGetMoreButton = !scribeToLumo && MaxAI < MaxMembers && entitlements.isB2B;
        const actionElement = showGetMoreButton ? <GetMoreButton /> : null;

        return {
            id: 'scribe',
            icon: IcPenSparks,
            text: writingAssistantText,
            actionElement,
            isAddon: hasAddonFromPlanIDs(ADDON_PREFIXES.SCRIBE, getPlanIDs(subscription)),
        };
    })();

    const getPassAppBasic = () => {
        const items: Item[] = [
            getLoginsAndNotes(),
            getDevices(PASS_BASIC_DEVICES),
            getVaults(PASS_BASIC_VAULTS),
            getSecureVaultSharing(true),
            get2FAAuthenticator(true),
            getPassKeys(true),
            getHideMyEmailAliases(PASS_BASIC_ALIASES),
        ];

        return (
            <StripedList>
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const getPassAppPassFamily = () => {
        const items: (Item | false)[] = [
            b2bUsersItem,
            getPassAdminPanel(),
            getLoginsAndNotes(),
            getDevices(),
            getHideMyEmailAliases('unlimited'),
            getVaults(PASS_PLUS_VAULTS),
            getVaultSharing(PASS_PLUS_VAULT_SHARING),
            getLinkSharing(),
            get2FAAuthenticator(true),
            getDarkWebMonitoring(),
            getSentinel(true),
            getSupport('priority'),
        ];

        return (
            <StripedList>
                <SubscriptionItems user={user} items={items.filter(isTruthy)} />
            </StripedList>
        );
    };

    const getLumoFree = () => {
        return (
            <StripedList alternate={alternate}>
                {storageItem}
                <SubscriptionItems
                    user={user}
                    items={lumoPlans2026 ? getLumoFree2026Features() : getLumoFreeFeatures()}
                />
            </StripedList>
        );
    };

    const getLumoPlus = () => {
        return (
            <StripedList alternate={alternate}>
                {storageItem}
                <SubscriptionItems user={user} items={getLumoPlusFeatures()} />
            </StripedList>
        );
    };

    const getLumoBusiness = () => {
        const items = [
            b2bUsersItem && {
                ...b2bUsersItem,
                actionElement: <GetMoreButton />,
            },
            lumoItem,
            ...getLumoPlusFeatures(),
            scribeItem,
        ];

        return (
            <StripedList alternate={alternate}>
                {storageItem}
                <SubscriptionItems user={user} items={items.filter(isTruthy)} />
            </StripedList>
        );
    };

    const getMeetFree = () => {
        return (
            <StripedList alternate={alternate}>
                <SubscriptionItems user={user} items={getMeetFreeFeatures()} />
            </StripedList>
        );
    };

    const getMeetBusiness = () => {
        return (
            <StripedList alternate={alternate}>
                <SubscriptionItems
                    user={user}
                    items={getMeetBusinessFeatures({ maxParticipants: PAID_MAX_PARTICIPANTS })}
                />
            </StripedList>
        );
    };

    const getDriveAppB2B = () => {
        const items: (Item | false)[] = [b2bUsersItem, getVersionHistory(365), getBasicFeatures()];

        return (
            <StripedList alternate={alternate}>
                {storageItem}
                <SubscriptionItems user={user} items={items.filter(isTruthy)} />
            </StripedList>
        );
    };

    const getVpnB2B = () => {
        const getMoreButtonVpnUpsell = <GetMoreButton />;

        const items: Item[] = [
            !!b2bUsersItem && {
                ...b2bUsersItem,
                actionElement: getMoreButtonVpnUpsell,
            },
            entitlements.isVpnB2B && {
                id: 'servers',
                icon: IcServers,
                text: serverText,
                actionElement: getMoreButtonVpnUpsell,
                dataTestId: 'servers',
            },
        ].filter(isTruthy);

        return (
            <StripedList alternate="odd">
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const getVpnPassProfessional = () => {
        const getMoreButtonVpnUpsell = <GetMoreButton />;

        const items: Item[] = [
            !!b2bUsersItem && {
                ...b2bUsersItem,
                actionElement: getMoreButtonVpnUpsell,
            },
            {
                id: 'servers',
                icon: IcServers,
                text: serverText,
                actionElement: getMoreButtonVpnUpsell,
                dataTestId: 'servers',
            },
            getNetShield(true),
            ...(user.hasPaidPass
                ? [getPasswordManager(), getHideMyEmailAliases('unlimited'), getSecureVaultSharing(true)]
                : [getProtonPassFeature(FREE_PASS_ALIASES)]),
        ].filter(isTruthy);

        return (
            <StripedList alternate={alternate}>
                {storageItem}
                <SubscriptionItems user={user} items={items} />
            </StripedList>
        );
    };

    const getDefault = () => {
        const items: (Item | false)[] = [
            b2bUsersItem,
            {
                id: 'addresses',
                icon: IcEnvelope,
                text: addressText,
            },
            !!MaxDomains &&
                !!domainsText &&
                // we need to hide the custom domains section for Pass B2B plans until SSO is implemented
                !isPassB2bPlan && {
                    id: 'domains',
                    icon: IcGlobe,
                    text: domainsText,
                },
            {
                id: 'calendars',
                icon: IcCalendarCheckmark,
                text: calendarText,
            },
            {
                id: 'vpn',
                icon: IcBrandProtonVpn,
                text: vpnText,
            },
            getProtonPassFeature(user.hasPaidPass ? 'unlimited' : FREE_PASS_ALIASES),
            entitlements.hasSentinel ? getSentinel(true) : false,
            scribeItem,
            lumoItem,
            meetItem,
        ];

        return (
            <StripedList alternate={alternate}>
                {storageItem}
                <SubscriptionItems user={user} items={items.filter(isTruthy)} />
            </StripedList>
        );
    };

    const planTitleElement = (
        <h2 className="h3 m-0 pt-0 pb-1">
            <strong data-testid="plan-name">{planTitle}</strong>
            {isTrial(subscription) && <Badge type="success" className="ml-1">{c('Info').t`Free trial`}</Badge>}
        </h2>
    );

    const passBasicPlan = isPassBasic ? plansMap?.[PLANS.PASS_BASIC] : undefined;
    const passBasicPriceElement = passBasicPlan && (
        <div className="flex flex-column items-end text-no-wrap">
            <span className="h3 pb-1 color-weak">
                {getSimplePriceString(passBasicPlan.Currency, passBasicPlan.Pricing[CYCLE.MONTHLY] ?? 0)}
            </span>
            <span className="color-hint">{c('Suffix').t`/user/month`}</span>
        </div>
    );

    return (
        <>
            {renderLearnMoreModal && isPaidSubscription(subscription) && (
                <LearnMoreModal {...learnMoreModalProps} subscription={subscription} />
            )}
            <Panel
                data-testid="current-plan"
                titleDataTestId="plan-name"
                titleElement={
                    isPassBasic ? (
                        <div>
                            {planTitleElement}
                            <span className="color-weak">{c('Info').t`Free forever`}</span>
                        </div>
                    ) : (
                        planTitleElement
                    )
                }
                secondaryTitleElement={passBasicPriceElement}
            >
                {isPaidSubscription(subscription) && trialInfo.isTrial && (
                    <TrialCopy subscription={subscription} onLearnMore={() => setLearnMoreModal(true)} />
                )}
                {(() => {
                    if (user.isFree && app === APPS.PROTONVPN_SETTINGS) {
                        return getVpnAppFree();
                    }
                    if (hasDeprecatedVPN(subscription) || hasVPN2024(subscription)) {
                        return getVpnPlus();
                    }
                    if (hasVPNPassBundle(subscription)) {
                        return getVpnPass();
                    }
                    if (hasPass(subscription) || (user.isFree && user.hasPassLifetime)) {
                        return getPassAppPassPlus();
                    }
                    if (user.isFree && (app === APPS.PROTONPASS || app === APPS.PROTONAUTHENTICATOR)) {
                        return getPassAppFree();
                    }
                    if (isPassBasic) {
                        return getPassAppBasic();
                    }
                    if (hasPassFamily(subscription)) {
                        return getPassAppPassFamily();
                    }
                    if (hasVPNPassProfessional(subscription)) {
                        return getVpnPassProfessional();
                    }
                    if (getHasVpnB2BPlan(subscription)) {
                        return getVpnB2B();
                    }
                    if (hasLumo(subscription)) {
                        return getLumoPlus();
                    }
                    if (hasLumoBusiness(subscription)) {
                        return getLumoBusiness();
                    }
                    if (user.isFree && getIsLumoProductApp(app)) {
                        return getLumoFree();
                    }
                    if (hasMeetBusiness(subscription)) {
                        return getMeetBusiness();
                    }
                    if (user.isFree && app === APPS.PROTONMEET) {
                        return getMeetFree();
                    }
                    if (hasDriveBusiness(subscription)) {
                        return getDriveAppB2B();
                    }

                    return getDefault();
                })()}
                <SubscriptionPanelManageUserButton />
                <ActionButtons user={user} subscription={subscription} />
                {trialInfo.isTrial && <PassSwitchToBasicPrompt subscription={subscription} />}
            </Panel>
        </>
    );
};

export default SubscriptionPanel;
