import React from "react";
import { LockIcon } from "./Icons";

interface EncryptedBlobProps {
    hash?: string | null;
    size?: "sm" | "md" | "lg";
}

const EncryptedBlob: React.FC<EncryptedBlobProps> = ({ hash, size = "md" }) => {
    const sizeClasses = {
        sm: "w-16 h-8",
        md: "w-32 h-12",
        lg: "w-48 h-16"
    };

    const textSizes = {
        sm: "text-sm",
        md: "text-base",
        lg: "text-lg"
    };

    const iconSizes = {
        sm: "w-4 h-4",
        md: "w-5 h-5",
        lg: "w-6 h-6"
    };

    // If hash exists, show truncated hash, otherwise show lock icon
    if (hash) {
        const displayHash = `${hash.slice(0, 8)}...${hash.slice(-8)}`;
        return (
            <div className={`${sizeClasses[size]} bg-slate-100 dark:bg-zama-dark-hover rounded-lg flex items-center justify-center border border-slate-200 dark:border-zama-dark-border`}>
                <code className={`${textSizes[size]} text-slate-500 dark:text-slate-400 font-mono`}>
                    {displayHash}
                </code>
            </div>
        );
    }

    // Show lock icon for encrypted/empty data
    return (
        <div className={`${sizeClasses[size]} bg-slate-100 dark:bg-zama-dark-hover rounded-lg flex items-center justify-center border border-slate-200 dark:border-zama-dark-border`}>
            <LockIcon className={`${iconSizes[size]} text-slate-400 dark:text-slate-500`} />
        </div>
    );
};

export default EncryptedBlob;

