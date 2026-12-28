import { fireEvent, render, screen } from '@testing-library/react';

import { CHECKLIST_DISPLAY_TYPE } from '@proton/shared/lib/interfaces/Checklist';

import OnboardingChecklistModalsProvider, {
    useOnboardingChecklistModalsContext,
} from './OnboardingChecklistModalsProvider';

const { changeChecklistDisplay } = vi.hoisted(() => {
    return { changeChecklistDisplay: vi.fn() };
});

vi.mock('../../../containers/onboardingChecklist/provider/GetStartedChecklistProvider', () => {
    return {
        useGetStartedChecklist: () => {
            return { isUserPaid: true, changeChecklistDisplay };
        },
    };
});

const OpenStorageRewardButton = () => {
    const { displayModal } = useOnboardingChecklistModalsContext();

    return (
        <button
            type="button"
            onClick={() => {
                displayModal('storageReward', true);
            }}
        >
            Open completion modal
        </button>
    );
};

beforeEach(() => {
    changeChecklistDisplay.mockClear();
    render(
        <OnboardingChecklistModalsProvider>
            <OpenStorageRewardButton />
        </OnboardingChecklistModalsProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open completion modal' }));
});

it.each(['Got it', 'Escape'])('hides the checklist after the modal finishes closing via %s', (action) => {
    const gotIt = screen.getByRole('button', { name: 'Got it' });
    if (action === 'Escape') {
        fireEvent.keyDown(gotIt, { key: 'Escape' });
    } else {
        fireEvent.click(gotIt);
    }

    expect(gotIt).toBeInTheDocument();
    expect(changeChecklistDisplay).not.toHaveBeenCalled();

    fireEvent.animationEnd(gotIt, { animationName: 'anime-modal-two-out' });

    expect(gotIt).not.toBeInTheDocument();
    expect(changeChecklistDisplay).toHaveBeenCalledExactlyOnceWith(CHECKLIST_DISPLAY_TYPE.HIDDEN);
});
