import { getInitialModelState } from '@proton/redux-utilities/initialModelState';
import {
    ForwardingState,
    ForwardingType,
    type OutgoingAddressForwarding,
} from '@proton/shared/lib/interfaces/AddressForwarding';

import { type OutgoingAddressForwardingState, selectActiveOutgoingE2EEForwardings } from './outgoing';

const buildForwarding = (
    overrides: Partial<OutgoingAddressForwarding> & Pick<OutgoingAddressForwarding, 'ID'>
): OutgoingAddressForwarding => ({
    CreateTime: 0,
    State: ForwardingState.Active,
    Type: ForwardingType.InternalEncrypted,
    Filter: null,
    ForwarderAddressID: 'address-1',
    ForwardeeEmail: 'forwardee@proton.me',
    ...overrides,
});

const buildState = (forwardings?: OutgoingAddressForwarding[]): OutgoingAddressForwardingState => ({
    outgoingAddressForwarding: getInitialModelState(forwardings),
});

describe('selectActiveOutgoingE2EEForwardings', () => {
    it('keeps end-to-end encrypted forwardings that are pending, active or paused', () => {
        const forwardings = [
            buildForwarding({ ID: 'pending', State: ForwardingState.Pending }),
            buildForwarding({ ID: 'active', State: ForwardingState.Active }),
            buildForwarding({ ID: 'paused', State: ForwardingState.Paused }),
        ];

        expect(selectActiveOutgoingE2EEForwardings(buildState(forwardings)).map(({ ID }) => ID)).toEqual([
            'pending',
            'active',
            'paused',
        ]);
    });

    it('leaves out outdated and rejected forwardings, which the forwardee has to confirm again anyway', () => {
        const forwardings = [
            buildForwarding({ ID: 'outdated', State: ForwardingState.Outdated }),
            buildForwarding({ ID: 'rejected', State: ForwardingState.Rejected }),
        ];

        expect(selectActiveOutgoingE2EEForwardings(buildState(forwardings))).toEqual([]);
    });

    it('leaves out forwardings that are not end-to-end encrypted', () => {
        const forwardings = [
            buildForwarding({ ID: 'internal', Type: ForwardingType.InternalUnencrypted }),
            buildForwarding({ ID: 'external', Type: ForwardingType.ExternalUnencrypted }),
        ];

        expect(selectActiveOutgoingE2EEForwardings(buildState(forwardings))).toEqual([]);
    });

    it('returns an empty list before the forwardings are loaded', () => {
        expect(selectActiveOutgoingE2EEForwardings(buildState())).toEqual([]);
    });
});
