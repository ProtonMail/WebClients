/**
 * The session limit a fork reached: the user signs out of the other devices, then signs in again with the same session.
 * They're separate steps, so the user sees the other devices signed out first. A sign-in that reaches the limit again
 * asks again. A failure keeps the user on the step, with its error. `createSessionLimitActors` provides the actors.
 */
import { type SnapshotFrom, assertEvent, assign, setup } from 'xstate';

import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';

import type { OnLoginCallbackResult } from '../authSession';
import { unprovidedActors } from '../sign-in/state-machine/machineHelpers';
import type { SessionLimitActors } from './sessionLimitActors';

export type SessionLimitEvent = { type: 'signOut.requested'; token: string } | { type: 'retry.requested' };

enum SessionLimitStateMachineTags {
    /** A request runs; the step's button shows its loading state. */
    submitting = 'submitting',
}

export const sessionLimitStateMachine = setup({
    types: {
        context: {} as { error: string | undefined },
        events: {} as SessionLimitEvent,
        tags: {} as `${SessionLimitStateMachineTags}`,
    },
    actors: unprovidedActors<SessionLimitActors>({ signOutOthers: true, retry: true }),
    actions: {
        assignError: assign((_, { error }: { error: unknown }) => ({ error: getNonEmptyErrorMessage(error) })),
        clearError: assign({ error: undefined }),
    },
    guards: {
        /** The sign-in shows another page, such as the session limit again. */
        showsAnotherPage: (_, { result }: { result: OnLoginCallbackResult }) => result.state === 'input',
    },
}).createMachine({
    id: 'sessionLimit',
    initial: 'limitReached',
    context: { error: undefined },
    states: {
        limitReached: {
            initial: 'idle',
            states: {
                idle: { on: { 'signOut.requested': 'signingOut' } },
                signingOut: {
                    tags: [SessionLimitStateMachineTags.submitting],
                    entry: 'clearError',
                    invoke: {
                        src: 'signOutOthers',
                        input: ({ event }) => {
                            assertEvent(event, 'signOut.requested');
                            return event.token;
                        },
                        onDone: '#sessionLimit.signedOut',
                        onError: {
                            target: 'idle',
                            actions: { type: 'assignError', params: ({ event }) => ({ error: event.error }) },
                        },
                    },
                },
            },
        },
        signedOut: {
            initial: 'idle',
            states: {
                idle: { on: { 'retry.requested': 'retrying' } },
                retrying: {
                    tags: [SessionLimitStateMachineTags.submitting],
                    entry: 'clearError',
                    invoke: {
                        src: 'retry',
                        // Signed in: the page leaves, still loading, or the sign-in shows another page
                        onDone: {
                            guard: { type: 'showsAnotherPage', params: ({ event }) => ({ result: event.output }) },
                            target: '#sessionLimit.limitReached',
                        },
                        onError: {
                            target: 'idle',
                            actions: { type: 'assignError', params: ({ event }) => ({ error: event.error }) },
                        },
                    },
                },
            },
        },
    },
});

type SessionLimitSnapshot = SnapshotFrom<typeof sessionLimitStateMachine>;

/** A request runs; the step's button shows its loading state. */
export const selectSubmitting = (snapshot: SessionLimitSnapshot) =>
    snapshot.hasTag(SessionLimitStateMachineTags.submitting);
