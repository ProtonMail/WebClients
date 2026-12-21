import { c } from 'ttag';

import { Card } from '@proton/atoms/Card/Card';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';

interface Props {
    count: number;
}

/** Placeholders shaped like the billing switch and the plan cards, while the prices load. */
export const PlanCardsSkeleton = ({ count }: Props) => {
    // The index staggers each bar's pulse a little behind the one before it.
    let index = 0;
    const bar = (width: string, height: string, className?: string) => (
        <SkeletonLoader width={width} height={height} index={index++} rounded="md" className={className} />
    );

    return (
        <output className="block" aria-busy="true" data-testid="plan-cards-skeleton">
            <span className="sr-only">{c('Info').t`Loading plans`}</span>
            <div className="flex justify-center mb-6">{bar('14rem', '2.5rem')}</div>
            <div className="translate-plan-cards">
                {Array.from({ length: count }, (_, card) => (
                    <Card
                        key={card}
                        background={false}
                        padded={false}
                        rounded="xl"
                        className="flex flex-column flex-nowrap gap-6 min-w-0 px-5 py-7 lumo-bg-panel"
                    >
                        <div className="flex flex-column gap-2">
                            {bar('40%', '1.5rem')}
                            {bar('70%', '1rem')}
                        </div>
                        <div className="flex flex-column gap-2">
                            {bar('50%', '2.5rem')}
                            {bar('60%', '1rem')}
                        </div>
                        {bar('100%', '2.5rem')}
                        <div className="flex flex-column gap-3">
                            {[90, 75, 85, 65].map((width) => (
                                <span key={width}>{bar(`${width}%`, '1rem')}</span>
                            ))}
                        </div>
                    </Card>
                ))}
            </div>
        </output>
    );
};
