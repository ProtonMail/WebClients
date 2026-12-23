import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import clsx from '@proton/utils/clsx';

// The account section's links, then an app's (Mail, Calendar…): enough rows to reach the bottom of a tall window
const sections = [
    ['45%', '60%', '55%', '50%', '75%', '45%', '70%', '55%', '65%', '60%', '50%', '75%'],
    ['55%', '80%', '50%', '70%', '60%', '45%'],
];

/** The sidebar's navigation while it loads, in the private app's loader page and in AccountSidebar: section headers
 * and their links, at the same places as SidebarListWrapper's */
const SidebarNavSkeleton = ({
    className,
    appSectionClassName,
}: {
    className?: string;
    /** On the second section, the app's links, which the settings of the account alone don't have */
    appSectionClassName?: string;
}) => {
    let index = 0;
    return (
        // Fills the sidebar's navigation area and cuts the rows at its bottom, rather than scrolling them
        <div className={clsx('flex-1 min-h-0 overflow-hidden flex flex-column flex-nowrap px-3', className)}>
            {sections.map((widths, section) => (
                // A new list's header has a margin above it (.navigation-list:not(:first-child)). shrink-0: the loader
                // cuts the rows at the bottom rather than squeezing them
                <div
                    key={section}
                    className={clsx(
                        'shrink-0 flex flex-column flex-nowrap gap-0.5',
                        section > 0 && ['mt-4', appSectionClassName]
                    )}
                >
                    <div className="navigation-skeleton-row flex items-center px-3">
                        <SkeletonLoader width="3.5rem" height="0.875rem" index={index++} />
                    </div>
                    {widths.map((width) => {
                        const rowIndex = index++;
                        return (
                            <div
                                key={rowIndex}
                                className="navigation-skeleton-row flex flex-nowrap items-center gap-2 px-3"
                            >
                                <SkeletonLoader width="1rem" height="1rem" index={rowIndex} className="shrink-0" />
                                <SkeletonLoader width={width} height="1rem" index={rowIndex} />
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
};

export default SidebarNavSkeleton;
