/**
 * The Proton address the sign-in's app needs: loads what the form offers, creates the address the user picks, and hands
 * the session with it back to the sign-in, which goes on. A failure keeps the user on the form, with its error in a
 * notification. `createSetupAddressActors` provides the actors.
 */
import { type SnapshotFrom, assertEvent, assign, emit, setup } from 'xstate';

import { getRequiresProtonAddressFromAdmin } from '@proton/account/addresses/setupAddress';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';

import type { AuthSession } from '../authSession';
import { reportActorError, unprovidedActors } from '../sign-in/state-machine/machineHelpers';
import type { GenerateAddressSubmitPayload } from './GenerateAddressContent';
import type { AddressGeneration } from './addressGeneration';
import type { SetupAddressActors } from './setupAddressActors';

export interface SetupAddressInput {
    session: AuthSession;
    app: APP_NAMES;
}

export type SetupAddressEvent = { type: 'address.submitted'; payload: GenerateAddressSubmitPayload };

export type SetupAddressEmitted = { type: 'error'; error: unknown };

interface SetupAddressContext extends SetupAddressInput {
    /** What the form offers, once loaded. */
    generation: AddressGeneration | undefined;
    /** Why the form couldn't load. */
    errorMessage: string | undefined;
}

enum SetupAddressStateMachineTags {
    /** A request runs; the form shows its loading state. */
    submitting = 'submitting',
}

export const setupAddressStateMachine = setup({
    types: {
        context: {} as SetupAddressContext,
        events: {} as SetupAddressEvent,
        emitted: {} as SetupAddressEmitted,
        input: {} as SetupAddressInput,
        tags: {} as `${SetupAddressStateMachineTags}`,
    },
    actors: unprovidedActors<SetupAddressActors>({ loadGeneration: true, createAddress: true, complete: true }),
    actions: {
        /** Hands the error to the page to show. */
        reportError: emit((_, { error }: { error: unknown }) => ({ type: 'error' as const, error })),
        assignGeneration: assign((_, { generation }: { generation: AddressGeneration }) => ({ generation })),
        assignErrorMessage: assign((_, { error }: { error: unknown }) => ({
            errorMessage: getNonEmptyErrorMessage(error),
        })),
        assignSession: assign((_, { session }: { session: AuthSession }) => ({ session })),
    },
    guards: {
        requiresAdmin: ({ context }) => getRequiresProtonAddressFromAdmin(context.app, context.session.data.User),
    },
}).createMachine({
    id: 'setupAddress',
    initial: 'starting',
    context: ({ input }) => ({ ...input, generation: undefined, errorMessage: undefined }),
    states: {
        starting: {
            always: [{ guard: 'requiresAdmin', target: 'requiresAdmin' }, { target: 'loading' }],
        },
        /** Only an administrator of the organization can create it. */
        requiresAdmin: {},
        loading: {
            invoke: {
                src: 'loadGeneration',
                input: ({ context }) => context.session,
                onDone: {
                    target: 'awaitingAddress',
                    actions: { type: 'assignGeneration', params: ({ event }) => ({ generation: event.output }) },
                },
                onError: {
                    target: 'failed',
                    actions: [
                        reportActorError,
                        { type: 'assignErrorMessage', params: ({ event }) => ({ error: event.error }) },
                    ],
                },
            },
        },
        failed: {},
        awaitingAddress: {
            on: { 'address.submitted': 'creating' },
        },
        creating: {
            tags: [SetupAddressStateMachineTags.submitting],
            invoke: {
                src: 'createAddress',
                input: ({ context, event }) => {
                    assertEvent(event, 'address.submitted');
                    return { session: context.session, app: context.app, payload: event.payload };
                },
                onDone: {
                    target: 'signingIn',
                    actions: { type: 'assignSession', params: ({ event }) => ({ session: event.output }) },
                },
                onError: { target: 'awaitingAddress', actions: reportActorError },
            },
        },
        signingIn: {
            tags: [SetupAddressStateMachineTags.submitting],
            invoke: {
                src: 'complete',
                input: ({ context }) => context.session,
                // Signed in: the page leaves, or the sign-in shows its next step
                onError: { target: 'created', actions: reportActorError },
            },
        },
        /** The address exists, so submitting the form again only signs in again. */
        created: {
            on: { 'address.submitted': 'signingIn' },
        },
    },
});

type SetupAddressSnapshot = SnapshotFrom<typeof setupAddressStateMachine>;

/** A request runs; the form shows its loading state. */
export const selectSubmitting = (snapshot: SetupAddressSnapshot) =>
    snapshot.hasTag(SetupAddressStateMachineTags.submitting);
