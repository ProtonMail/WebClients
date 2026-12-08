import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';

/** The address step's layout while its options load: the intro, the username field and the button. */
const GenerateAddressSkeleton = () => (
    <div className="flex flex-column" aria-busy="true" data-testid="generate-address-skeleton">
        <SkeletonLoader width="100%" height="1.25em" index={0} className="mb-1" />
        <SkeletonLoader width="100%" height="1.25em" index={1} className="mb-1" />
        <SkeletonLoader width="60%" height="1.25em" index={2} className="mb-6" />
        <SkeletonLoader width="30%" height="1.25em" index={3} className="mb-2" />
        <SkeletonLoader width="100%" height="3em" index={4} />
        <SkeletonLoader width="100%" height="3em" index={5} className="mt-6" />
    </div>
);

export default GenerateAddressSkeleton;
