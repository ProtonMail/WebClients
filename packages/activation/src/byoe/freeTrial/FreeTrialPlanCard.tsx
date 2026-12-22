import planIcon from '@proton/styles/assets/img/illustrations/free-trial-success-plan-icon.svg';
import clsx from '@proton/utils/clsx';

interface Props {
    planName: string;
    headline: string;
    caption?: string;
    animated?: boolean;
}

export const FreeTrialPlanCard = ({ planName, headline, caption, animated }: Props) => {
    return (
        <div className="flex justify-center w-full pt-3 pb-8">
            <div
                className={clsx(
                    'free-trial-plan-card flex flex-column justify-space-between gap-6 w-full max-w-custom min-h-custom rounded-xl shadow-lifted shadow-color-primary p-5 text-left',
                    animated && 'free-trial-plan-card--animated'
                )}
                style={{
                    '--max-w-custom': '16.5rem',
                    '--min-h-custom': '10rem',
                }}
            >
                <div className="flex flex-nowrap items-center gap-2">
                    <img src={planIcon} alt="" width={28} height={28} />
                    <span className="text-semibold">{planName}</span>
                </div>
                <div className="flex flex-column">
                    <span className="text-4xl text-bold">{headline}</span>
                    {caption && <span className="text-sm opacity-80">{caption}</span>}
                </div>
            </div>
        </div>
    );
};
