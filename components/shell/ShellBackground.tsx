import React from 'react';

interface ShellBackgroundProps {
    isDark?: boolean;
}

export const ShellBackground: React.FC<ShellBackgroundProps> = () => {
    return (
        <div
            aria-hidden="true"
            className="psi-glass-backdrop pointer-events-none fixed inset-0 z-0 no-print"
        >
            <span className="psi-glass-orb psi-glass-orb--glacial" />
            <span className="psi-glass-orb psi-glass-orb--mint" />
            <span className="psi-glass-orb psi-glass-orb--champagne" />
            <span className="psi-glass-grain" />
        </div>
    );
};
