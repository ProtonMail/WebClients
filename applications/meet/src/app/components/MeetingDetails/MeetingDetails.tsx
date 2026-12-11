import type { ReactNode } from 'react';
import { useMemo } from 'react';

import { c, msgid } from 'ttag';

import { Card } from '@proton/atoms/Card/Card';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Info from '@proton/components/components/link/Info';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableCell from '@proton/components/components/table/TableCell';
import TableRow from '@proton/components/components/table/TableRow';
import { IcMeetCopy } from '@proton/icons/icons/IcMeetCopy';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { useMeetings } from '@proton/meet/store/hooks/useMeetings';
import { selectEvents } from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    selectInstantMeeting,
    selectKeyRotationLogs,
    selectMeetingLink,
    selectMeetingName,
    selectMlsGroupState,
} from '@proton/meet/store/slices/currentMeeting';
import { selectParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import { selectTotalParticipantCount } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { MeetingSideBars, selectSideBarState, toggleSideBarState } from '@proton/meet/store/slices/uiStateSlice';
import { TelemetryMeetDashboardEvents, sendMeetDashboardEvent } from '@proton/meet/telemetry/meetTelemetry';
import type { KeyRotationLog } from '@proton/meet/types/types';
import {
    formatInTimeZone,
    formatIntlInTimeZone,
    getDeviceTimeZone,
    isTimeZoneKnown,
} from '@proton/shared/lib/date/zonedTime';
import { dateLocale } from '@proton/shared/lib/i18n';
import type { Meeting } from '@proton/shared/lib/interfaces/Meet';
import { parseMeetingLink } from '@proton/shared/lib/meet/parseMeetingLink';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { SideBar } from '../../atoms/SideBar/SideBar';
import { SideBarTitle } from '../../atoms/SideBar/SideBarTitle';
import { useMeetContext } from '../../contexts/MeetContext';
import { useCopyTextToClipboard } from '../../hooks/useCopyTextToClipboard';
import { MismatchStage, useMismatchStage } from '../../hooks/useMismatchStage';
import type { ActivityEventRow } from './getActivityEventRows';
import { getActivityEventRows } from './getActivityEventRows';

import './MeetingDetails.scss';

const ValueWithInfo = ({ value, info }: { value: ReactNode; info: string }) => (
    <span className="flex items-center justify-space-between gap-2">
        <span className="text-ellipsis">{value}</span>
        <Info title={info} className="shrink-0" />
    </span>
);

const getParticipantNameElement = (name: string) => (
    <span key="name" className="text-ellipsis-two-lines text-break min-w-0" title={name}>
        {name}
    </span>
);

const participantEventClassName = 'flex flex-nowrap items-end gap-1';

type ActivityEventRowOfKind<Kind extends ActivityEventRow['kind']> = Extract<ActivityEventRow, { kind: Kind }>;

const activityEventCells: {
    [Kind in ActivityEventRow['kind']]: {
        className?: string;
        render: (row: ActivityEventRowOfKind<Kind>) => ReactNode;
    };
} = {
    ownJoin: {
        className: 'color-norm',
        render: () => c('Info').t`You joined`,
    },
    participantJoined: {
        className: 'color-norm',
        render: ({ name }) => {
            if (!name) {
                return c('Info').t`A participant joined`;
            }
            const participantName = getParticipantNameElement(name);
            // translator: ${participantName} is the display name of the participant who joined the meeting, e.g. "Alice joined"
            return <span className={participantEventClassName}>{c('Info').jt`${participantName} joined`}</span>;
        },
    },
    participantLeft: {
        className: 'color-norm',
        render: ({ name }) => {
            if (!name) {
                return c('Info').t`A participant left`;
            }
            const participantName = getParticipantNameElement(name);
            // translator: ${participantName} is the display name of the participant who left the meeting, e.g. "Alice left"
            return <span className={participantEventClassName}>{c('Info').jt`${participantName} left`}</span>;
        },
    },
    firstEpoch: {
        className: 'color-hint',
        // translator: the encryption epoch of the meeting when you joined, e.g. "Epoch 3"
        render: ({ epoch }) => c('Info').t`Epoch ${epoch}`,
    },
    epochChange: {
        className: 'color-hint',
        // translator: the encryption epoch changed from one number to the next, e.g. "Epoch 3 → 4"
        render: ({ previousEpoch, epoch }) => c('Info').t`Epoch ${previousEpoch} → ${epoch}`,
    },
    epochError: {
        render: ({ epoch }) => c('Info').t`Error at epoch ${epoch}`,
    },
};

const getActivityEventCell = <Kind extends ActivityEventRow['kind']>(row: ActivityEventRowOfKind<Kind>) => {
    const cell = activityEventCells[row.kind];
    return { className: cell.className, content: cell.render(row) };
};

export const MeetingDetails = ({ currentMeeting }: { currentMeeting?: Meeting }) => {
    const dispatch = useMeetDispatch();
    const isMeetAllowMLSLogExportEnabled = useFlag('MeetAllowMLSLogExport');
    const isActivityEventsJoinLeaveEnabled = useFlag('MeetActivityEventsJoinLeave');
    const copyTextToClipboard = useCopyTextToClipboard();

    const { getKeychainIndexInformation } = useMeetContext();
    const keyRotationLogs = useMeetSelector(selectKeyRotationLogs);
    const participantEvents = useMeetSelector(selectEvents);
    const participantNameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const mlsGroupState = useMeetSelector(selectMlsGroupState);
    const meetingLink = useMeetSelector(selectMeetingLink);
    const instantMeeting = useMeetSelector(selectInstantMeeting);

    const meetingName = useMeetSelector(selectMeetingName);

    const participantCount = useMeetSelector(selectTotalParticipantCount);
    const mlsMemberCount = mlsGroupState?.memberCount ?? 0;
    const mismatchStage = useMismatchStage();
    // translator: 8 members
    const mlsMemberCountText = c('Info').ngettext(
        msgid`${mlsMemberCount} member`,
        `${mlsMemberCount} members`,
        mlsMemberCount
    );
    // translator: 7 participants are connected, while the secure group has 8 members. This may happen temporarily after someone joins or leaves.
    const mlsMismatchText = c('Info').ngettext(
        msgid`${participantCount} participant is connected, while the secure group has ${mlsMemberCountText}. This may happen temporarily after someone joins or leaves.`,
        `${participantCount} participants are connected, while the secure group has ${mlsMemberCountText}. This may happen temporarily after someone joins or leaves.`,
        participantCount
    );
    const participantsCountMismatchWarning = c('Info')
        .t`Participants shows who is currently connected. MLS members shows who is included in the meeting’s security group. These numbers can differ briefly, but this difference has lasted longer than expected.`;
    const mismatchTextByStage: Record<Exclude<MismatchStage, MismatchStage.Hidden>, string> = {
        [MismatchStage.Info]: mlsMismatchText,
        [MismatchStage.Warning]: participantsCountMismatchWarning,
        [MismatchStage.HostAway]: c('Info')
            .t`The host isn’t in the meeting right now. The participant counts will match again when the host joins.`,
    };

    const sideBarState = useMeetSelector(selectSideBarState);

    const timeZone =
        currentMeeting?.Timezone && isTimeZoneKnown(currentMeeting.Timezone)
            ? currentMeeting.Timezone
            : getDeviceTimeZone();

    const startDate = currentMeeting?.StartTime ? new Date(1000 * Number(currentMeeting.StartTime)) : null;

    const formattedStartDate = startDate
        ? formatIntlInTimeZone(
              startDate,
              timeZone,
              { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
              dateLocale.code
          )
        : null;

    const startTime = startDate
        ? formatIntlInTimeZone(startDate, timeZone, { hour: '2-digit', minute: '2-digit', hour12: false })
        : undefined;

    const endTime = currentMeeting?.EndTime
        ? formatIntlInTimeZone(1000 * Number(currentMeeting.EndTime), timeZone, {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
          })
        : null;

    const getEncryptionLogs = () => {
        return JSON.stringify(
            {
                keyRotationLogs,
                keychainIndexInformation: getKeychainIndexInformation() ?? [],
            },
            null,
            2
        );
    };

    if (!sideBarState[MeetingSideBars.MeetingDetails]) {
        return null;
    }

    return (
        <SideBar
            onClose={() => dispatch(toggleSideBarState(MeetingSideBars.MeetingDetails))}
            aria-label={c('Aria').t`Meeting details`}
            absoluteHeader={true}
            paddingClassName="py-4"
            paddingHeaderClassName="px-4"
            header={
                <div className="flex items-center">
                    <SideBarTitle className="text-3xl text-semibold">{c('Title').t`Info`}</SideBarTitle>
                </div>
            }
        >
            <section className="flex-1 overflow-auto min-h-0 px-4 outline-none--at-all">
                <div className="meeting-info-wrapper meet-radius p-4 mt-20">
                    <h3 className="text-semibold text-rg mb-4">
                        {instantMeeting ? c('Title').t`Meeting details` : c('Title').t`Meeting`}
                    </h3>
                    <Table className="mb-0">
                        <TableBody>
                            <TableRow>
                                <TableCell type="header" scope="row" className="align-top color-weak w-1/3 pl-0">{c(
                                    'Title'
                                ).t`Title`}</TableCell>
                                <TableCell className="text-ellipsis">{meetingName}</TableCell>
                            </TableRow>
                            {formattedStartDate && (
                                <TableRow>
                                    <TableCell type="header" scope="row" className="align-top color-weak w-1/3 pl-0">{c(
                                        'Title'
                                    ).t`Date`}</TableCell>
                                    <TableCell>{formattedStartDate}</TableCell>
                                </TableRow>
                            )}
                            {startTime && (
                                <TableRow>
                                    <TableCell type="header" scope="row" className="align-top color-weak w-1/3 pl-0">{c(
                                        'Title'
                                    ).t`Time`}</TableCell>
                                    <TableCell className="time-cell">
                                        {startTime} {endTime ? `- ${endTime}` : ''} ({timeZone})
                                    </TableCell>
                                </TableRow>
                            )}
                            <TableRow>
                                <TableCell type="header" scope="row" className="align-top color-weak w-1/3 pl-0">{c(
                                    'Title'
                                ).t`Invite link`}</TableCell>
                                <TableCell className="text-break-all overflow-hidden">
                                    <a
                                        href={meetingLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="meeting-invite-link inline-block align-middle w-full color-primary hover:color-primary text-no-decoration"
                                        onClick={(event) => {
                                            event.preventDefault();
                                            sendMeetDashboardEvent(TelemetryMeetDashboardEvents.meeting_link_copied, {
                                                source: 'meeting_details',
                                            });
                                            void copyTextToClipboard(meetingLink);
                                        }}
                                        aria-label={c('Label').t`Copy invite link`}
                                    >
                                        {meetingLink}
                                    </a>
                                </TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                <div className="meeting-info-wrapper meeting-info-mls-wrapper meet-radius overflow-hidden p-4">
                    <h3 className="text-semibold text-rg mb-4">{c('Title').t`Messaging Layer Security`}</h3>
                    {mlsGroupState && mlsGroupState.displayCode !== null && (
                        <Table className="mb-0">
                            <TableBody>
                                <TableRow>
                                    <TableCell type="header" scope="row" className="align-top color-weak w-1/3 pl-0">{c(
                                        'Title'
                                    ).t`Security code`}</TableCell>
                                    <TableCell>
                                        <button
                                            className="color-primary cursor-pointer unstyled p-0 m-0 flex flex-wrap gap-1 text-monospace"
                                            onClick={() => {
                                                void copyTextToClipboard(mlsGroupState.displayCode!);
                                            }}
                                        >
                                            {mlsGroupState
                                                .displayCode!.match(/.{1,4}/g) // separate every 4 characters
                                                ?.map((group, i) => (
                                                    <span key={i} className={i % 2 === 0 ? 'color-norm' : 'color-hint'}>
                                                        {group}
                                                    </span>
                                                ))}
                                        </button>
                                    </TableCell>
                                </TableRow>
                                <TableRow>
                                    <TableCell type="header" scope="row" className="align-top color-weak w-1/3 pl-0">{c(
                                        'Title'
                                    ).t`Participants`}</TableCell>
                                    <TableCell>
                                        <ValueWithInfo
                                            value={participantCount}
                                            info={c('Tooltip').t`People currently connected to the meeting`}
                                        />
                                    </TableCell>
                                </TableRow>
                                {mlsGroupState.memberCount !== null && (
                                    <TableRow>
                                        <TableCell
                                            type="header"
                                            scope="row"
                                            className="align-top color-weak w-1/3 pl-0"
                                        >{c('Title').t`MLS members`}</TableCell>
                                        <TableCell>
                                            <ValueWithInfo
                                                value={mlsGroupState.memberCount}
                                                info={c('Tooltip').t`People included in meeting's MLS group`}
                                            />
                                        </TableCell>
                                    </TableRow>
                                )}
                                <TableRow>
                                    <TableCell type="header" scope="row" className="align-top color-weak w-1/3 pl-0">{c(
                                        'Title'
                                    ).t`Epoch`}</TableCell>
                                    <TableCell className="text-ellipsis">{mlsGroupState.epoch.toString()}</TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    )}
                    {mismatchStage !== MismatchStage.Hidden && (
                        <Card
                            bordered={false}
                            background={false}
                            className={clsx(
                                'meeting-count-mismatch-card mt-5',
                                mismatchStage === MismatchStage.Warning && 'meeting-count-mismatch-card--warning'
                            )}
                        >
                            <span className="color-norm">{c('Title').t`Participant counts don’t match`}</span>
                            <p className="color-weak mb-0">{mismatchTextByStage[mismatchStage]}</p>
                        </Card>
                    )}
                </div>

                <div className="meeting-info-wrapper meeting-info-mls-wrapper meet-radius overflow-hidden p-4">
                    <div className="mb-4 flex justify-space-between items-center w-full">
                        <h3 className="text-semibold text-rg">{c('Title').t`Activity events`}</h3>
                        {isMeetAllowMLSLogExportEnabled && (
                            <Tooltip title={c('Label').t`Copy all activity events`}>
                                <button
                                    className="color-primary cursor-pointer unstyled p-0 m-0"
                                    onClick={() => {
                                        void copyTextToClipboard(getEncryptionLogs());
                                    }}
                                >
                                    <IcMeetCopy alt={c('Label').t`Copy all activity events`} />
                                </button>
                            </Tooltip>
                        )}
                    </div>
                    <Table className="mb-0">
                        <TableBody>
                            {isActivityEventsJoinLeaveEnabled
                                ? getActivityEventRows({
                                      keyRotationLogs,
                                      participantEvents,
                                      nameMap: participantNameMap,
                                  }).map((row) => {
                                      const { className, content } = getActivityEventCell(row);
                                      return (
                                          <TableRow key={row.id}>
                                              <TableCell
                                                  type="header"
                                                  scope="row"
                                                  className="align-top color-weak w-1/3 pl-0"
                                              >
                                                  <time dateTime={row.timestamp.toString()}>
                                                      {formatInTimeZone(
                                                          row.timestamp,
                                                          getDeviceTimeZone(),
                                                          'HH:mm:ss',
                                                          {
                                                              locale: dateLocale,
                                                          }
                                                      )}
                                                  </time>
                                              </TableCell>
                                              <TableCell className={className}>{content}</TableCell>
                                          </TableRow>
                                      );
                                  })
                                : keyRotationLogs.map((log: KeyRotationLog, index: number) => {
                                      const errorMessage =
                                          log.type === 'error' ? c('Title').t`Error at epoch ${log.epoch}` : '';
                                      const prevLog = keyRotationLogs[index - 1] ?? null;
                                      const logMessage =
                                          index === 0
                                              ? c('Title').t`Joined at epoch ${log.epoch}`
                                              : c('Title').t`Epoch ${prevLog.epoch} → ${log.epoch}`;

                                      const content = log.type === 'error' ? errorMessage : logMessage;
                                      return (
                                          <TableRow key={log.timestamp}>
                                              <TableCell type="header" scope="row" className="color-weak w-1/3 pl-0">
                                                  <time dateTime={log.timestamp.toString()}>
                                                      {formatInTimeZone(
                                                          log.timestamp,
                                                          getDeviceTimeZone(),
                                                          'HH:mm:ss',
                                                          {
                                                              locale: dateLocale,
                                                          }
                                                      )}
                                                  </time>
                                              </TableCell>
                                              <TableCell>{content}</TableCell>
                                          </TableRow>
                                      );
                                  })}
                        </TableBody>
                    </Table>
                </div>
            </section>
        </SideBar>
    );
};

export const WrappedMeetingDetails = () => {
    const meetingLink = useMeetSelector(selectMeetingLink);
    const { meetingId } = parseMeetingLink(meetingLink);

    const [meetings] = useMeetings();

    const currentMeeting = useMemo(() => {
        return ((meetings ?? []) as Meeting[]).find((meeting) => meeting.MeetingLinkName === meetingId);
    }, [meetings, meetingId]);

    return <MeetingDetails currentMeeting={currentMeeting} />;
};
