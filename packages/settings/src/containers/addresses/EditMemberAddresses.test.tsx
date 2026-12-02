import { fireEvent, render, screen } from '@testing-library/react';
import type { MockedFunction } from 'vitest';

import { useMemberAddressRules, useMembers } from '@proton/account/members/hooks';
import { useMemberAddresses } from '@proton/account/members/useMemberAddresses';
import { useUser } from '@proton/account/user/hooks';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { EnhancedMember, PartialMemberAddress } from '@proton/shared/lib/interfaces/Member';

import EditMemberAddresses from './EditMemberAddresses';

vi.mock('@proton/account/members/hooks');
const mockedUseMembers = useMembers as MockedFunction<typeof useMembers>;
const mockedUseMemberAddressRules = useMemberAddressRules as MockedFunction<any>;

vi.mock('@proton/account/members/useMemberAddresses');
const mockedUseMemberAddresses = useMemberAddresses as MockedFunction<typeof useMemberAddresses>;

vi.mock('@proton/account/user/hooks');
const mockedUseUser = useUser as MockedFunction<typeof useUser>;

vi.mock('./AddAddressButton', () => ({ default: () => null }));
vi.mock('./AddressesTable', () => ({
    default: ({ addresses, loading }: { addresses?: Address[]; loading: boolean }) => (
        <div data-testid="table">{loading ? 'loading' : addresses?.map(({ Email }) => Email).join(',')}</div>
    ),
}));

describe('EditMemberAddresses', () => {
    const retry = vi.fn();

    const setup = (member: Partial<EnhancedMember>, addresses?: (Address | PartialMemberAddress)[]) => {
        mockedUseUser.mockReturnValue([{ isSelf: true }] as any);
        mockedUseMemberAddressRules.mockReturnValue([{ showAddAddress: false }, false]);
        mockedUseMembers.mockReturnValue([[{ ID: 'm', ...member }], false] as any);
        mockedUseMemberAddresses.mockReturnValue({ value: { m: addresses }, retry });
        render(<EditMemberAddresses memberID="m" />);
    };

    it('waits for the full addresses before rendering them', () => {
        setup({ addressState: 'partial' }, [{ ID: '1', Email: 'a@foo.bar' } as PartialMemberAddress]);
        expect(screen.getByTestId('table').textContent).toBe('loading');
    });

    it('renders the full addresses', () => {
        setup({ addressState: 'full' }, [{ ID: '1', Email: 'a@foo.bar', Keys: [] } as unknown as Address]);
        expect(screen.getByTestId('table').textContent).toBe('a@foo.bar');
    });

    it('retries a failed load', () => {
        setup({ addressState: 'rejected' });
        fireEvent.click(screen.getByText('Retry'));
        expect(retry).toHaveBeenCalledWith([expect.objectContaining({ ID: 'm' })]);
    });
});
