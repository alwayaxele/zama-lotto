import React from "react";
import { formatEther } from "ethers";
import { TrophyIcon, ClockIcon, CalendarIcon } from "./Icons";

interface Round {
    id: number;
    prizePool: bigint | string;
    isClosed: boolean;
    startTime: number | string;
    endTime: number | string;
}

interface RoundCardProps {
    round: Round;
    onClick: () => void;
}

const RoundCard: React.FC<RoundCardProps> = ({ round, onClick }) => {
    const now = Date.now() / 1000;
    const startTime = typeof round.startTime === 'string' ? parseFloat(round.startTime) : round.startTime;
    const endTime = typeof round.endTime === 'string' ? parseFloat(round.endTime) : round.endTime;
    
    let statusColor = "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400";
    let statusText = "UNKNOWN";
    
    if (round.isClosed) {
        statusColor = "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300";
        statusText = "ENDED";
    } else if (startTime > 0 && now < startTime) {
        statusColor = "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-500";
        statusText = "COMING SOON";
    } else if (endTime > 0 && now > endTime) {
        // EndTime passed but not closed yet
        statusColor = "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-500";
        statusText = "EXPIRED";
    } else {
        statusColor = "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-500 animate-pulse";
        statusText = "ACTIVE";
    }

    const formatToken = (value: bigint | string) => {
        try {
            if (typeof value === 'string') {
                return formatEther(value);
            }
            return formatEther(value.toString());
        } catch {
            return "0.0";
        }
    };

    return (
        <div 
            onClick={onClick}
            className="group relative bg-white dark:bg-zama-dark-card border border-slate-200 dark:border-zama-dark-border rounded-xl p-5 shadow-sm hover:shadow-md hover:border-zama-primary/50 dark:hover:border-zama-primary/50 transition-all duration-300 cursor-pointer"
        >
            <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-sky-50 dark:bg-sky-900/20 rounded-lg text-zama-primary">
                        <TrophyIcon className="w-5 h-5" />
                    </div>
                    <div>
                        <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">Round #{round.id}</h3>
                        <div className="text-sm text-slate-400 font-mono">Pool: {formatToken(round.prizePool)} ETH</div>
                    </div>
                </div>
                <span className={`text-sm font-bold px-2 py-1 rounded-full ${statusColor}`}>
                    {statusText}
                </span>
            </div>
            
            {startTime > 0 && endTime > 0 && (
                <div className="space-y-2 text-sm text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                        <CalendarIcon className="w-3 h-3" />
                        <span>Start: {new Date(startTime * 1000).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <ClockIcon className="w-3 h-3" />
                        <span>End: {new Date(endTime * 1000).toLocaleTimeString()}</span>
                    </div>
                </div>
            )}
            
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-zama-dark-border flex justify-end">
                <span className="text-base font-bold text-zama-primary group-hover:underline">Open Details &rarr;</span>
            </div>
        </div>
    );
};

export default RoundCard;
