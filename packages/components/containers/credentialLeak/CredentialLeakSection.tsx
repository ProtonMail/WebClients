import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { userSettingsActions } from '@proton/account/userSettings';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import { Href } from '@proton/atoms/Href/Href';
import { Loader } from '@proton/atoms/Loader/Loader';
import { Toggle } from '@proton/atoms/Toggle/Toggle';
import useLoading from '@proton/hooks/useLoading';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { IcShield2Bolt } from '@proton/icons/icons/IcShield2Bolt';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { getBreaches, updateBreachEmailNotificationsState, updateBreachState } from '@proton/shared/lib/api/breaches';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { disableBreachAlert, enableBreachAlert } from '@proton/shared/lib/api/settings';
import {
    APP_UPSELL_REF_PATH,
    BRAND_NAME,
    DARK_WEB_MONITORING_NAME,
    UPSELL_COMPONENT,
} from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import { getIsDarkWebMonitoringEligible } from '@proton/shared/lib/helpers/userSettings';
import {
    DARK_WEB_MONITORING_EMAILS_STATE,
    DARK_WEB_MONITORING_STATE,
} from '@proton/shared/lib/interfaces/UserSettings';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';
import noop from '@proton/utils/noop';

import { useModalStateObject } from '../../components/modalTwo/useModalState';
import DWMUpsellModal from '../../components/upsell/modals/DWMUpsellModal';
import useActiveBreakpoint from '../../hooks/useActiveBreakpoint';
import useErrorHandler from '../../hooks/useErrorHandler';
import { SettingsIconRow } from '../account/SettingsIconRow';
import { SettingsToggleRow } from '../account/SettingsToggleRow';
import GenericError from '../error/GenericError';
import BreachEmailToggle from './BreachEmailToggle';
import BreachInformationCard from './BreachInformationCard';
import BreachModal from './BreachModal';
import BreachMonitoringToggle from './BreachMonitoringToggle';
import BreachesList from './BreachesList';
import DWMUpgrade from './DWMUpgrade';
import DarkWebLearnMore from './DarkWebLearnMore';
import DarkWebMonitoringStatusCard from './DarkWebMonitoringStatusCard';
import EmptyBreachListCard from './EmptyBreachListCard';
import {
    BREACH_API_ERROR,
    getDisabledString,
    getEnableString,
    getEnabledString,
    getUpsellText,
    toCamelCase,
} from './helpers';
import type { ListType, SampleBreach } from './models';
import { BREACH_STATE } from './models';
import { useBreaches } from './useBreaches';

const LIST_STATES_MAP: Record<ListType, BREACH_STATE[]> = {
    open: [BREACH_STATE.UNREAD, BREACH_STATE.READ],
    resolved: [BREACH_STATE.RESOLVED],
};

/**
 * Dark Web Monitoring: the toggles in a card, then a card for the monitoring status or the breaches, then the guides.
 * Plans without monitoring see it as off, and its toggle opens the upsell. The same on Security › Dark Web Monitoring,
 * VPN settings and the account lite app.
 */
const CredentialLeakSection = () => {
    const canDisplayDWMEmailToggle = useFlag('DarkWebEmailNotifications');
    const handleError = useErrorHandler();
    const [loading, withLoading] = useLoading();
    const [toggleLoading, withToggleLoading] = useLoading();
    const [actionLoading, withActionLoading] = useLoading();
    const [emailToggleLoading, withEmailToggleLoading] = useLoading();
    const api = useApi();
    const dispatch = useDispatch();
    const [user] = useUser();
    const [userSettings] = useUserSettings();
    const { BreachAlerts } = userSettings;
    const { createNotification } = useNotifications();
    const breachModal = useModalStateObject();
    const { viewportWidth } = useActiveBreakpoint();
    const { breaches: breachList, actions } = useBreaches();

    const [selectedBreachID, setSelectedBreachID] = useState<string | null>(null);
    const [listType, setListType] = useState<ListType>('open');
    const [total, setTotal] = useState<number | null>(null);
    const [error, setError] = useState<{ message: string } | null>(null);
    const [openModal, setOpenModal] = useState<boolean>(false);
    const [sample, setSample] = useState<SampleBreach | null>(null);
    const [hasBeenInteractedWith, setHasBeenInteractedWith] = useState<boolean>(false);
    const dwmUpsellModal = useModalStateObject();

    // TODO: change nums to constants
    const [hasAlertsEnabled, setHasAlertsEnabled] = useState<boolean>(
        getIsDarkWebMonitoringEligible(userSettings) && BreachAlerts.Value === DARK_WEB_MONITORING_STATE.ENABLED
    );
    const [hasEmailsEnabled, setHasEmailsEnabled] = useState<boolean>(
        BreachAlerts.EmailNotifications === DARK_WEB_MONITORING_EMAILS_STATE.ENABLED
    );
    // The same rule as the Security overview row: the backend's entitlement
    const isEligible = getIsDarkWebMonitoringEligible(userSettings);

    useEffect(() => {
        const fetchLeakData = async () => {
            try {
                const { Breaches, Samples, IsEligible, Count } = await api(getBreaches());

                if (IsEligible) {
                    const breaches = toCamelCase(Breaches);
                    actions.load(breaches);
                    if (Count > 0) {
                        setSelectedBreachID(breaches[0].id);
                    }
                } else {
                    const fetchedSample = toCamelCase(Samples);
                    setSample(fetchedSample[0]);
                }
                setTotal(Count);
            } catch (e) {
                const { message, code } = getApiError(e);
                if (code === BREACH_API_ERROR.GENERIC) {
                    setError({ message: message });
                    return;
                } else {
                    handleError(e);
                }
            }
        };

        if (isEligible && !hasAlertsEnabled) {
            return;
        }
        withLoading(fetchLeakData()).catch(noop);
    }, [hasAlertsEnabled]);

    useEffect(() => {
        const handleBreachModal = () => {
            if (!loading && viewportWidth['<=medium'] && openModal) {
                breachModal.openModal(true);
                setOpenModal(!openModal);
            }
        };
        handleBreachModal();
    }, [loading, openModal, viewportWidth]);

    // TODO: if BE api returns read and opened breaches, can remove filter
    const viewingBreachList = breachList.filter((breach) => LIST_STATES_MAP[listType].includes(breach.resolvedState));
    const viewingBreach = viewingBreachList.find((b) => b.id === selectedBreachID) ?? viewingBreachList[0];

    const isFirstItemUnread =
        viewingBreachList.length > 0 && viewingBreachList[0].resolvedState === BREACH_STATE.UNREAD;
    const firstBreach = viewingBreachList[0];

    const markAsResolvedBreach = async () => {
        if (!viewingBreach) {
            return;
        }
        try {
            await withActionLoading(
                api(
                    updateBreachState({
                        ID: viewingBreach.id,
                        State: BREACH_STATE.RESOLVED,
                    })
                )
            );
            actions.resolve(viewingBreach);
            setSelectedBreachID(null);
        } catch (e) {
            handleError(e);
        }
    };

    const markAsOpenBreach = async () => {
        if (!viewingBreach) {
            return;
        }
        try {
            await api(
                updateBreachState({
                    ID: viewingBreach.id,
                    State: BREACH_STATE.READ,
                })
            );
            actions.open(viewingBreach);
        } catch (e) {
            handleError(e);
        }
    };

    const handleEnableBreachAlertToggle = async (newToggleState: boolean) => {
        if (newToggleState === hasAlertsEnabled) {
            return;
        }
        try {
            const [action, notification] = newToggleState
                ? [enableBreachAlert, getEnabledString(DARK_WEB_MONITORING_NAME)]
                : [disableBreachAlert, getDisabledString(DARK_WEB_MONITORING_NAME)];

            await withToggleLoading(api(action()));
            createNotification({ text: notification });
            setHasAlertsEnabled(newToggleState);
            // Keep the store current, so the Security overview row shows the new state when going back to it
            // (the enum only names the "on" value: 0 is off)
            dispatch(
                userSettingsActions.update({
                    UserSettings: { BreachAlerts: { Value: newToggleState ? DARK_WEB_MONITORING_STATE.ENABLED : 0 } },
                })
            );
        } catch (e) {
            handleError(e);
        }
    };

    const handleEmailNotificationsToggle = async (newState: boolean) => {
        const notification = newState
            ? c('Notification').t`Email notifications have been enabled`
            : c('Notification').t`Email notifications have been disabled`;
        try {
            await withEmailToggleLoading(api(updateBreachEmailNotificationsState({ Enabled: newState })));
            createNotification({ text: notification });
            setHasEmailsEnabled(newState);
            dispatch(
                userSettingsActions.update({
                    UserSettings: {
                        BreachAlerts: { EmailNotifications: newState ? DARK_WEB_MONITORING_EMAILS_STATE.ENABLED : 0 },
                    },
                })
            );
        } catch (e) {
            handleError(e);
        }
    };

    useEffect(() => {
        if (viewingBreach === firstBreach && isFirstItemUnread && hasBeenInteractedWith) {
            void markAsOpenBreach();
        } else {
            if (viewingBreach !== firstBreach && viewingBreach.resolvedState === BREACH_STATE.UNREAD) {
                void markAsOpenBreach();
            }
        }
    }, [viewingBreach, hasBeenInteractedWith]);

    const href = getKnowledgeBaseUrl('/dark-web-monitoring');

    // translator: full sentence is: Get notified if your password or other personal data was leaked. <Learn more>
    const learnMoreLinkNoBreach = (
        <Href key="learn-more" href={href} className="inline-block">{c('Link').t`Learn more`}</Href>
    );

    // translator: full sentence is: Your information was found in at least one data breach. Turn on Dark Web Monitoring to view details and take action. <Learn more>
    const learnMoreLinkBreach = (
        <Href key="learn-more-breach" href={href} className="inline-block color-danger">{c('Link').t`Learn more`}</Href>
    );

    // Plans without monitoring whose information was found in breaches: how many, and how to see them
    const breachesFoundNote = (
        <Banner variant={BannerVariants.DANGER} icon={<IcExclamationCircleFilled />} iconCentered>
            {getUpsellText(sample, total, learnMoreLinkBreach, true)}
        </Banner>
    );

    // Breach list, and the selected breach next to it on large screens (in a modal on smaller ones). A fixed height on
    // large screens so the card doesn't jump between breaches: the list and the details scroll inside it
    const breachesView = (
        <div
            className={clsx('flex flex-nowrap lg:flex-row w-full max-h-custom', 'lg:max-h-custom lg:h-custom')}
            style={{ '--max-h-custom': '40vh', '--lg-max-h-custom': '90vh', '--lg-h-custom': '40rem' }}
        >
            <BreachesList
                className={clsx('w-full lg:w-1/3 p-4', !viewportWidth['<=medium'] && 'border-right border-weak')}
                data={breachList}
                selectedID={selectedBreachID}
                onSelect={(id) => {
                    setSelectedBreachID(id);
                    setOpenModal(true);
                    if (!hasBeenInteractedWith) {
                        setHasBeenInteractedWith(true);
                    }
                }}
                type={listType}
                onViewTypeChange={setListType}
            />
            {viewingBreachList.length === 0 && (
                <div className={clsx('flex relative w-full md:w-2/3', viewportWidth['<=medium'] && 'hidden')}>
                    <EmptyBreachListCard listType={listType} />
                </div>
            )}
            {viewingBreach && (
                <div
                    className={clsx('relative w-full md:w-2/3', viewportWidth['<=medium'] && 'hidden')}
                    onMouseEnter={() => {
                        if (!hasBeenInteractedWith) {
                            setHasBeenInteractedWith(true);
                        }
                    }}
                >
                    <BreachInformationCard
                        breachData={viewingBreach}
                        onResolve={markAsResolvedBreach}
                        onOpen={() => withActionLoading(markAsOpenBreach())}
                        loading={actionLoading}
                    />
                </div>
            )}
        </div>
    );

    const modals = (
        <>
            {breachModal.render && (
                <BreachModal
                    modalProps={breachModal.modalProps}
                    breachData={viewingBreach}
                    onResolve={() => {
                        if (viewingBreach) {
                            actions.resolve(viewingBreach);
                        }
                    }}
                />
            )}
            {dwmUpsellModal.render && (
                <DWMUpsellModal
                    modalProps={dwmUpsellModal.modalProps}
                    upsellApp={APP_UPSELL_REF_PATH.ACCOUNT_UPSELL_REF_PATH}
                    upsellComponent={UPSELL_COMPONENT.TOGGLE}
                    onSubscribed={() => handleEnableBreachAlertToggle(true)}
                />
            )}
        </>
    );

    const monitoringToggle = (() => {
        if (isEligible) {
            return (
                <BreachMonitoringToggle
                    enabled={hasAlertsEnabled}
                    loading={toggleLoading}
                    onToggle={handleEnableBreachAlertToggle}
                />
            );
        }
        // Some paid plans don't include it (e.g. Pass Basic): offer an upgrade instead of toggles that can't work
        if (user.isPaid) {
            return <DWMUpgrade />;
        }
        return (
            // Free plans: the toggle opens the upsell
            <SettingsIconRow icon={<IcShield2Bolt size={6} className="color-weak" />}>
                <SettingsToggleRow
                    id="data-breach-toggle"
                    label={
                        <>
                            <SettingsToggleRow.Label>
                                {getEnableString(DARK_WEB_MONITORING_NAME)}
                            </SettingsToggleRow.Label>
                            {/* Members who can't change the plan get a disabled toggle: say why */}
                            {!user.canPay && (
                                <SettingsToggleRow.Description>{c('Info')
                                    .t`Your plan doesn't include ${DARK_WEB_MONITORING_NAME}. Ask your administrator to upgrade.`}</SettingsToggleRow.Description>
                            )}
                        </>
                    }
                    toggle={
                        // Never turns on here: changing it opens the upsell
                        <Toggle
                            id="data-breach-toggle"
                            checked={false}
                            disabled={!user.canPay}
                            onChange={() => dwmUpsellModal.openModal(true)}
                        />
                    }
                />
            </SettingsIconRow>
        );
    })();
    // Not only while monitoring is on: breach emails can reach eligible users who have it off too (Slim-API's
    // DarkWebEmailNotificationsAll rollout), and this toggle is what handles their `?dwm-unsubscribe` links
    const showEmailToggle = isEligible && canDisplayDWMEmailToggle;

    return (
        <>
            <div className="flex flex-column gap-8">
                <div className="flex flex-column gap-2 color-weak">
                    <p className="m-0">
                        {c('Info')
                            .t`We monitor the dark web for instances where your personal information (such as an email address or password used on a third-party site) is leaked or compromised.`}
                    </p>
                    <p className="m-0">
                        {c('Info')
                            .jt`Get notified if your password or other personal data was leaked. ${learnMoreLinkNoBreach}`}
                    </p>
                    <p className="m-0">
                        {c('Info')
                            .t`${BRAND_NAME} never shares your information with third parties. Data comes from ${BRAND_NAME}'s own analyses and Constella Intelligence.`}{' '}
                        {
                            // translator: full sentence is: Proton never shares your information with third parties. Data comes from Proton's own analyses and Constella Intelligence. Support for monitoring of custom domains and non-Proton email addresses is coming soon.
                            c('Info')
                                .t`Support for monitoring of custom domains and non-${BRAND_NAME} email addresses is coming soon.`
                        }
                    </p>
                </div>
                {!isEligible && sample && Boolean(total) && breachesFoundNote}
                <DashboardCard>
                    <DashboardCardContent>
                        {monitoringToggle}
                        {showEmailToggle && (
                            <>
                                <DashboardCardDivider />
                                <BreachEmailToggle
                                    enabled={hasEmailsEnabled}
                                    loading={emailToggleLoading}
                                    onToggle={handleEmailNotificationsToggle}
                                />
                            </>
                        )}
                    </DashboardCardContent>
                </DashboardCard>
                {(() => {
                    if (error) {
                        return <GenericError className="text-center">{error.message}</GenericError>;
                    }
                    if (!isEligible || !hasAlertsEnabled) {
                        return <DarkWebMonitoringStatusCard status="off" />;
                    }
                    if (loading) {
                        return (
                            <DashboardCard
                                className="flex items-center justify-center h-custom lg:h-custom"
                                style={{ '--h-custom': '40vh', '--lg-h-custom': '40rem' }}
                            >
                                <Loader size="medium" />
                            </DashboardCard>
                        );
                    }
                    if (total === 0) {
                        return <DarkWebMonitoringStatusCard status="clear" />;
                    }
                    return <DashboardCard>{breachesView}</DashboardCard>;
                })()}
                <DarkWebLearnMore />
            </div>
            {modals}
        </>
    );
};

export default CredentialLeakSection;
