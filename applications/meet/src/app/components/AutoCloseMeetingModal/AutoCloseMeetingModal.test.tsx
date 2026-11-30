import { act, fireEvent, render, screen } from '@testing-library/react';

import { HOUR, MINUTE, SECOND } from '@proton/shared/lib/constants';
import { wait } from '@proton/shared/lib/helpers/promise';

import { announcementMessages } from '../MeetingAnnouncer/messages';
import { AutoCloseMeetingModal } from './AutoCloseMeetingModal';

const announce = vi.fn();

vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => announce }));

beforeAll(() => {
    const style = document.createElement('style');
    style.textContent = 'dialog { display: block; }';
    document.head.appendChild(style);
});

beforeEach(() => {
    vi.useFakeTimers();
    announce.mockClear();
});

afterEach(() => {
    vi.useRealTimers();
});

const advance = (milliseconds: number) => {
    act(() => {
        vi.advanceTimersByTime(milliseconds);
    });
};

const announcedMessages = () => announce.mock.calls.map(([message]) => message);

const queryModal = () => screen.queryByRole('dialog', { name: /Meeting will end in/ });

const renderModal = (participantCount: number) => {
    const onLeave = vi.fn(() => wait(SECOND));
    const { rerender } = render(<AutoCloseMeetingModal participantCount={participantCount} onLeave={onLeave} />);
    const setParticipantCount = (count: number) =>
        rerender(<AutoCloseMeetingModal participantCount={count} onLeave={onLeave} />);
    return { onLeave, setParticipantCount };
};

const clickIfOffered = (name: string) => {
    const button = screen.queryByRole('button', { name });
    if (button) {
        fireEvent.click(button);
    }
};

const fireAutoCloseEvent = {
    'deadline tick': () => advance(2 * MINUTE),
    'Leave click': () => clickIfOffered('Leave meeting'),
    'Stay click': () => clickIfOffered('Stay in the meeting'),
    visibilitychange: () =>
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        }),
};
type AutoCloseEvent = keyof typeof fireAutoCloseEvent;

describe('AutoCloseMeetingModal', () => {
    it('shows the modal after 30 minutes alone and not before', () => {
        renderModal(1);

        advance(30 * MINUTE - SECOND);
        expect(queryModal()).not.toBeInTheDocument();

        advance(SECOND);
        expect(queryModal()).toBeInTheDocument();
    });

    it('leaves once, 2 minutes after the modal appeared', () => {
        const { onLeave } = renderModal(1);

        advance(30 * MINUTE);
        expect(queryModal()).toBeInTheDocument();

        advance(2 * MINUTE - SECOND);
        expect(onLeave).not.toHaveBeenCalled();

        advance(SECOND);
        expect(onLeave).toHaveBeenCalledTimes(1);

        advance(10 * SECOND);
        expect(onLeave).toHaveBeenCalledTimes(1);
    });

    it('shows the modal with the full 2 minutes after waking from a 3-hour sleep', () => {
        const { onLeave } = renderModal(1);

        vi.setSystemTime(Date.now() + 3 * HOUR);
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        });

        expect(queryModal()).toHaveTextContent('2:00');
        expect(onLeave).not.toHaveBeenCalled();

        advance(2 * MINUTE - SECOND);
        expect(onLeave).not.toHaveBeenCalled();

        advance(SECOND);
        expect(onLeave).toHaveBeenCalledTimes(1);
    });

    it('waits 30 more minutes after the user chooses to stay', () => {
        const { onLeave } = renderModal(1);

        advance(30 * MINUTE);
        fireEvent.click(screen.getByRole('button', { name: 'Stay in the meeting' }));
        expect(queryModal()).not.toBeInTheDocument();

        advance(30 * MINUTE - SECOND);
        expect(queryModal()).not.toBeInTheDocument();
        expect(onLeave).not.toHaveBeenCalled();

        advance(SECOND);
        expect(queryModal()).toBeInTheDocument();
    });

    it('keeps counting when the participant list empties and refills during a rejoin', () => {
        const { setParticipantCount } = renderModal(1);

        advance(20 * MINUTE);
        setParticipantCount(0);
        setParticipantCount(1);

        advance(10 * MINUTE);
        expect(queryModal()).toBeInTheDocument();
    });

    it('starts over when another participant joins', () => {
        const { onLeave, setParticipantCount } = renderModal(1);

        advance(30 * MINUTE);
        expect(queryModal()).toBeInTheDocument();

        setParticipantCount(2);
        expect(queryModal()).not.toBeInTheDocument();

        advance(10 * MINUTE);
        expect(onLeave).not.toHaveBeenCalled();

        setParticipantCount(1);
        advance(30 * MINUTE - SECOND);
        expect(queryModal()).not.toBeInTheDocument();

        advance(SECOND);
        expect(queryModal()).toBeInTheDocument();
    });

    it.each<{ event: AutoCloseEvent; leaveCalls: number; isModalShown: boolean }>([
        { event: 'deadline tick', leaveCalls: 1, isModalShown: false },
        { event: 'Leave click', leaveCalls: 1, isModalShown: false },
        { event: 'Stay click', leaveCalls: 0, isModalShown: false },
        { event: 'visibilitychange', leaveCalls: 0, isModalShown: true },
    ])(
        'with the modal shown, $event calls onLeave $leaveCalls times and leaves the modal shown: $isModalShown',
        ({ event, leaveCalls, isModalShown }) => {
            const { onLeave } = renderModal(1);
            advance(30 * MINUTE);

            fireAutoCloseEvent[event]();

            expect(onLeave).toHaveBeenCalledTimes(leaveCalls);
            expect(queryModal() !== null).toBe(isModalShown);
        }
    );

    describe.each<AutoCloseEvent>(['deadline tick', 'Leave click'])('while leaving after a %s', (startLeaving) => {
        it.each(Object.entries(fireAutoCloseEvent))('%s neither calls onLeave again nor shows the modal', (_, fire) => {
            const { onLeave } = renderModal(1);
            advance(30 * MINUTE);
            fireAutoCloseEvent[startLeaving]();

            fire();

            expect(onLeave).toHaveBeenCalledTimes(1);
            expect(queryModal()).not.toBeInTheDocument();
        });
    });

    it('announces 2:00 as the modal appears', () => {
        renderModal(1);

        advance(30 * MINUTE - SECOND);
        expect(announce).not.toHaveBeenCalled();

        advance(SECOND);
        expect(announcedMessages()).toEqual([announcementMessages.autoCloseDisplayed()]);
    });

    it.each([
        { secondsLeft: 60, message: announcementMessages.autoCloseIn1Minute },
        { secondsLeft: 30, message: announcementMessages.autoCloseIn30Seconds },
        { secondsLeft: 15, message: announcementMessages.autoCloseIn15Seconds },
    ])('announces $secondsLeft seconds left once, at that second', ({ secondsLeft, message }) => {
        renderModal(1);
        advance(30 * MINUTE);

        advance((120 - secondsLeft - 1) * SECOND);
        expect(announcedMessages()).not.toContain(message());

        advance(SECOND);
        expect(announcedMessages().filter((announced) => announced === message())).toHaveLength(1);

        advance((secondsLeft - 1) * SECOND);
        expect(announcedMessages().filter((announced) => announced === message())).toHaveLength(1);
    });

    it('announces a new countdown from 2:00 after another participant joins and leaves', () => {
        const { setParticipantCount } = renderModal(1);
        advance(30 * MINUTE + MINUTE + SECOND);
        setParticipantCount(2);
        setParticipantCount(1);
        announce.mockClear();

        advance(30 * MINUTE);
        expect(announcedMessages()).toEqual([announcementMessages.autoCloseDisplayed()]);

        advance(MINUTE);
        expect(announcedMessages()).toEqual([
            announcementMessages.autoCloseDisplayed(),
            announcementMessages.autoCloseIn1Minute(),
        ]);
    });

    it('announces only once the dialog is in the document', () => {
        const modalShownOnAnnounce: boolean[] = [];
        announce.mockImplementation(() => modalShownOnAnnounce.push(queryModal() !== null));
        renderModal(1);

        advance(32 * MINUTE);

        expect(modalShownOnAnnounce).toEqual([true, true, true, true]);
    });

    it('announces a new countdown from 2:00 after the user chooses to stay', () => {
        renderModal(1);
        advance(30 * MINUTE + MINUTE + SECOND);
        fireEvent.click(screen.getByRole('button', { name: 'Stay in the meeting' }));
        announce.mockClear();

        advance(30 * MINUTE);
        expect(announcedMessages()).toEqual([announcementMessages.autoCloseDisplayed()]);

        advance(MINUTE);
        expect(announcedMessages()).toEqual([
            announcementMessages.autoCloseDisplayed(),
            announcementMessages.autoCloseIn1Minute(),
        ]);
    });

    it('stops announcing once the user clicks Leave meeting', () => {
        renderModal(1);
        advance(30 * MINUTE);
        fireEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));
        announce.mockClear();

        advance(2 * MINUTE);
        expect(announce).not.toHaveBeenCalled();
    });
});
