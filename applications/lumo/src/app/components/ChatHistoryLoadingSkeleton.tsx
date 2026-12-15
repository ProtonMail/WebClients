import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';

interface ChatHistoryLoadingSkeletonProps {
    rows?: number;
    className?: string;
}

export const ChatHistoryLoadingSkeleton = ({ rows = 8, className }: ChatHistoryLoadingSkeletonProps) => {
    return (
        <div className={className ?? 'flex flex-column gap-1 px-1.5 pt-1'}>
            {Array.from({ length: rows }).map((_, index) => (
                // SkeletonLoader animates its own opacity, so the row fade lives on a wrapper.
                <div key={index} className="flex" style={{ opacity: 1 - index * 0.08 }}>
                    <SkeletonLoader
                        width="100%"
                        height="32px"
                        index={index}
                        style={{ borderRadius: 'var(--lumo-radius-12)' }}
                    />
                </div>
            ))}
        </div>
    );
};
