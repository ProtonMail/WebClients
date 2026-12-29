import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Badge } from '@proton/atoms/Badge/Badge';
import { Button } from '@proton/atoms/Button/Button';
import { DashboardCard } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGrid, DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Href } from '@proton/atoms/Href/Href';
import { Table } from '@proton/atoms/Table/Table';
import { TableBody } from '@proton/atoms/Table/TableBody';
import { TableCell } from '@proton/atoms/Table/TableCell';
import { TableHeader } from '@proton/atoms/Table/TableHeader';
import { TableRow } from '@proton/atoms/Table/TableRow';
import { Time } from '@proton/atoms/Time/Time';
import useIsMounted from '@proton/hooks/useIsMounted';
import useLoading from '@proton/hooks/useLoading';
import { querySessions, revokeOtherSessions, revokeSession } from '@proton/shared/lib/api/auth';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import noop from '@proton/utils/noop';

import useModalState from '../../components/modalTwo/useModalState';
import Pagination from '../../components/pagination/Pagination';
import usePagination from '../../components/pagination/usePagination';
import Prompt from '../../components/prompt/Prompt';
import TableHeaderCell from '../../components/table/TableHeaderCell';
import useAuthentication from '../../hooks/useAuthentication';
import { getSettingsCardTableProps } from '../account/getSettingsCardTableProps';
import SessionAction from './SessionAction';
import { getClientIcon } from './getClientIcon';
import type { Session } from './interface';

const PAGE_SIZE = 10;

/**
 * Session management: the description, then the sessions in a card, the current one marked, with a button to revoke
 * each other session and one to revoke them all. Rows stack when the card gets narrow (Table `responsive="stacked"`):
 * the date and badge then go under the app name, and the revoke button stays on its right.
 */
const SessionsSection = () => {
    const { createNotification } = useNotifications();
    const isMounted = useIsMounted();
    const api = useApi();
    const authentication = useAuthentication();
    const [confirmProps, setConfirm, renderConfirm] = useModalState();
    const [loading, withLoading] = useLoading();
    const [loadingRevokeAll, withLoadingRevokeAll] = useLoading();
    const [state, setState] = useState<{ sessions: Session[]; total: number }>({ sessions: [], total: 0 });
    const { page, list, onNext, onPrevious, onSelect } = usePagination(state.sessions, 1, PAGE_SIZE);

    const handleRevoke = async (UID: string) => {
        await api(revokeSession(UID));
        setState(({ sessions }) => {
            const newSessions = sessions.filter(({ UID: otherUID }) => UID !== otherUID);
            return {
                sessions: newSessions,
                total: newSessions.length,
            };
        });
        createNotification({ text: c('Success').t`Session revoked` });
    };

    const handleRevokeAllSessions = async () => {
        await api(revokeOtherSessions());
        const selfUID = authentication.getUID();
        setState(({ sessions }) => {
            const newSessions = sessions.filter(({ UID: otherUID }) => selfUID === otherUID);
            return {
                sessions: newSessions,
                total: newSessions.length,
            };
        });
        createNotification({ text: c('Success').t`Sessions revoked` });
    };

    useEffect(() => {
        const fetchSessions = async () => {
            const { Sessions } = await api<{ Sessions: Session[] }>(querySessions());
            if (isMounted()) {
                setState({ sessions: Sessions.reverse(), total: Sessions.length }); // Most recent, first
            }
        };
        withLoading(fetchSessions()).catch(noop);
    }, []);

    const currentUID = authentication.getUID();
    const title = c('Title').t`Your sessions`;
    // Nothing to revoke when this is the only session, or the others can't be revoked
    const hasOtherRevocableSessions = state.sessions.some(({ UID, Revocable }) => UID !== currentUID && Revocable);

    const learnMoreUrl = getKnowledgeBaseUrl('/log-out-all-other-sessions');
    const description = (
        <>
            {c('Info').t`Your session stays active until you sign out or change your password.`}
            <br />
            {c('Info').t`Sessions expire after 60 days of inactivity.`}
        </>
    );

    const confirmModal = renderConfirm && (
        <Prompt
            {...confirmProps}
            title={c('Action').t`Revoke all other sessions`}
            buttons={[
                <Button
                    color="norm"
                    onClick={() => {
                        withLoadingRevokeAll(handleRevokeAllSessions()).catch(noop);
                        confirmProps.onClose();
                    }}
                >
                    {c('Action').t`Revoke all other sessions`}
                </Button>,
                <Button onClick={confirmProps.onClose}>{c('Action').t`Cancel`}</Button>,
            ]}
        >
            {c('Info').t`Do you want to revoke all other sessions than the current one?`}
        </Prompt>
    );

    const revokeSessionsButton = (
        <Button shape="outline" className="shrink-0" onClick={() => setConfirm(true)} loading={loadingRevokeAll}>
            {c('Action').t`Revoke all other sessions`}
        </Button>
    );

    const pagination = (
        <Pagination
            page={page}
            total={state.total}
            limit={PAGE_SIZE}
            onNext={onNext}
            onPrevious={onPrevious}
            onSelect={onSelect}
        />
    );

    return (
        <>
            {confirmModal}
            <div className="flex flex-column gap-8">
                <p className="m-0 color-weak">
                    {description} <Href href={learnMoreUrl}>{c('Link').t`Learn more`}</Href>
                </p>
                <DashboardGrid>
                    <DashboardGridSectionHeader
                        title={title}
                        subtitle={c('Description').t`Where you're signed in`}
                        cta={hasOtherRevocableSessions && revokeSessionsButton}
                    />
                    <DashboardCard className="h-fit-content">
                        <Table
                            // The card has no padding of its own: the cells carry it, also once rows stack
                            {...getSettingsCardTableProps()}
                            hasActions
                            // Stack below 50rem: the four columns need about that much, the badge and button never shrink
                            responsiveBreakpoint="wide"
                            aria-label={title}
                        >
                            <TableHeader>
                                <TableRow>
                                    {/* Shares of the width, not set widths: in a table a set width is a minimum, so set widths
                                    could make it wider than the card. The status column takes what's left, so the date
                                    stays next to the app */}
                                    <TableHeaderCell className="w-2/5">{c('Title').t`App`}</TableHeaderCell>
                                    <TableHeaderCell className="w-1/5">{c('Title').t`Started at`}</TableHeaderCell>
                                    {/* No visible names for these two, as in the design */}
                                    <TableHeaderCell>
                                        <span className="sr-only">{c('Title').t`Status`}</span>
                                    </TableHeaderCell>
                                    <TableHeaderCell>
                                        <span className="sr-only">{c('Title').t`Action`}</span>
                                    </TableHeaderCell>
                                </TableRow>
                            </TableHeader>
                            <TableBody loading={loading} colSpan={4}>
                                {list.map((session) => {
                                    const Icon = getClientIcon(session.ClientID);
                                    const currentBadge = session.UID === currentUID && (
                                        <Badge type="info" className="m-0 text-nowrap">
                                            {c('Badge for user sessions table').t`Current session`}
                                        </Badge>
                                    );
                                    const postQuantumBadge = session.PgpV6Capable === false && (
                                        <Badge
                                            type="success"
                                            className="m-0 text-nowrap"
                                            url={getKnowledgeBaseUrl('/mail-post-quantum-protection')}
                                        >
                                            {c('Badge for user sessions table').t`Update app to enable PQC support`}
                                        </Badge>
                                    );
                                    const startedAt = <Time format="PPp">{session.CreateTime}</Time>;

                                    return (
                                        // Once stacked, the app and its revoke button stay side by side (flex-when-stacked)
                                        <TableRow key={session.UID} data-testid="session" className="flex-when-stacked">
                                            <TableCell className="flex-1 min-w-0">
                                                <div className="flex flex-nowrap items-center gap-3">
                                                    <Icon size={6} className="shrink-0 color-weak" />
                                                    <div className="flex-1 min-w-0">
                                                        {/* Zero width so a long name truncates instead of widening the column */}
                                                        <div
                                                            className="text-ellipsis w-0 min-w-full"
                                                            title={session.LocalizedClientName}
                                                        >
                                                            {session.LocalizedClientName}
                                                        </div>
                                                        <div className="show-when-stacked">
                                                            {/* The badge under the date, not next to it */}
                                                            <div className="flex flex-column items-start gap-1 text-sm color-weak">
                                                                {startedAt}
                                                                {currentBadge}
                                                                {postQuantumBadge}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="hide-when-stacked text-sm color-weak">
                                                {startedAt}
                                            </TableCell>
                                            <TableCell className="hide-when-stacked">
                                                {currentBadge}
                                                {postQuantumBadge}
                                            </TableCell>
                                            <TableCell className="shrink-0 text-nowrap">
                                                <div
                                                    className="min-h-custom flex items-center justify-end"
                                                    style={{ '--min-h-custom': '2.25rem' }}
                                                >
                                                    <SessionAction
                                                        session={session}
                                                        currentUID={currentUID}
                                                        onRevoke={
                                                            session.Revocable
                                                                ? () => handleRevoke(session.UID)
                                                                : undefined
                                                        }
                                                    />
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                        {state.total > PAGE_SIZE && (
                            <div className="flex justify-end border-top border-weak p-4">{pagination}</div>
                        )}
                    </DashboardCard>
                </DashboardGrid>
            </div>
        </>
    );
};

export default SessionsSection;
