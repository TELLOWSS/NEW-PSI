import React from 'react';

interface ShellBackgroundProps {
    isDark?: boolean;
}

export const ShellBackground: React.FC<ShellBackgroundProps> = () => {
    return (
        <div
            aria-hidden="true"
            className="psi-glass-backdrop pointer-events-none absolute inset-0 -z-10 no-print"
        >
            <span className="psi-glass-orb psi-glass-orb--glacial" />
            <span className="psi-glass-orb psi-glass-orb--amber" />
        </div>
    );
};
