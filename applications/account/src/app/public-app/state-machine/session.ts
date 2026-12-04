import type { ActiveSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { getSessionAccessTypeMask } from '@proton/shared/lib/authentication/sessionAccessType';

import type { OnLoginCallbackArguments } from '../authSession';

/**
 * The sessions the account switcher offers: not the ephemeral ones of sign-ins for another app, which the browser signs
 * out of after the handover. Resuming one after a reload reads the stored sessions on its own, without this list.
 */
export const getSwitcherSessions = (sessions: ActiveSession[] | undefined) =>
    sessions?.filter(({ persisted }) => !persisted.ephemeral);

export const addSession = (previousSessions: ActiveSession[] | undefined, session: OnLoginCallbackArguments) => {
    if (!previousSessions || session.data.persistedSession.ephemeral) {
        return previousSessions;
    }
    const sessionExists = previousSessions.some((previousSession) => {
        return previousSession.remote.LocalID === session.data.localID;
    });
    if (sessionExists) {
        return previousSessions;
    }
    const { localID, User, UID, persistedSession } = session.data;
    const activeSession: ActiveSession = {
        remote: {
            LocalID: localID,
            UID,
            DisplayName: User.DisplayName,
            Username: User.Name,
            UserID: User.ID,
            PrimaryEmail: User.Email,
            AccessType: getSessionAccessTypeMask(User),
        },
        persisted: persistedSession,
    };
    return [...previousSessions, activeSession];
};
