import type { CSSProperties, ReactNode } from 'react';

import { c } from 'ttag';

import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Info from '@proton/components/components/link/Info';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableCell from '@proton/components/components/table/TableCell';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableHeaderCell from '@proton/components/components/table/TableHeaderCell';
import TableRow from '@proton/components/components/table/TableRow';
import Time from '@proton/components/components/time/Time';
import { getSettingsCardTableProps } from '@proton/components/containers/account/getSettingsCardTableProps';
import { GenericErrorDisplay } from '@proton/components/containers/error/GenericError';
import { getClientIcon } from '@proton/components/containers/sessions/getClientIcon';
import { IcEyeSlash } from '@proton/icons/icons/IcEyeSlash';
import { IcShieldFilled } from '@proton/icons/icons/IcShieldFilled';
import { type AuthLog, AuthLogStatus, ProtectionType } from '@proton/shared/lib/authlog/AuthLog';
import { PROTON_SENTINEL_NAME, SETTINGS_PROTON_SENTINEL_STATE } from '@proton/shared/lib/constants';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';
import emptySearchSvg from '@proton/styles/assets/img/illustrations/empty-search.svg';
import clsx from '@proton/utils/clsx';

import EventCell from './EventCell';

interface Props {
    logs: AuthLog[];
    logAuth: SETTINGS_LOG_AUTH_STATE;
    protonSentinel: SETTINGS_PROTON_SENTINEL_STATE;
    loading: boolean;
    error: boolean;
    isB2B?: boolean;
    /** The id of the visible "Security logs" heading, which names the table for screen readers */
    headingId?: string;
}

// No utility class has this background: the same signal color as the Dark Web Monitoring breach warning
const failedAttemptStyle: CSSProperties = { backgroundColor: 'var(--signal-danger-minor-2)' };

const cellLabelStyle: CSSProperties = { '--w-custom': '8rem' };

/**
 * A cell's value, with the column's name on its left once rows stack (the header row is hidden then), so values and
 * hidden-value icons line up next to their labels
 */
const LabelledValue = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="flex flex-nowrap gap-2">
        <span className="show-when-stacked shrink-0 w-custom text-sm color-weak" style={cellLabelStyle}>
            {label}
        </span>
        <div className="flex-1 min-w-0">{children}</div>
    </div>
);

const HiddenValue = ({ tooltip }: { tooltip?: string }) => {
    const icon = (
        <span className="inline-flex">
            <IcEyeSlash className="color-hint" aria-hidden="true" />
            {/* translator: screen reader text for a value the security logs don't record with the current settings */}
            <span className="sr-only">{c('Info').t`Not recorded`}</span>
        </span>
    );
    // Not described by the tooltip: it only exists while open, so the description would point to nothing
    return tooltip ? (
        <Tooltip title={tooltip} describeChild={false}>
            {icon}
        </Tooltip>
    ) : (
        icon
    );
};

/**
 * What Sentinel did about an event: a shield and the backend's description (e.g. "Recovery verification"), in red when
 * it blocked the attempt. Nothing when no protection applied, or when it judged the event safe (`OK`)
 */
const ProtectionValue = ({ log }: { log: AuthLog }) => {
    if (!log.ProtectionDesc || log.Protection === ProtectionType.OK) {
        return null;
    }
    const isBlocked = log.Protection === ProtectionType.BLOCKED;
    return (
        <span className={clsx('flex flex-nowrap items-start gap-2', isBlocked && 'color-danger')}>
            <Tooltip title={PROTON_SENTINEL_NAME} openDelay={0} closeDelay={150} longTapDelay={0}>
                <IcShieldFilled className={clsx('shrink-0 mt-0.5', isBlocked ? 'color-danger' : 'color-primary')} />
            </Tooltip>
            <span className="text-break">{log.ProtectionDesc}</span>
        </span>
    );
};

/** "android-vpn@3.0.3" → "android-vpn 3.0.3" */
const formatAppVersion = (appVersion: string) => appVersion.replace('@', ' ');

/** Why there's no log to show: the organization's monitor is off, the logs failed to load, or there are none yet */
const LogsMessage = ({ logAuth, error }: Pick<Props, 'logAuth' | 'error'>) => {
    // Only with the organization's log policy: the section shows no logs while the user's own monitor is off
    if (logAuth === SETTINGS_LOG_AUTH_STATE.DISABLE) {
        return (
            <GenericErrorDisplay
                title={c('Title').t`There are no events for your account`}
                customImage={emptySearchSvg}
            >
                <div className="text-weak text-sm color-weak text-center">
                    {c('Error message').t`Ask your administrator to enable Account monitor.`}
                </div>
            </GenericErrorDisplay>
        );
    }
    // A failed load has no logs either: say it failed rather than that there are none
    if (error) {
        return <Banner variant={BannerVariants.DANGER}>{c('Info').t`Failed to fetch logs.`}</Banner>;
    }
    return <Banner variant={BannerVariants.INFO}>{c('Info').t`No logs yet.`}</Banner>;
};

/**
 * Security › Account monitor: the security logs as a table in the card, in four columns. What detailed events or
 * Sentinel would add shows as a hidden value with a tooltip, and failed attempts that Sentinel reports are red. Rows
 * stack when the card gets narrow (Table `responsive="stacked"`), each value next to its column's name.
 */
const LogsTable = ({ logs, logAuth, protonSentinel, loading, error, isB2B, headingId }: Props) => {
    if (!loading && (logAuth === SETTINGS_LOG_AUTH_STATE.DISABLE || !logs.length || error)) {
        return (
            <div className="p-4">
                <LogsMessage logAuth={logAuth} error={error} />
            </div>
        );
    }

    const isDetailed = logAuth === SETTINGS_LOG_AUTH_STATE.ADVANCED;
    const isSentinelOn = protonSentinel === SETTINGS_PROTON_SENTINEL_STATE.ENABLED;

    const deviceLabel = c('Header').t`Device and app`;
    const ipLabel = c('Header').t`IP, location and ISP`;
    const protectionLabel = c('Header').t`Protection`;

    // Not when the organization enforces its log policy, which covers Sentinel: members can't turn it on
    const sentinelTooltip = isB2B ? undefined : c('Tooltip').t`Enable ${PROTON_SENTINEL_NAME} to see this information`;

    const headerCell = (label: string, info?: string) => (
        <TableHeaderCell className="w-1/4">
            <span className="flex flex-nowrap items-center gap-1">
                {label}
                {info && <Info className="shrink-0" title={info} />}
            </span>
        </TableHeaderCell>
    );

    return (
        <Table {...getSettingsCardTableProps()} aria-labelledby={headingId} data-testid="security-logs">
            <TableHeader>
                <TableRow>
                    {headerCell(c('Header').t`Event`)}
                    {headerCell(deviceLabel, c('Tooltip').t`Device name and app version`)}
                    {headerCell(
                        ipLabel,
                        c('Tooltip').t`Origin IP address, approximate location and internet service provider (ISP)`
                    )}
                    {headerCell(protectionLabel, c('Tooltip').t`Any protection applied to suspicious activity`)}
                </TableRow>
            </TableHeader>
            <TableBody loading={loading} colSpan={4}>
                {logs.map((log, index) => {
                    const isFailedWithSentinel = isSentinelOn && log.Status === AuthLogStatus.Failure;
                    const ClientIcon = log.AppVersion ? getClientIcon(log.AppVersion) : undefined;

                    return (
                        <TableRow
                            // Logs have no ID, and without detailed events nothing else tells two attempts in the
                            // same second apart: the page position does, as the page is fetched as a whole
                            // eslint-disable-next-line react/no-array-index-key
                            key={`${log.Time}-${log.Event}-${index}`}
                            data-testid="security-log"
                            style={isFailedWithSentinel ? failedAttemptStyle : undefined}
                        >
                            <TableCell className="align-top">
                                <EventCell description={log.Description} status={log.Status} />
                                <Time format="PPp" className="block text-sm color-weak pl-6">
                                    {log.Time}
                                </Time>
                            </TableCell>
                            <TableCell className="align-top">
                                <LabelledValue label={deviceLabel}>
                                    <div className="flex flex-nowrap gap-2">
                                        {isSentinelOn && ClientIcon && (
                                            <ClientIcon className="shrink-0 mt-0.5 color-weak" />
                                        )}
                                        <div className="min-w-0">
                                            {isSentinelOn && log.Device && (
                                                <div className="text-break">{log.Device}</div>
                                            )}
                                            <div
                                                className={
                                                    isSentinelOn ? 'text-break text-sm color-weak' : 'text-break'
                                                }
                                            >
                                                {log.AppVersion ? formatAppVersion(log.AppVersion) : '-'}
                                            </div>
                                            {!isSentinelOn && <HiddenValue tooltip={sentinelTooltip} />}
                                        </div>
                                    </div>
                                </LabelledValue>
                            </TableCell>
                            <TableCell className="align-top">
                                <LabelledValue label={ipLabel}>
                                    {isDetailed ? (
                                        <>
                                            <code className="block text-break">{log.IP || '-'}</code>
                                            {isSentinelOn ? (
                                                <>
                                                    {log.Location && <div className="text-break">{log.Location}</div>}
                                                    {log.InternetProvider && (
                                                        <div className="text-break text-sm color-weak">
                                                            {log.InternetProvider}
                                                        </div>
                                                    )}
                                                </>
                                            ) : (
                                                // Location and ISP need Sentinel. Nothing to locate without an IP,
                                                // e.g. for events recorded before detailed events were on
                                                log.IP && <HiddenValue tooltip={sentinelTooltip} />
                                            )}
                                        </>
                                    ) : (
                                        // Not when the organization enforces its log policy: members have no
                                        // toggle to turn detailed events on
                                        <HiddenValue
                                            tooltip={
                                                isB2B
                                                    ? undefined
                                                    : c('Tooltip').t`Enable detailed events to see the IP address`
                                            }
                                        />
                                    )}
                                </LabelledValue>
                            </TableCell>
                            <TableCell className="align-top">
                                <LabelledValue label={protectionLabel}>
                                    {isSentinelOn ? (
                                        <ProtectionValue log={log} />
                                    ) : (
                                        <HiddenValue tooltip={sentinelTooltip} />
                                    )}
                                </LabelledValue>
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
};

export default LogsTable;
