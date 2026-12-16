import { getApiError, getIsConnectionIssue } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { HTTP_STATUS_CODE, SECOND } from '@proton/shared/lib/constants';
import { ApiError, serializeApiErrorData } from '@proton/shared/lib/fetch/ApiError';
import { MEETING_LINK_ID_LENGTH } from '@proton/shared/lib/meet/parseMeetingLink';

import type { ReportMeetError } from '../hooks/useMeetErrorReporting';
import {
    decryptBreakoutAnnouncementWithKey,
    decryptBreakoutLabelWithKey,
    encryptBreakoutAnnouncementWithKey,
} from './cryptoUtils';

export type BreakoutSessionState = 'Open' | 'Closing';

export interface BreakoutRoom {
    roomName: string;
    label: string;
}

export interface BreakoutSession {
    state: BreakoutSessionState;
    rooms: BreakoutRoom[];
    allowReturnToMain: boolean;
    returnBy: number | null;
    myRoomName: string | null;
    assignments: Record<string, string> | null;
}

// The room a host or admin chose to be in, null for the main room, instead of following their assignment
export interface BreakoutHostVisit {
    roomName: string | null;
}

export interface BreakoutAnnouncement {
    id: string;
    message: string;
    sentAtMs: number;
}

interface EncryptedBreakoutRoom {
    roomName: string;
    encryptedLabel: string;
}

interface EncryptedBreakoutAnnouncement {
    id: string;
    encryptedMessage: string;
}

type BreakoutSessionSettings = Pick<BreakoutSession, 'state' | 'allowReturnToMain' | 'returnBy'>;

interface EncryptedBreakoutSession extends Omit<BreakoutSession, 'rooms'> {
    rooms: EncryptedBreakoutRoom[];
}

export interface BreakoutMetadata extends BreakoutSessionSettings {
    rooms: EncryptedBreakoutRoom[];
    announcement: EncryptedBreakoutAnnouncement | null;
    publishedAt: number;
}

export interface DecryptedBreakoutMetadata extends BreakoutSessionSettings {
    rooms: BreakoutRoom[];
    announcement: BreakoutAnnouncement | null;
    publishedAt: number;
}

type ParseResult<Value> = { ok: true; value: Value } | { ok: false; field: string };

const valid = <Value>(value: Value): ParseResult<Value> => ({ ok: true, value });

const invalid = (field: string) => ({ ok: false, field }) as const;

export const MAX_BREAKOUT_ROOMS = 20;
const RETURN_WINDOW_SECONDS = 10;

const ROOM_NAME_CHARACTER = '[0-9ABCDEFGHJKMNPQRSTVWXYZ]';
const BREAKOUT_ROOM_NAME_PATTERN = new RegExp(
    `^${ROOM_NAME_CHARACTER}{${MEETING_LINK_ID_LENGTH}}-${ROOM_NAME_CHARACTER}{6}$`
);

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const isBreakoutRoomName = (value: unknown): value is string =>
    typeof value === 'string' && BREAKOUT_ROOM_NAME_PATTERN.test(value);

const isSessionState = (value: unknown): value is BreakoutSessionState => value === 'Open' || value === 'Closing';

const parseJsonRecord = (json: string, field: string): ParseResult<JsonRecord> => {
    let value: unknown;
    try {
        value = JSON.parse(json);
    } catch {
        return invalid(field);
    }

    return isRecord(value) ? valid(value) : invalid(field);
};

const parseRoom = (value: unknown, field: string): ParseResult<EncryptedBreakoutRoom> => {
    if (!isRecord(value)) {
        return invalid(field);
    }
    if (!isBreakoutRoomName(value.RoomName)) {
        return invalid(`${field}.RoomName`);
    }
    if (typeof value.EncryptedLabel !== 'string') {
        return invalid(`${field}.EncryptedLabel`);
    }

    return valid({ roomName: value.RoomName, encryptedLabel: value.EncryptedLabel });
};

const parseRooms = (value: unknown, field: string): ParseResult<EncryptedBreakoutRoom[]> => {
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_BREAKOUT_ROOMS) {
        return invalid(field);
    }

    const rooms: EncryptedBreakoutRoom[] = [];
    for (const [index, item] of value.entries()) {
        const room = parseRoom(item, `${field}[${index}]`);
        if (!room.ok) {
            return room;
        }
        rooms.push(room.value);
    }

    return valid(rooms);
};

const parseSessionSettings = (
    value: JsonRecord,
    field: string
): ParseResult<BreakoutSessionSettings & { rooms: EncryptedBreakoutRoom[] }> => {
    const { State, AllowReturnToMain, ReturnBy } = value;
    const rooms = parseRooms(value.Rooms, `${field}.Rooms`);

    if (!rooms.ok) {
        return rooms;
    }
    if (!isSessionState(State)) {
        return invalid(`${field}.State`);
    }
    if (typeof AllowReturnToMain !== 'boolean') {
        return invalid(`${field}.AllowReturnToMain`);
    }
    if (!(ReturnBy === null || isFiniteNumber(ReturnBy))) {
        return invalid(`${field}.ReturnBy`);
    }

    return valid({ state: State, rooms: rooms.value, allowReturnToMain: AllowReturnToMain, returnBy: ReturnBy });
};

const parseAnnouncement = (value: unknown, field: string): ParseResult<EncryptedBreakoutAnnouncement | null> => {
    if (value === null) {
        return valid(null);
    }
    if (!isRecord(value)) {
        return invalid(field);
    }
    if (typeof value.ID !== 'string') {
        return invalid(`${field}.ID`);
    }
    if (typeof value.EncryptedMessage !== 'string') {
        return invalid(`${field}.EncryptedMessage`);
    }

    return valid({ id: value.ID, encryptedMessage: value.EncryptedMessage });
};

const parseAssignments = (value: unknown, field: string): ParseResult<Record<string, string> | null> => {
    // Slim-API sends null to everyone but hosts and admins
    if (value === undefined || value === null) {
        return valid(null);
    }
    if (!Array.isArray(value)) {
        return invalid(field);
    }

    const assignments: Record<string, string> = {};

    for (const [index, assignment] of value.entries()) {
        if (!isRecord(assignment)) {
            return invalid(`${field}[${index}]`);
        }
        if (typeof assignment.ParticipantUUID !== 'string') {
            return invalid(`${field}[${index}].ParticipantUUID`);
        }
        if (!isBreakoutRoomName(assignment.RoomName)) {
            return invalid(`${field}[${index}].RoomName`);
        }

        assignments[assignment.ParticipantUUID] = assignment.RoomName;
    }

    return valid(assignments);
};

export const parseBreakoutMetadata = (metadataJson: string | undefined): ParseResult<BreakoutMetadata | null> => {
    if (!metadataJson) {
        return valid(null);
    }

    const metadata = parseJsonRecord(metadataJson, 'metadata');
    if (!metadata.ok) {
        return metadata;
    }

    const breakout = metadata.value.Breakout;

    if (breakout === undefined || breakout === null) {
        return valid(null);
    }
    if (!isRecord(breakout)) {
        return invalid('Breakout');
    }

    const settings = parseSessionSettings(breakout, 'Breakout');
    if (!settings.ok) {
        return settings;
    }

    const announcement = parseAnnouncement(breakout.Announcement, 'Breakout.Announcement');
    if (!announcement.ok) {
        return announcement;
    }

    if (!isFiniteNumber(breakout.PublishedAt)) {
        return invalid('Breakout.PublishedAt');
    }

    return valid({ ...settings.value, announcement: announcement.value, publishedAt: breakout.PublishedAt });
};

export const parseBreakoutsResponse = (response: unknown): ParseResult<EncryptedBreakoutSession | null> => {
    if (!isRecord(response)) {
        return invalid('response');
    }

    const session = response.Session;

    if (session === null) {
        return valid(null);
    }
    if (!isRecord(session)) {
        return invalid('Session');
    }

    const settings = parseSessionSettings(session, 'Session');
    if (!settings.ok) {
        return settings;
    }

    const myRoomName = session.MyRoomName;
    if (!(myRoomName === null || isBreakoutRoomName(myRoomName))) {
        return invalid('Session.MyRoomName');
    }

    const assignments = parseAssignments(session.Assignments, 'Session.Assignments');
    if (!assignments.ok) {
        return assignments;
    }

    return valid({ ...settings.value, myRoomName, assignments: assignments.value });
};

export const getDesiredRoomName = ({
    session,
    nowMs,
    returnAtMs,
    leftRoomName,
    isHostOrAdmin,
    hostVisit,
}: {
    session: BreakoutSession | null;
    nowMs: number;
    returnAtMs: number | null;
    leftRoomName: string | null;
    isHostOrAdmin: boolean;
    hostVisit: BreakoutHostVisit | null;
}): string | null => {
    const isReturnTime = returnAtMs !== null && nowMs >= returnAtMs;

    if (!session || isReturnTime) {
        return null;
    }

    if (isHostOrAdmin && hostVisit) {
        return hostVisit.roomName;
    }

    return session.myRoomName === leftRoomName ? null : session.myRoomName;
};

export const pickReturnAtMs = (returnBySeconds: number, random = Math.random) =>
    (returnBySeconds - RETURN_WINDOW_SECONDS * random()) * SECOND;

// An API error keeps only its status and response: its request config holds the meeting link name and the body
export const toReportableError = (error: unknown) => (error instanceof ApiError ? serializeApiErrorData(error) : error);

// Reports what a caller swallows, except connection issues and rate limits, which say nothing about breakout rooms
export const reportBreakoutError = (reportMeetError: ReportMeetError, label: string) => (error: unknown) => {
    if (!getIsConnectionIssue(error) && getApiError(error).status !== HTTP_STATUS_CODE.TOO_MANY_REQUESTS) {
        reportMeetError(label, { context: { error: toReportableError(error) } });
    }
};

const decryptLabel = (key: CryptoKey, encryptedLabel: string, reportMeetError: ReportMeetError) =>
    decryptBreakoutLabelWithKey(key, encryptedLabel).catch((error: unknown) => {
        reportMeetError('Breakout room label could not be decrypted', { context: { error } });
        return '';
    });

export const decryptBreakoutRooms = (
    key: CryptoKey,
    rooms: EncryptedBreakoutRoom[],
    reportMeetError: ReportMeetError
): Promise<BreakoutRoom[]> =>
    Promise.all(
        rooms.map(async ({ roomName, encryptedLabel }) => ({
            roomName,
            label: await decryptLabel(key, encryptedLabel, reportMeetError),
        }))
    );

interface BreakoutAnnouncementContent {
    message: string;
    sentAtMs: number;
    // Any room of the session it is sent in, so the server can't show it in a later session
    sessionRoomName: string;
}

// The host's own time and session go inside the ciphertext, which the server can't change, unlike the ID and SentAt it adds
export const encryptBreakoutAnnouncement = (
    key: CryptoKey,
    { message, sentAtMs, sessionRoomName }: BreakoutAnnouncementContent
) =>
    encryptBreakoutAnnouncementWithKey(
        key,
        JSON.stringify({ Message: message, SentAt: sentAtMs, SessionRoomName: sessionRoomName })
    );

const parseAnnouncementContent = (plaintext: string): ParseResult<BreakoutAnnouncementContent> => {
    const content = parseJsonRecord(plaintext, 'announcement');
    if (!content.ok) {
        return content;
    }

    const { Message, SentAt, SessionRoomName } = content.value;
    if (typeof Message !== 'string') {
        return invalid('announcement.Message');
    }
    if (!isFiniteNumber(SentAt)) {
        return invalid('announcement.SentAt');
    }
    if (!isBreakoutRoomName(SessionRoomName)) {
        return invalid('announcement.SessionRoomName');
    }

    return valid({ message: Message, sentAtMs: SentAt, sessionRoomName: SessionRoomName });
};

const decryptAnnouncement = async (
    key: CryptoKey,
    announcement: EncryptedBreakoutAnnouncement | null,
    rooms: EncryptedBreakoutRoom[],
    reportMeetError: ReportMeetError
): Promise<BreakoutAnnouncement | null> => {
    if (!announcement) {
        return null;
    }

    let plaintext: string;
    try {
        plaintext = await decryptBreakoutAnnouncementWithKey(key, announcement.encryptedMessage);
    } catch (error) {
        reportMeetError('Breakout announcement could not be decrypted', { context: { error } });
        return null;
    }

    const content = parseAnnouncementContent(plaintext);
    if (!content.ok) {
        reportMeetError('Breakout announcement is invalid', { context: { field: content.field } });
        return null;
    }

    if (!rooms.some(({ roomName }) => roomName === content.value.sessionRoomName)) {
        reportMeetError('Breakout announcement is from another session');
        return null;
    }

    return { id: announcement.id, message: content.value.message, sentAtMs: content.value.sentAtMs };
};

export const decryptBreakoutMetadata = async (
    key: CryptoKey,
    metadata: BreakoutMetadata,
    reportMeetError: ReportMeetError
): Promise<DecryptedBreakoutMetadata> => {
    const [rooms, announcement] = await Promise.all([
        decryptBreakoutRooms(key, metadata.rooms, reportMeetError),
        decryptAnnouncement(key, metadata.announcement, metadata.rooms, reportMeetError),
    ]);

    return { ...metadata, rooms, announcement };
};
