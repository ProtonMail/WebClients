import { MemoryRouter, Route, Routes } from 'react-router-dom-v5-compat';

import { render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import * as mod1 from '@proton/drive/sdk';

import useDriveNavigationModule from '../legacy/hooks/drive/useNavigate';
import { VolumeLinkContainer } from './VolumeLinkContainer';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDrive: vi.fn(),
    getDriveForPhotos: vi.fn(),
}));

vi.mock('@proton/drive/legacy/errorHandling', () => ({
    handleSdkError: vi.fn(),
}));

vi.mock('../legacy/hooks/drive/useNavigate', () => ({
    __esModule: true,
    default: vi.fn(),
}));

const mockRedirectOrAcceptInvitation = vi.fn();
vi.mock('./useRedirectOrAcceptInvitation', () => ({
    useRedirectOrAcceptInvitation: () => mockRedirectOrAcceptInvitation,
}));

const { getDrive, getDriveForPhotos } = vi.mocked(mod1) as unknown as Record<'getDrive' | 'getDriveForPhotos', Mock>;
const useDriveNavigation = vi.mocked(useDriveNavigationModule) as unknown as Mock;

const VOLUME_ID = 'volume-id';
const LINK_ID = 'link-id';

const navigateToSharedByMe = vi.fn();

const renderAt = (path: string) =>
    render(
        <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
                <Route path="/" element={<div>root</div>} />
                <Route path=":volumeId/:linkId/*" element={<VolumeLinkContainer />} />
            </Routes>
        </MemoryRouter>
    );

describe('VolumeLinkContainer', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // No sharing info: the external invitation conversion stops and falls back to Shared by me.
        getDrive.mockReturnValue({ getSharingInfo: vi.fn().mockResolvedValue(undefined) });
        getDriveForPhotos.mockReturnValue({
            getMyPhotosRootFolder: vi.fn().mockRejectedValue(new Error('not needed')),
        });
        useDriveNavigation.mockReturnValue({ navigateToSharedByMe });
    });

    it('goes to the root for a link without invitation', async () => {
        renderAt(`/${VOLUME_ID}/${LINK_ID}`);

        await screen.findByText('root');
        expect(mockRedirectOrAcceptInvitation).not.toHaveBeenCalled();
        expect(navigateToSharedByMe).not.toHaveBeenCalled();
    });

    it('hands an invitation link to the invitation flow and stays on the page', async () => {
        renderAt(`/${VOLUME_ID}/${LINK_ID}?invitation=invitation-id`);

        await waitFor(() =>
            expect(mockRedirectOrAcceptInvitation).toHaveBeenCalledWith(expect.any(AbortSignal), {
                invitationId: 'invitation-id',
                volumeId: VOLUME_ID,
                linkId: LINK_ID,
            })
        );
        expect(screen.queryByText('root')).not.toBeInTheDocument();
    });

    it('converts an external invitation link and stays on the page until it is done', async () => {
        renderAt(`/${VOLUME_ID}/${LINK_ID}?externalInvitationID=invitation-id`);

        await waitFor(() => expect(navigateToSharedByMe).toHaveBeenCalled());
        expect(screen.queryByText('root')).not.toBeInTheDocument();
        expect(mockRedirectOrAcceptInvitation).not.toHaveBeenCalled();
    });
});
