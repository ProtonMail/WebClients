import { SessionSource } from '../../lib/authentication/SessionInterface';
import { persistSession } from '../../lib/authentication/persistedSessionHelper';
import { getPersistedSessionByLocalIDAndUID } from '../../lib/authentication/persistedSessionStorage';
import type { Api } from '../../lib/interfaces/Api';
import { buildUser } from '../../testing/buildUser';

const save = (UID: string, ephemeral?: boolean) =>
    persistSession({
        // Takes the client key
        api: vi.fn(async () => ({})) as unknown as Api,
        clearKeyPassword: 'password',
        keyPassword: 'key-password',
        User: buildUser(),
        UID,
        LocalID: 1,
        persistent: true,
        ephemeral,
        trusted: false,
        mode: 'standalone',
        source: SessionSource.Proton,
    });

describe('persistSession', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('keeps the ephemeral flag of the session it saves again, such as after a password change', async () => {
        await save('uid', true);

        const savedAgain = await save('uid');

        expect(savedAgain.persistedSession.ephemeral).toBe(true);
        expect(getPersistedSessionByLocalIDAndUID(1, 'uid')?.ephemeral).toBe(true);
    });

    it('does not pass the flag on to another session saved at the same local id', async () => {
        await save('uid', true);

        const other = await save('other-uid');

        expect(other.persistedSession.ephemeral).toBeUndefined();
        expect(getPersistedSessionByLocalIDAndUID(1, 'other-uid')?.ephemeral).toBeUndefined();
    });
});
