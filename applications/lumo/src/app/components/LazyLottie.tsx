import { useEffect, useRef, useState } from 'react';

import type LottiePlayer from 'lottie-react';
import type { LottieComponentProps, LottieRef, LottieRefCurrentProps } from 'lottie-react';

type LottieComponent = typeof LottiePlayer;

let lottieComponentPromise: Promise<LottieComponent> | undefined;

// Loaded in an effect rather than through `lazy()` + `<Suspense>`: React 19 holds back revealing suspended content for
// up to 300 ms after the last fallback was shown, which delayed the boot loader's animation by about that much.
// One shared promise, so every LazyLottie after the first renders the animation without waiting.
const loadLottieComponent = () => {
    if (!lottieComponentPromise) {
        lottieComponentPromise = import('lottie-react').then(
            (module) => {
                return module.default;
            },
            (error: unknown) => {
                // Let the next mount retry a chunk that failed to load.
                lottieComponentPromise = undefined;
                throw error;
            }
        );
    }
    return lottieComponentPromise;
};

interface Props extends Omit<LottieComponentProps, 'animationData' | 'ref'> {
    getAnimationData: () => Promise<{ default: object }>;
    /** Hold a looping animation still. */
    paused?: boolean;
}

const isWindowActive = () => !document.hidden && document.hasFocus();

export const LazyLottie = ({ getAnimationData, paused = false, ...props }: Props) => {
    const [animationData, setAnimationData] = useState<object | null>(null);
    const [Lottie, setLottie] = useState<LottieComponent | null>(null);
    const [windowActive, setWindowActive] = useState(isWindowActive);
    const lottieRef = useRef<LottieRefCurrentProps | null>(null);
    // One-shot animations always finish so `onComplete` fires.
    const shouldPause = !!props.loop && (paused || !windowActive);
    const autoplay = props.autoplay !== false;

    useEffect(() => {
        const update = () => setWindowActive(isWindowActive());
        window.addEventListener('focus', update);
        window.addEventListener('blur', update);
        document.addEventListener('visibilitychange', update);
        return () => {
            window.removeEventListener('focus', update);
            window.removeEventListener('blur', update);
            document.removeEventListener('visibilitychange', update);
        };
    }, []);

    useEffect(() => {
        if (shouldPause) {
            lottieRef.current?.pause();
        } else if (autoplay) {
            lottieRef.current?.play();
        }
    }, [shouldPause, autoplay]);

    useEffect(() => {
        let cancelled = false;

        // Tear down the previous animation immediately so lottie-web stops its RAF loop
        // while the next JSON chunk loads.
        setAnimationData(null);
        lottieRef.current?.destroy();

        void (async () => {
            try {
                // Both chunks in parallel: before, lottie-react only started loading once the JSON had arrived.
                const [component, result] = await Promise.all([loadLottieComponent(), getAnimationData()]);
                if (!cancelled) {
                    // A function in state must be wrapped, or React would call it as an updater.
                    setLottie(() => {
                        return component;
                    });
                    setAnimationData(result.default);
                }
            } catch {
                if (!cancelled) {
                    console.error('Failed to load animation');
                }
            }
        })();

        return () => {
            cancelled = true;
            lottieRef.current?.destroy();
        };
    }, [getAnimationData]);

    if (!animationData || !Lottie) {
        return <div className={props.className} style={props.style} />;
    }

    return (
        <Lottie
            lottieRef={lottieRef as LottieRef}
            animationData={animationData}
            {...props}
            autoplay={autoplay && !shouldPause}
        />
    );
};
