import { clsx } from 'clsx';
import { c } from 'ttag';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';

export const AskUserQuestionsToolMessageSkeleton = ({ embedded = false }: { embedded?: boolean }) => (
    <div
        aria-busy="true"
        className={clsx(
            'ask-user-questions-tool-message-skeleton flex flex-column flex-nowrap w-full',
            embedded ? 'h-full' : 'border radius-16 lumo-bg-panel'
        )}
    >
        <span className="sr-only">
            {
                // translator: Accessible status while follow-up questions are being prepared.
                c('collider_2025:Info').t`Preparing questions`
            }
        </span>
        <div className="flex flex-nowrap shrink-0 items-center justify-space-between gap-3 p-4 pb-2 pl-5">
            <SkeletonLoader width="60%" />
            <SkeletonLoader width="3rem" />
        </div>
        <div
            className={clsx(
                'flex flex-column flex-nowrap',
                embedded && 'flex-1',
                'gap-2',
                embedded && 'min-h-0',
                'p-5 pt-3',
                embedded && 'overflow-hidden'
            )}
        >
            {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex flex-nowrap shrink-0 items-center gap-3 p-3 border radius-12">
                    <SkeletonLoader className="mb-0" height="1rem" index={index + 1} width="1rem" />
                    <SkeletonLoader className="mb-0" index={index + 1} width="70%" />
                </div>
            ))}
        </div>
        <div className="flex flex-nowrap shrink-0 items-center justify-end gap-2 p-3 pl-5 border-top lumo-border">
            <SkeletonLoader className="mb-0 radius-8" height="1.5rem" index={5} width="3rem" />
            <SkeletonLoader className="mb-0 radius-8" height="1.5rem" index={5} width="1.5rem" />
        </div>
    </div>
);
