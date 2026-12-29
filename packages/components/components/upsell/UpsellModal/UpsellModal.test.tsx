import { render, screen } from '@testing-library/react';

import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { CYCLE } from '@proton/payments/core/constants';

import UpsellModal from './UpsellModal';
import useUpsellModalConfig from './hooks/useUpsellModalConfig';
import type { UpsellModalConfig } from './interface';

vi.mock('./hooks/useUpsellModalConfig');

const loadedConfig: UpsellModalConfig = {
    cycle: CYCLE.MONTHLY,
    footerText: 'Billed monthly',
    submitText: 'Get Lumo',
    planIDs: {},
    upgradePath: '',
};

const renderModal = ({
    config,
    hideUpgradeButton,
}: {
    config: UpsellModalConfig | null;
    hideUpgradeButton?: boolean;
}) => {
    vi.mocked(useUpsellModalConfig).mockReturnValue(config);
    render(
        <UpsellModal
            title="Craft better emails"
            illustration=""
            modalProps={{ open: true, onClose: vi.fn(), onExit: vi.fn(), key: '' } as ModalStateProps}
            hideUpgradeButton={hideUpgradeButton}
        />
    );
};

describe('UpsellModal', () => {
    it('renders the upgrade button and footer text by default', () => {
        renderModal({ config: loadedConfig });

        expect(screen.getByRole('button', { name: 'Get Lumo' })).toBeInTheDocument();
        expect(screen.getByText('Billed monthly')).toBeInTheDocument();
    });

    describe('with hideUpgradeButton', () => {
        it('renders no upgrade button and no footer text, but keeps the close button', () => {
            renderModal({ config: loadedConfig, hideUpgradeButton: true });

            expect(screen.queryByRole('button', { name: 'Get Lumo' })).not.toBeInTheDocument();
            expect(screen.queryByText('Billed monthly')).not.toBeInTheDocument();
            expect(screen.getByTestId('modal:close')).toBeInTheDocument();
        });

        it('renders no loader while the config loads', () => {
            renderModal({ config: null, hideUpgradeButton: true });

            expect(screen.queryByTestId('circle-loader')).not.toBeInTheDocument();
        });
    });
});
