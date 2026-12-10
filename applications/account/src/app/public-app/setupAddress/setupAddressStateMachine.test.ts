import { createActor, fromPromise, waitFor } from 'xstate';

import { APPS } from '@proton/shared/lib/constants';
import type { User } from '@proton/shared/lib/interfaces/User';
import { UserType } from '@proton/shared/lib/interfaces/User';

import type { AuthSession } from '../authSession';
import type { GenerateAddressSubmitPayload } from './GenerateAddressContent';
import type { AddressGeneration } from './addressGeneration';
import { selectSubmitting, setupAddressStateMachine } from './setupAddressStateMachine';

const getSession = (user: Partial<User>) =>
    ({ data: { User: { Type: UserType.PROTON, Keys: [], Flags: {}, ...user } } }) as unknown as AuthSession;

const generation = { availableDomains: ['proton.me'] } as AddressGeneration;
const payload = { username: 'user', domain: 'proton.me' } as GenerateAddressSubmitPayload;

const start = (
    session: AuthSession,
    actors: Partial<{
        loadGeneration: () => Promise<AddressGeneration>;
        createAddress: (input: { session: AuthSession; payload: GenerateAddressSubmitPayload }) => Promise<AuthSession>;
        complete: (session: AuthSession) => Promise<unknown>;
    }> = {}
) => {
    const onError = vi.fn();
    const never = () => new Promise<never>(() => {});
    const actor = createActor(
        setupAddressStateMachine.provide({
            actors: {
                loadGeneration: fromPromise(actors.loadGeneration ?? never),
                createAddress: fromPromise(({ input }) => (actors.createAddress ?? never)(input)),
                complete: fromPromise(({ input }) => (actors.complete ?? never)(input)),
            },
        }),
        { input: { session, app: APPS.PROTONMAIL } }
    );
    actor.on('error', ({ error }) => onError(error));
    actor.start();
    return { actor, onError };
};

describe('setupAddressStateMachine', () => {
    it('only tells an account whose organization creates its addresses to ask an administrator', () => {
        const loadGeneration = vi.fn(async () => generation);
        const { actor } = start(
            getSession({ Type: UserType.MANAGED, Flags: { 'no-proton-address': true } as User['Flags'] }),
            {
                loadGeneration,
            }
        );
        expect(actor.getSnapshot().value).toBe('requiresAdmin');
        expect(loadGeneration).not.toHaveBeenCalled();
    });

    it('shows why the form could not load', async () => {
        const error = new Error('Sign in again to create your address');
        const { actor, onError } = start(getSession({}), { loadGeneration: () => Promise.reject(error) });
        await waitFor(actor, (state) => state.matches('failed'));
        expect(actor.getSnapshot().context.errorMessage).toBe('Sign in again to create your address');
        expect(onError).toHaveBeenCalledWith(error);
    });

    it('creates the address, then signs in with the session that has it', async () => {
        const session = getSession({});
        const created = getSession({ Name: 'created' });
        const createAddress = vi.fn(async () => created);
        const complete = vi.fn(() => new Promise(() => {}));
        const { actor } = start(session, { loadGeneration: async () => generation, createAddress, complete });
        await waitFor(actor, (state) => state.matches('awaitingAddress'));
        expect(actor.getSnapshot().context.generation).toBe(generation);

        actor.send({ type: 'address.submitted', payload });
        expect(selectSubmitting(actor.getSnapshot())).toBe(true);
        await waitFor(actor, (state) => state.matches('signingIn'));
        expect(createAddress).toHaveBeenCalledWith(expect.objectContaining({ session, payload }));
        expect(complete).toHaveBeenCalledWith(created);
        // Until the page leaves
        expect(selectSubmitting(actor.getSnapshot())).toBe(true);
    });

    it('keeps the form after a failed creation', async () => {
        const error = new Error('Username already used');
        const { actor, onError } = start(getSession({}), {
            loadGeneration: async () => generation,
            createAddress: () => Promise.reject(error),
        });
        await waitFor(actor, (state) => state.matches('awaitingAddress'));
        actor.send({ type: 'address.submitted', payload });
        await waitFor(actor, (state) => !selectSubmitting(state));
        expect(actor.getSnapshot().value).toBe('awaitingAddress');
        expect(onError).toHaveBeenCalledWith(error);
    });

    it('only signs in again after a failed sign-in, as the address exists', async () => {
        const created = getSession({ Name: 'created' });
        const createAddress = vi.fn(async () => created);
        const error = new Error('Another sign in is in progress');
        const complete = vi
            .fn()
            .mockRejectedValueOnce(error)
            .mockReturnValue(new Promise(() => {}));
        const { actor, onError } = start(getSession({}), {
            loadGeneration: async () => generation,
            createAddress,
            complete,
        });
        await waitFor(actor, (state) => state.matches('awaitingAddress'));
        actor.send({ type: 'address.submitted', payload });
        await waitFor(actor, (state) => state.matches('created'));
        expect(onError).toHaveBeenCalledWith(error);

        actor.send({ type: 'address.submitted', payload });
        expect(actor.getSnapshot().value).toBe('signingIn');
        expect(createAddress).toHaveBeenCalledTimes(1);
        expect(complete).toHaveBeenNthCalledWith(2, created);
    });
});
