import React from 'react';

import { screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/testing/renderWithProviders';

import { RemoveDeviceModalView, type RemoveDeviceModalViewProps } from './RemoveDeviceModalView';

const baseProps = {
    model: { name: '' },
    setModel: vi.fn(),
    submitting: false,
    handleSubmit: vi.fn(),
    deviceNameValidation: '',
    deviceName: 'My device',
    onClose: vi.fn(),
    open: true,
    onExit: vi.fn(),
} as RemoveDeviceModalViewProps;

// The buttons are inside a dialog which is marked aria-hidden when "behind backdrop".
const getRemoveButton = () => screen.getByRole('button', { name: 'Remove device', hidden: true });

describe('RemoveDeviceModalView', () => {
    afterEach(() => vi.clearAllMocks());

    it('disables removal while no device name is known', () => {
        renderWithProviders(<RemoveDeviceModalView {...baseProps} deviceName="" />);

        expect(getRemoveButton()).toBeDisabled();
    });

    it('enables removal once the device name is known', () => {
        renderWithProviders(<RemoveDeviceModalView {...baseProps} />);

        expect(getRemoveButton()).toBeEnabled();
    });
});
