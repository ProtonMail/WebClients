import { render } from '@testing-library/react';

import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';

import ComposerAssistantUpsellModal from './ComposerAssistantUpsellModal';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: () => [undefined, true] }));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: () => [undefined, true] }));
vi.mock('@proton/account/member/hook', () => ({ useMember: () => [undefined, true] }));

describe('ComposerAssistantUpsellModal', () => {
    // The modal is mounted inside the composer's bottom bar, so anything rendered in place grows the bar.
    it('renders nothing in place while the plan data loads', () => {
        const { container } = render(<ComposerAssistantUpsellModal modalProps={{} as ModalStateProps} />);
        expect(container).toBeEmptyDOMElement();
    });
});
