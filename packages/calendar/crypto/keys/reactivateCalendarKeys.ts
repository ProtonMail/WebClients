import { CryptoProxy } from '@protontech/crypto';

import {
    getAllCalendarKeys,
    getPassphrases,
    queryMembers,
    reactivateCalendarKey,
} from '@proton/shared/lib/api/calendars';
import { decryptPassphrase } from '@proton/shared/lib/calendar/crypto/keys/calendarKeys';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Calendar } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { CalendarKey, ReenableKeyResponse } from '@proton/shared/lib/interfaces/calendar/CalendarKey';
import type { CalendarMember } from '@proton/shared/lib/interfaces/calendar/CalendarMember';
import type { Passphrase } from '@proton/shared/lib/interfaces/calendar/Passphrase';
import type { GetAddressKeys } from '@proton/shared/lib/interfaces/hooks/GetAddressKeys';
import { splitKeys } from '@proton/shared/lib/keys/keys';

import { getMemberAddressWithAdminPermissions } from '../../getMemberWithAdmin';

interface ReactivateCalendarsKeysArgumentsShared {
    api: Api;
    getAddressKeys: GetAddressKeys;
    addresses: Address[];
}

interface ReactivateCalendarsKeysArguments extends ReactivateCalendarsKeysArgumentsShared {
    calendars: Calendar[];
}

interface ReactivateCalendarKeysArguments extends ReactivateCalendarsKeysArgumentsShared {
    ID: string;
}

const reactivateCalendarKeys = async ({
    api,
    ID: CalendarID,
    getAddressKeys,
    addresses,
}: ReactivateCalendarKeysArguments) => {
    const [{ Keys = [] }, { Passphrases = [] }, { Members = [] }] = await Promise.all([
        api<{ Keys: CalendarKey[] }>(getAllCalendarKeys(CalendarID)),
        api<{ Passphrases: Passphrase[] }>(getPassphrases(CalendarID)),
        api<{ Members: CalendarMember[] }>(queryMembers(CalendarID)),
    ]);

    const { Member: selfMember, Address: selfAddress } = getMemberAddressWithAdminPermissions(Members, addresses);
    const addressKeys = await getAddressKeys(selfAddress.ID);
    const { privateKeys, publicKeys } = splitKeys(addressKeys);

    const decryptedPrimaryPassphrase = await (() => {
        const targetPassphrase = Passphrases.find(({ Flags }) => Flags === 1);
        if (!targetPassphrase) {
            throw new Error('Passphrase not found');
        }
        const { MemberPassphrases = [] } = targetPassphrase;
        const memberPassphrase = MemberPassphrases.find(({ MemberID }) => MemberID === selfMember.ID);
        if (!memberPassphrase) {
            throw new Error('Member passphrase not found');
        }
        const { Passphrase, Signature } = memberPassphrase;
        return decryptPassphrase({
            armoredPassphrase: Passphrase,
            armoredSignature: Signature,
            privateKeys,
            publicKeys,
        });
    })();

    return Promise.all(
        Keys.filter(({ Flags }) => Flags === 0).map(async ({ PassphraseID, PrivateKey, ID: KeyID }) => {
            try {
                const targetPassphrase = Passphrases.find(
                    ({ ID: otherPassphraseID }) => otherPassphraseID === PassphraseID
                );
                if (!targetPassphrase) {
                    throw new Error('Passphrase not found');
                }
                const { MemberPassphrases = [] } = targetPassphrase;
                const memberPassphrase = MemberPassphrases.find(({ MemberID }) => MemberID === selfMember.ID);
                if (!memberPassphrase) {
                    throw new Error('Member passphrase not found');
                }
                const { Passphrase, Signature } = memberPassphrase;
                const decryptedPassphrase = await decryptPassphrase({
                    armoredPassphrase: Passphrase,
                    armoredSignature: Signature,
                    privateKeys,
                    publicKeys,
                });
                const privateKey = await CryptoProxy.importPrivateKey({
                    armoredKey: PrivateKey,
                    passphrase: decryptedPassphrase,
                });
                const armoredEncryptedKey = await CryptoProxy.exportPrivateKey({
                    privateKey: privateKey,
                    passphrase: decryptedPrimaryPassphrase,
                });
                return await api<ReenableKeyResponse>(
                    reactivateCalendarKey(CalendarID, KeyID, { PrivateKey: armoredEncryptedKey })
                );
            } catch (e: any) {
                // eslint-disable-next-line no-console
                console.error(e);
            }
        })
    );
};

export const reactivateCalendarsKeys = async ({
    api,
    calendars,
    getAddressKeys,
    addresses,
}: ReactivateCalendarsKeysArguments) => {
    return Promise.all(
        calendars.map(async (calendar) => {
            return reactivateCalendarKeys({
                api,
                ID: calendar.ID,
                getAddressKeys,
                addresses,
            });
        })
    );
};
