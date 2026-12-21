import { Meter } from '@proton/atoms/Meter/Meter';

import './SidebarStorageMeter.scss';

export default function SidebarStorageMeter({ label, value }: { label: string; value: number }) {
    return <Meter thin label={label} value={value} className="sidebar-meter-storage" />;
}
