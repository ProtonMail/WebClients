import { type ChangeEvent, useEffect, useId, useRef, useState } from 'react';

import { fromUnixTime } from 'date-fns';
import { c } from 'ttag';

import { useOrganization } from '@proton/account/organization/hooks';
import { selectUserSentinel } from '@proton/account/recovery/sentinelSelectors';
import { selectEffectiveLogAuth } from '@proton/account/securitySettings/selectors';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Href } from '@proton/atoms/Href/Href';
import { ButtonGroup } from '@proton/components/components/button/ButtonGroup';
import { useModalTwoPromise } from '@proton/components/components/modalTwo/useModalTwo';
import Pagination from '@proton/components/components/pagination/Pagination';
import usePaginationAsync from '@proton/components/components/pagination/usePaginationAsync';
import Prompt from '@proton/components/components/prompt/Prompt';
import { SettingsIconRow } from '@proton/components/containers/account/SettingsIconRow';
import { SettingsIllustrationCard } from '@proton/components/containers/account/SettingsIllustrationCard';
import { SettingsToggleRow } from '@proton/components/containers/account/SettingsToggleRow';
import { escapeCsvValue } from '@proton/components/helpers/escapeCsvValue';
import useIsMounted from '@proton/hooks/useIsMounted';
import useLoading from '@proton/hooks/useLoading';
import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { IcArrowRotateRight } from '@proton/icons/icons/IcArrowRotateRight';
import { IcCrossCircle } from '@proton/icons/icons/IcCrossCircle';
import { IcMapPin } from '@proton/icons/icons/IcMapPin';
import { IcMonitor } from '@proton/icons/icons/IcMonitor';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';
import { clearLogs, queryLogs } from '@proton/shared/lib/api/logs';
import type { AuthLog } from '@proton/shared/lib/authlog/AuthLog';
import { APPS, type APP_NAMES, BRAND_NAME } from '@proton/shared/lib/constants';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';
import { wait } from '@proton/shared/lib/helpers/promise';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';
import inactiveImg from '@proton/styles/assets/img/breach-alert/img-no-breaches-found-inactive.svg';
import noop from '@proton/utils/noop';

import LogsSentinelBanner from './LogsSentinelBanner';
import LogsTable from './LogsTable';
import WipeLogsButton from './WipeLogsButton';
import { getAllAuthenticationLogs } from './helper';
import { useLogAuthSetting } from './useLogAuthSetting';

const INITIAL_STATE = {
    logs: [],
    total: 0,
};
const PAGE_SIZE = 10;

interface Props {
    /** The app the Sentinel upgrade opens from */
    app?: APP_NAMES;
    /**
     * The Sentinel page, linked from the banner when the plan includes Sentinel but it's off. Without it, where
     * Sentinel's settings are on the same page (the account lite app), the banner only offers the upgrade
     */
    sentinelPath?: string;
    /** The "Security logs" heading: h3 inside a section titled with an h2, e.g. in the account lite app */
    headingLevel?: 2 | 3;
}

/**
 * Account monitor: the description, the toggles in a card, then the security logs in a card, or an empty state while
 * the monitor is off. The same on Security › Account monitor and in the account lite app.
 */
const LogsSection = ({ app = APPS.PROTONACCOUNT, sentinelPath, headingLevel = 2 }: Props) => {
    const isMounted = useIsMounted();
    const [settings] = useUserSettings();
    // Counts Sentinel turned on by the organization, as the Sentinel banner above the logs does
    const protonSentinel = useSelector(selectUserSentinel).value;
    const api = useApi();
    // From the store, which the toggles below and the Sentinel page update, so every page shows the same value
    const basicLogAuth = settings.LogAuth;
    const [state, setState] = useState<{ logs: AuthLog[]; total: number }>(INITIAL_STATE);
    const { page, onNext, onPrevious, onSelect } = usePaginationAsync(1);
    const [loading, withLoading] = useLoading(true);
    const [loadingRefresh, withLoadingRefresh] = useLoading();
    const [loadingDownload, withLoadingDownload] = useLoading();
    const [error, setError] = useState(false);
    const [loadingWipe, withLoadingWipe] = useLoading();
    const [confirmModal, showConfirmModal] = useModalTwoPromise();
    const { save: saveLogAuth, loading: savingLogAuth } = useLogAuthSetting();
    const logsHeadingId = useId();

    useOrganization();
    // The organization's setting when its log policy is enforced, the user's own otherwise
    const effectiveLogAuth = useSelector(selectEffectiveLogAuth);
    const hasB2BLogs = effectiveLogAuth.isEnforced;
    const { ADVANCED, BASIC, DISABLE } = SETTINGS_LOG_AUTH_STATE;

    const handleDownload = async () => {
        const Logs = await getAllAuthenticationLogs(api);

        const data = Logs.reduce(
            (acc, log) => {
                const {
                    Time,
                    IP,
                    AppVersion,
                    Device,
                    Description,
                    Location,
                    Status,
                    ProtectionDesc,
                    InternetProvider,
                } = log;

                const row = [
                    fromUnixTime(Time).toISOString(),
                    Description,
                    Status,
                    IP,
                    Location,
                    InternetProvider,
                    AppVersion,
                    Device,
                ];

                if (protonSentinel === 1) {
                    row.push(ProtectionDesc);
                }

                acc.push(row.map(escapeCsvValue).join(','));
                return acc;
            },
            [
                ['Time', 'Event', 'Status', 'IP', 'Location', 'InternetProvider', 'AppVersion', 'Device', 'Protection']
                    .map(escapeCsvValue)
                    .join(','),
            ]
        );

        const filename = 'events.csv';
        const csvString = data.join('\r\n');
        const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8' });

        downloadFile(blob, filename);
    };

    // The latest request: a slower earlier one (another page, a reload) mustn't overwrite what it shows
    const latestRef = useRef<object>(undefined);

    const fetchAndSetState = async () => {
        const latest = {};
        latestRef.current = latest;

        try {
            const { Logs, Total } = await api<{ Logs: AuthLog[]; Total: number }>(
                queryLogs({
                    Page: page - 1,
                    PageSize: PAGE_SIZE,
                })
            );
            if (latestRef.current !== latest || !isMounted()) {
                return;
            }
            setState({ logs: Logs, total: Total });
            // A reload or another page that works clears an earlier failure
            setError(false);
        } catch (e: any) {
            if (latestRef.current !== latest || !isMounted()) {
                return;
            }
            setError(true);
        }
    };

    const handleWipe = async () => {
        await withLoadingWipe(api(clearLogs()));
        setState(INITIAL_STATE);
    };

    const handleWipeWithReload = async () => {
        await handleWipe();
        await withLoadingRefresh(fetchAndSetState);
    };

    const handleLogAuth = async (newLogAuthState: SETTINGS_LOG_AUTH_STATE) => {
        if (state.total > 0 && newLogAuthState === DISABLE) {
            await showConfirmModal();
        }
        await saveLogAuth(newLogAuthState);
        if (newLogAuthState === DISABLE) {
            setState(INITIAL_STATE);
        }
    };

    const handleLogsChange = ({ target: { checked } }: ChangeEvent<HTMLInputElement>) => {
        handleLogAuth(checked ? BASIC : DISABLE).catch(noop);
    };

    const handleAdvancedLogsChange = ({ target: { checked } }: ChangeEvent<HTMLInputElement>) => {
        handleLogAuth(checked ? ADVANCED : BASIC).catch(noop);
    };

    useEffect(() => {
        void withLoading(fetchAndSetState());
    }, [page, protonSentinel]);

    const disableMonitorPrompt = confirmModal(({ onResolve, onReject, ...rest }) => {
        return (
            <Prompt
                {...rest}
                onClose={() => onReject()}
                title={c('Action').t`Disable account monitor`}
                buttons={[
                    <Button color="norm" onClick={() => onResolve()}>
                        {c('Action').t`Disable account monitor`}
                    </Button>,
                    <Button onClick={() => rest.onClose()}>{c('Action').t`Cancel`}</Button>,
                ]}
            >
                {c('Info')
                    .t`By disabling account monitor, you will also clear your entire history. Are you sure you want to disable this?`}
            </Prompt>
        );
    });

    const isMonitorOn = basicLogAuth !== DISABLE;
    const handleReload = () => withLoadingRefresh(wait(1000).then(fetchAndSetState));
    const handleExport = () => withLoadingDownload(handleDownload());
    const canWipeOrExport = !hasB2BLogs && state.logs.length > 0;
    const pagination = (
        <Pagination
            onNext={onNext}
            onPrevious={onPrevious}
            onSelect={onSelect}
            total={state.total}
            page={page}
            limit={PAGE_SIZE}
        />
    );
    const logsProps = {
        logs: state.logs,
        logAuth: effectiveLogAuth.value,
        protonSentinel,
        // Also while the organization's policy loads: until then an enforced policy reads as off
        loading: loading || loadingRefresh || effectiveLogAuth.loading,
        error,
        isB2B: hasB2BLogs,
    };

    return (
        <>
            {disableMonitorPrompt}
            <div className="flex flex-column gap-8">
                <p className="m-0 color-weak">
                    {c('Info')
                        .t`Monitor and audit authentication attempts for all ${BRAND_NAME} services that use your ${BRAND_NAME} credentials.`}{' '}
                    <Href href={getKnowledgeBaseUrl('/account-monitor')}>{c('Link').t`Learn more`}</Href>
                </p>

                {/* An organization's log policy replaces the user's own settings */}
                {!hasB2BLogs && (
                    <DashboardCard>
                        <DashboardCardContent>
                            <SettingsIconRow icon={<IcMonitor size={6} className="color-weak" />}>
                                <SettingsToggleRow
                                    id="logs-toggle"
                                    label={
                                        <>
                                            <SettingsToggleRow.Label>{c('Log preference')
                                                .t`Account monitor`}</SettingsToggleRow.Label>
                                            <SettingsToggleRow.Description>{c('Log preference')
                                                .t`Tracks all authentication attempts`}</SettingsToggleRow.Description>
                                        </>
                                    }
                                    toggle={
                                        <SettingsToggleRow.Toggle
                                            checked={basicLogAuth === BASIC || basicLogAuth === ADVANCED}
                                            loading={savingLogAuth}
                                            onChange={handleLogsChange}
                                        />
                                    }
                                />
                            </SettingsIconRow>
                            {isMonitorOn && (
                                <>
                                    <DashboardCardDivider />
                                    <SettingsIconRow icon={<IcMapPin size={6} className="color-weak" />}>
                                        <SettingsToggleRow
                                            id="advanced-logs-toggle"
                                            label={
                                                <>
                                                    <SettingsToggleRow.Label>{c('Log preference')
                                                        .t`Enable detailed events`}</SettingsToggleRow.Label>
                                                    <SettingsToggleRow.Description>
                                                        {protonSentinel
                                                            ? c('Log preference')
                                                                  .t`Track IP addresses, locations, internet provider, and suspicious activity`
                                                            : c('Log preference')
                                                                  .t`Records the IP addresses for each event`}
                                                    </SettingsToggleRow.Description>
                                                </>
                                            }
                                            toggle={
                                                <SettingsToggleRow.Toggle
                                                    checked={basicLogAuth === ADVANCED}
                                                    loading={savingLogAuth}
                                                    onChange={handleAdvancedLogsChange}
                                                />
                                            }
                                        />
                                    </SettingsIconRow>
                                </>
                            )}
                        </DashboardCardContent>
                    </DashboardCard>
                )}

                {isMonitorOn || hasB2BLogs ? (
                    // The title, buttons and pagination above the card, as on Session management. A flex column, not a
                    // DashboardGrid: the grid sizes its rows while the table's container query sees no width, so it
                    // measures the taller stacked table and stretches the header row to make up the difference
                    <div className="flex flex-column gap-4">
                        <DashboardGridSectionHeader
                            headingLevel={headingLevel}
                            // The span's id names the table for screen readers (LogsTable's aria-labelledby)
                            title={<span id={logsHeadingId}>{c('Title').t`Security logs`}</span>}
                            cta={
                                <div className="flex flex-wrap items-center gap-4">
                                    <ButtonGroup>
                                        <Button loading={loadingRefresh} onClick={handleReload}>
                                            <IcArrowRotateRight className="mr-2" />
                                            {c('Action').t`Reload`}
                                        </Button>
                                        {canWipeOrExport && (
                                            <WipeLogsButton
                                                onWipe={handleWipeWithReload}
                                                loading={loadingWipe}
                                                icon={<IcCrossCircle className="mr-2" />}
                                            />
                                        )}
                                        {canWipeOrExport && (
                                            <Button loading={loadingDownload} onClick={handleExport}>
                                                <IcArrowDownLine className="mr-2" />
                                                {c('Action').t`Export`}
                                            </Button>
                                        )}
                                    </ButtonGroup>
                                    {pagination}
                                </div>
                            }
                        />
                        <DashboardCard>
                            {/* An organization's log policy covers Sentinel too */}
                            {!hasB2BLogs && <LogsSentinelBanner app={app} sentinelPath={sentinelPath} />}
                            <LogsTable {...logsProps} headingId={logsHeadingId} />
                        </DashboardCard>
                    </div>
                ) : (
                    <SettingsIllustrationCard image={inactiveImg}>
                        {c('Info').t`No events yet. Enable account monitor to start loading events.`}
                    </SettingsIllustrationCard>
                )}
            </div>
        </>
    );
};

export default LogsSection;
