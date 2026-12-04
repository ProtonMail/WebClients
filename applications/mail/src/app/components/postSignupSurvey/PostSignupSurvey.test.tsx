import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useApi } from '@proton/app-context/useApi';
import { useVariant } from '@proton/unleash/useVariant';

import { PostSignupSurvey } from './PostSignupSurvey';

vi.mock('@proton/app-context/useApi');
vi.mock('@proton/unleash/useVariant');

const mockApi = vi.fn();
const onClose = vi.fn();

const renderSurvey = () => render(<PostSignupSurvey onClose={onClose} />);

const start = () => fireEvent.click(screen.getByText("Let's go"));
const next = () => fireEvent.click(screen.getByText('Next'));

describe('PostSignupSurvey', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.mockResolvedValue({});
        vi.mocked(useApi).mockReturnValue(mockApi as any);
        vi.mocked(useVariant).mockReturnValue({ name: 'Treatment1' } as any);
    });

    it('starts with a teaser that announces the number of questions', () => {
        renderSurvey();

        expect(screen.getByText(/4 quick questions/)).toBeInTheDocument();
        expect(screen.queryByText('How did you hear about Proton?')).not.toBeInTheDocument();
    });

    it('dismisses from the teaser and closes once', () => {
        renderSurvey();
        fireEvent.click(screen.getByText('Not now'));
        fireEvent.click(document.body);

        expect(mockApi).toHaveBeenCalledTimes(1);
        expect(mockApi).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'mail/v4/onboarding-survey/dismiss',
            })
        );
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('dismisses when the user clicks outside of the survey', () => {
        renderSurvey();
        start();
        fireEvent.click(document.body);

        expect(mockApi).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'mail/v4/onboarding-survey/dismiss',
            })
        );
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('closes even when the dismiss request fails', async () => {
        mockApi.mockRejectedValue(new Error('offline'));
        renderSurvey();
        fireEvent.click(screen.getByText('Not now'));

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    });

    it('only goes to the next question once the current one is answered', () => {
        renderSurvey();
        start();

        expect(screen.getByText('Question 1 of 4')).toBeInTheDocument();
        expect(screen.getByText('Next')).toBeDisabled();

        fireEvent.click(screen.getByLabelText('AI tools'));
        next();

        expect(screen.getByText('Question 2 of 4')).toBeInTheDocument();
        expect(screen.getByText('How do you plan to use Proton Mail?')).toBeInTheDocument();
    });

    it('submits the answers of the four questions', async () => {
        renderSurvey();
        start();

        fireEvent.click(screen.getByLabelText('Others (tell us)'));
        fireEvent.change(screen.getByPlaceholderText('Tell us in a few words'), { target: { value: ' a podcast ' } });
        next();

        fireEvent.click(screen.getByLabelText(/Make Proton my main email/));
        next();

        fireEvent.click(screen.getByLabelText('I want an inbox without ads or spam'));
        fireEvent.click(screen.getByLabelText('I need a new email address'));
        next();

        fireEvent.click(screen.getByLabelText('Gmail'));
        fireEvent.click(screen.getByLabelText('Yahoo'));
        fireEvent.click(screen.getByLabelText(/None, this is my first email/));
        fireEvent.click(screen.getByText('Done'));

        await waitFor(() => expect(mockApi).toHaveBeenCalledTimes(1));
        expect(mockApi.mock.calls[0][0].url).toBe('mail/v4/onboarding-survey/submit');
        expect(mockApi.mock.calls[0][0].data).toEqual({
            Variant: 'T1',
            HeardFrom: 'other',
            HeardFromDetail: 'a podcast',
            PlannedUse: 'main_email',
            JoinReasons: ['no_ads_or_spam', 'new_address'],
            PreviousProviders: ['none'],
        });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('lets the user choose up to three reasons to join', () => {
        renderSurvey();
        start();
        fireEvent.click(screen.getByLabelText('AI tools'));
        next();
        fireEvent.click(screen.getByLabelText(/Make Proton my main email/));
        next();

        fireEvent.click(screen.getByLabelText("I don't want to use Big Tech anymore"));
        fireEvent.click(screen.getByLabelText('I want my emails private and secure'));
        fireEvent.click(screen.getByLabelText('I want an inbox without ads or spam'));

        expect(screen.getByLabelText('I need a new email address')).toBeDisabled();
    });
});
