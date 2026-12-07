import { act, renderHook } from '@testing-library/react';

import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import useSpotlightShow from '@proton/components/components/spotlight/useSpotlightShow';
import useSpotlightOnFeature from '@proton/components/hooks/useSpotlightOnFeature';
import { FeatureCode } from '@proton/features/interface';
import { SECOND } from '@proton/shared/lib/constants';

import { useSaveToDriveSpotlight } from './useSaveToDriveSpotlight';

vi.mock('@proton/account/welcomeFlags', () => ({ useWelcomeFlags: vi.fn() }));
vi.mock('@proton/components/hooks/useSpotlightOnFeature', () => ({ __esModule: true, default: vi.fn() }));
vi.mock('@proton/components/components/spotlight/useSpotlightShow', () => ({
    __esModule: true,
    default: vi.fn(),
}));

interface Props {
    isInView: boolean;
    isBodyReady: boolean;
    isDismissed: boolean;
}

const ready: Props = { isInView: true, isBodyReady: true, isDismissed: false };

const getInitialShow = () => {
    return vi.mocked(useSpotlightOnFeature).mock.lastCall?.[1];
};

const setup = (props: Props) => {
    return renderHook((hookProps: Props) => useSaveToDriveSpotlight(hookProps), { initialProps: props });
};

describe('useSaveToDriveSpotlight', () => {
    const onFeatureDisplayed = vi.fn();
    const onFeatureClose = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useWelcomeFlags).mockReturnValue({ welcomeFlags: { isDone: true } } as any);
        vi.mocked(useSpotlightOnFeature).mockReturnValue({
            show: true,
            onDisplayed: onFeatureDisplayed,
            onClose: onFeatureClose,
        });
        vi.mocked(useSpotlightShow).mockReturnValue(true);
    });

    it('waits until the welcome is done', () => {
        vi.mocked(useWelcomeFlags).mockReturnValue({ welcomeFlags: { isDone: false } } as any);
        setup(ready);

        expect(getInitialShow()).toBe(false);
    });

    it("waits until the email's body is ready", () => {
        setup({ ...ready, isBodyReady: false });

        expect(getInitialShow()).toBe(false);
    });

    it('waits until the attachment is in view', () => {
        setup({ ...ready, isInView: false });

        expect(getInitialShow()).toBe(false);
    });

    it('stops once dismissed', () => {
        setup({ ...ready, isDismissed: true });

        expect(getInitialShow()).toBe(false);
    });

    it('asks to show on the MailSaveToDriveSpotlight code once welcomed, ready and in view', () => {
        setup(ready);

        expect(useSpotlightOnFeature).toHaveBeenLastCalledWith(FeatureCode.MailSaveToDriveSpotlight, true);
    });

    it('marks it as seen when it shows', () => {
        const { result } = setup(ready);

        act(() => {
            result.current.onDisplayed();
        });

        expect(onFeatureDisplayed).toHaveBeenCalledTimes(1);
    });

    it('keeps showing after it has shown when the attachment leaves view', () => {
        const { result, rerender } = setup(ready);

        act(() => {
            result.current.onDisplayed();
        });
        rerender({ ...ready, isInView: false });

        expect(getInitialShow()).toBe(true);
    });

    it("claims Mail's spotlight slot after a second", () => {
        vi.mocked(useSpotlightShow).mockReturnValue(false);
        const { result } = setup(ready);

        expect(useSpotlightShow).toHaveBeenLastCalledWith(true, SECOND);
        expect(result.current.shouldShowSpotlight).toBe(false);
        expect(result.current.onClose).toBe(onFeatureClose);
    });
});
