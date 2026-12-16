import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import clsx from '@proton/utils/clsx';

const navItemWidths = ['60%', '45%', '70%', '55%', '65%', '50%', '40%', '60%'];
const rowStyle = { '--h-custom': '2.25rem' };

/** The sidebar's navigation while it loads, in the private app's loader page and in AccountSidebar: a section header
 * and its links, at the same places as SidebarListWrapper's */
const SidebarNavSkeleton = ({ className }: { className?: string }) => (
    <div className={clsx('flex flex-column flex-nowrap gap-0.5 px-3', className)}>
        <div className="flex items-center h-custom px-3" style={rowStyle}>
            <SkeletonLoader width="3.5rem" height="0.875rem" />
        </div>
        {navItemWidths.map((width, index) => (
            <div key={index} className="flex flex-nowrap items-center gap-2 h-custom px-3" style={rowStyle}>
                <SkeletonLoader width="1rem" height="1rem" index={index + 1} className="shrink-0" />
                <SkeletonLoader width={width} height="1rem" index={index + 1} />
            </div>
        ))}
    </div>
);

export default SidebarNavSkeleton;
