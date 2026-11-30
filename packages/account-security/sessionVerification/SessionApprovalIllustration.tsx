import './SessionApprovalIllustration.scss';

// Abstract wireframe of approving on the other device, so it doesn't go stale when that UI is restyled.
const SessionApprovalIllustration = () => {
    return (
        <svg className="session-approval-illustration" viewBox="0 0 320 180">
            {/* Window */}
            <rect x="0.5" y="0.5" width="319" height="179" rx="8" fill="#ffffff" stroke="#d1cfd8" />

            {/* Approval banner, spanning the full width above the app */}
            <g>
                <path d="M0.5 8.5A8 8 0 0 1 8.5 0.5h303a8 8 0 0 1 8 8V18.5H0.5Z" fill="#229ece" />
                <rect x="90" y="6" width="102" height="6" rx="3" fill="#ffffff" opacity="0.75" />
                <rect x="200" y="6" width="30" height="6" rx="3" fill="#ffffff" opacity="0.95" />
            </g>

            {/* Sidebar */}
            <path d="M0.5 18.5V171.5a8 8 0 0 0 8 8H64V18.5Z" fill="#1b1340" />
            <g fill="#ffffff" opacity="0.25">
                <rect x="12" y="30" width="40" height="7" rx="3.5" />
                <rect x="12" y="48" width="32" height="6" rx="3" />
                <rect x="12" y="60" width="36" height="6" rx="3" />
                <rect x="12" y="72" width="28" height="6" rx="3" />
                <rect x="12" y="84" width="34" height="6" rx="3" />
            </g>

            {/* Placeholder page content */}
            <g fill="#e9e8ee">
                <rect x="76" y="30" width="96" height="9" rx="4.5" />
                <rect x="76" y="48" width="216" height="6" rx="3" />
                <rect x="76" y="60" width="184" height="6" rx="3" />
                <rect x="76" y="78" width="66" height="40" rx="5" />
                <rect x="151" y="78" width="66" height="40" rx="5" />
                <rect x="226" y="78" width="66" height="40" rx="5" />
                <rect x="76" y="130" width="216" height="6" rx="3" />
                <rect x="76" y="142" width="152" height="6" rx="3" />
            </g>

            {/* Dim + prompt */}
            <rect className="session-approval-illustration-overlay" x="0.5" y="0.5" width="319" height="179" rx="8" />
            {/* Centred on the window (160, 90), not on the content area, since the dim covers everything. */}
            <g className="session-approval-illustration-prompt">
                <rect x="85" y="40" width="150" height="100" rx="8" fill="#ffffff" stroke="#d1cfd8" />
                <g fill="#e9e8ee">
                    <rect x="97" y="53" width="90" height="8" rx="4" />
                    <rect x="97" y="69" width="126" height="5" rx="2.5" />
                    <rect x="97" y="78" width="104" height="5" rx="2.5" />
                </g>
                {/* Approve */}
                <rect x="97" y="93" width="126" height="16" rx="8" fill="#6d4bff" />
                <rect x="136" y="99" width="48" height="4" rx="2" fill="#ffffff" opacity="0.9" />
                {/* Deny */}
                <rect x="97.5" y="115.5" width="125" height="15" rx="7.5" fill="none" stroke="#dc3251" />
                <rect x="136" y="121" width="48" height="4" rx="2" fill="#dc3251" opacity="0.9" />
            </g>

            {/* Click targets, in sequence: the banner link, then approve */}
            <circle className="session-approval-illustration-tap-banner" cx="215" cy="9" r="4" fill="#ffffff" />
            <circle className="session-approval-illustration-tap-approve" cx="160" cy="101" r="4" fill="#6d4bff" />

            {/* Pointer */}
            <g className="session-approval-illustration-pointer">
                <circle r="7" fill="#0c0c14" opacity="0.16" />
                <circle r="3.5" fill="#0c0c14" opacity="0.55" />
            </g>
        </svg>
    );
};

export default SessionApprovalIllustration;
