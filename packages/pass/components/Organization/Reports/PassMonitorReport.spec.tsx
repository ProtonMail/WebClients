import { fireEvent, screen, waitFor } from '@testing-library/react';

import downloadFile from '@proton/shared/lib/helpers/downloadFile';
import type { FeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import { usePassBridge } from '../../../lib/bridge/PassBridgeProvider';
import type { PassBridge } from '../../../lib/bridge/types';
import type { MemberMonitorReport } from '../../../types/api/pass';
import { render } from '../../../utils/tests/render';
import { PassMonitorReport } from './PassMonitorReport';
import { usePassReports } from './usePassReports';

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }));
vi.mock('@proton/shared/lib/helpers/downloadFile', () => ({ default: vi.fn() }));
vi.mock('../../../lib/bridge/PassBridgeProvider', () => ({ usePassBridge: vi.fn() }));

const memberReport = {
    PrimaryEmail: 'admin@example.com',
    AddressBreachCount: { TotalBreachCount: 1 },
    CustomEmailBreachCount: { TotalBreachCount: 0 },
    ItemsReport: {},
    MonitorReport: {
        ReusedPasswords: 4,
        Inactive2FA: 2,
        WeakPasswords: 7,
        CompromisedPasswords: 3,
        ExcludedItems: 5,
        ReportTime: null,
    },
} as unknown as MemberMonitorReport;

const enableFlags = (...enabledFlags: FeatureFlag[]) =>
    vi.mocked(useFlag).mockImplementation((flag) => enabledFlags.includes(flag));

const MonitorReportPage = () => <PassMonitorReport state={usePassReports(false)} upgradeRequired={false} />;

const openMonitorReport = async () => {
    vi.mocked(usePassBridge).mockReturnValue({
        organization: {
            reports: { get: vi.fn().mockResolvedValue({ MemberReports: [memberReport], TotalMemberCount: 1 }) },
        },
    } as unknown as PassBridge);

    render(<MonitorReportPage />);
    await screen.findByText('admin@example.com');
};

const exportCsv = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Export as CSV' }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalled());
    const [blob] = vi.mocked(downloadFile).mock.calls[0];
    return (blob as Blob).text();
};

/** Each cell renders its column label before the value, for the responsive card layout */
const cellTexts = () => screen.getAllByRole('cell').map((cell) => cell.textContent);

describe('PassMonitorReport', () => {
    beforeEach(() => vi.mocked(downloadFile).mockClear());

    test('hides the compromised passwords column when the flag is off', async () => {
        enableFlags();
        await openMonitorReport();

        expect(screen.queryByRole('columnheader', { name: 'Compromised passwords' })).not.toBeInTheDocument();
        expect(cellTexts()).toEqual([
            'Useradmin@example.com',
            'Reused passwords4',
            'Inactive 2FA2',
            'Weak passwords7',
            'Excluded items5',
            'Email breaches1',
            'Last updated',
        ]);
        expect(await exportCsv()).toBe(
            'User,Reused passwords,Inactive 2FA,Weak passwords,Excluded items,Email breaches,Last updated\n' +
                '"admin@example.com","4","2","7","5","1",""\n'
        );
    });

    test('shows the compromised passwords after the weak passwords when the flag is on', async () => {
        enableFlags('PassCompromisedPasswordsReport');
        await openMonitorReport();

        expect(screen.getByRole('columnheader', { name: 'Compromised passwords' })).toBeInTheDocument();
        expect(cellTexts()).toEqual([
            'Useradmin@example.com',
            'Reused passwords4',
            'Inactive 2FA2',
            'Weak passwords7',
            'Compromised passwords3',
            'Excluded items5',
            'Email breaches1',
            'Last updated',
        ]);
        expect(await exportCsv()).toBe(
            'User,Reused passwords,Inactive 2FA,Weak passwords,Compromised passwords,Excluded items,Email breaches,Last updated\n' +
                '"admin@example.com","4","2","7","3","5","1",""\n'
        );
    });
});
