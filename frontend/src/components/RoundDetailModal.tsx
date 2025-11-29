import React, { useState } from "react";
import { formatEther } from "ethers";
import { XIcon, EyeIcon, TrophyIcon, ClockIcon } from "./Icons";
import NumberSelector from "./NumberSelector";
import TicketCard from "./TicketCard";
import EncryptedBlob from "./EncryptedBlob";

interface Round {
    id: number;
    prizePool: bigint | string;
    isClosed: boolean;
    startTime: number | string;
    endTime: number | string;
    winningNumbers?: number[] | null;
    winningNumbersEncrypted?: bigint[] | null;
}

interface Ticket {
    roundId: number;
    numbers?: number[] | null;
    numbersEncrypted?: bigint[] | null;
    settled: boolean;
    matches?: number | null;
    matchesHandle?: bigint | null;
    payout?: number | null;
    payoutHandle?: bigint | null;
}

interface RoundDetailModalProps {
    round: Round | null;
    onClose: () => void;
    ticket: Ticket | null;
    onBuyTicket: (numbers: number[]) => Promise<void>;
    onSettleTicket: () => Promise<void>;
    isOwner: boolean;
    onCloseRound: () => void;
    loading?: boolean;
    // Decrypt handlers
    onDecryptNumbers?: () => Promise<void>;
    onDecryptWinningNumbers?: () => Promise<void>;
    onDecryptMatches?: () => Promise<void>;
    onDecryptPayout?: () => Promise<void>;
    // Constants
    ticketPrice?: bigint | string;
}

const RoundDetailModal: React.FC<RoundDetailModalProps> = ({
    round,
    onClose,
    ticket,
    onBuyTicket,
    onSettleTicket,
    isOwner,
    onCloseRound,
    loading = false,
    onDecryptNumbers,
    onDecryptWinningNumbers,
    onDecryptMatches,
    onDecryptPayout,
    ticketPrice
}) => {
    const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);

    if (!round) return null;

    const now = Date.now() / 1000;
    const startTime = typeof round.startTime === 'string' ? parseFloat(round.startTime) : round.startTime;
    const endTime = typeof round.endTime === 'string' ? parseFloat(round.endTime) : round.endTime;
    
    const isActive = !round.isClosed && startTime > 0 && now >= startTime && (endTime === 0 || now <= endTime);
    const isComing = !round.isClosed && startTime > 0 && now < startTime;
    const isEnded = round.isClosed;
    const isExpired = !round.isClosed && endTime > 0 && now > endTime; // EndTime passed but not closed yet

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

    const handleToggleNumber = (num: number) => {
        if (selectedNumbers.includes(num)) {
            setSelectedNumbers(prev => prev.filter(n => n !== num));
        } else if (selectedNumbers.length < 3) {
            setSelectedNumbers(prev => [...prev, num]);
        }
    };

    const handleBuy = async () => {
        if (selectedNumbers.length !== 3) return;
        await onBuyTicket(selectedNumbers as [number, number, number]);
        setSelectedNumbers([]);
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white dark:bg-[#191919] w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl border border-slate-200 dark:border-zama-dark-border flex flex-col">
                
                {/* Header */}
                <div className="p-5 border-b border-slate-100 dark:border-zama-dark-border flex justify-between items-center bg-slate-50/50 dark:bg-white/5 sticky top-0 backdrop-blur-md z-10">
                    <div className="flex items-center gap-3">
                        <div className="bg-zama-primary/10 p-2 rounded-lg text-zama-primary">
                            <TrophyIcon className="w-6 h-6" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-slate-800 dark:text-white">Round #{round.id}</h2>
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                {isEnded ? "Ended" : isExpired ? "Expired" : isActive ? "Active Now" : "Coming Soon"} • Pool: {formatToken(round.prizePool)} ETH
                            </p>
                        </div>
                    </div>
                    <button 
                        onClick={onClose} 
                        className="p-2 hover:bg-slate-200 dark:hover:bg-white/10 rounded-full text-slate-500 transition-colors"
                    >
                        <XIcon className="w-6 h-6" />
                    </button>
                </div>

                <div className="p-6 space-y-8">
                    
                    {/* Active: Buy Ticket */}
                    {isActive && !ticket && (
                        <section className="space-y-4">
                            <div className="flex justify-between items-center">
                                <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200">Buy Ticket</h3>
                                <span className="text-sm font-mono text-slate-500">
                                    Price: {ticketPrice ? formatToken(ticketPrice) : "..."} ETH
                                </span>
                            </div>
                            <NumberSelector 
                                selectedNumbers={selectedNumbers} 
                                onToggleNumber={handleToggleNumber} 
                                disabled={loading} 
                            />
                            <button 
                                onClick={handleBuy}
                                disabled={loading || selectedNumbers.length !== 3}
                                className={`w-full py-3 rounded-xl font-bold text-base shadow-lg transition-all ${
                                    selectedNumbers.length === 3 
                                        ? 'bg-zama-primary text-white hover:scale-[1.01]' 
                                        : 'bg-slate-200 dark:bg-zama-dark-hover text-slate-400 cursor-not-allowed'
                                }`}
                            >
                                {loading ? "Processing..." : "Purchase Ticket"}
                            </button>
                        </section>
                    )}

                    {/* Coming Soon Message */}
                    {isComing && (
                        <div className="text-center py-10 bg-slate-50 dark:bg-zama-dark-hover rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                            <ClockIcon className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                            <h3 className="text-lg font-bold text-slate-500">Round Not Started</h3>
                            <p className="text-slate-400 text-sm mt-1">
                                Opens at {startTime > 0 ? new Date(startTime * 1000).toLocaleString() : "TBD"}
                            </p>
                        </div>
                    )}

                    {/* Owner Actions - Show when active OR expired (endTime passed but not closed) */}
                    {isOwner && (isActive || isExpired) && (
                        <div className={`p-4 border rounded-xl flex items-center justify-between ${
                            isExpired 
                                ? 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-900/30' 
                                : 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-900/30'
                        }`}>
                            <div className={`text-sm font-bold uppercase ${
                                isExpired 
                                    ? 'text-red-800 dark:text-red-500' 
                                    : 'text-amber-800 dark:text-amber-500'
                            }`}>
                                {isExpired ? '⚠️ Round Expired - Close Required' : 'Owner Controls'}
                            </div>
                            <button 
                                onClick={onCloseRound}
                                disabled={loading || !isExpired}
                                className={`px-4 py-2 rounded-lg font-bold text-sm transition-colors ${
                                    isExpired
                                        ? 'bg-red-500 hover:bg-red-600 text-white disabled:opacity-50'
                                        : 'bg-gray-400 dark:bg-gray-600 text-white cursor-not-allowed opacity-60'
                                }`}
                                title={!isExpired ? 'Round must be expired before closing' : ''}
                            >
                                Close Round & Draw
                            </button>
                        </div>
                    )}

                    {/* Ticket Section */}
                    {ticket && (
                        <section className="space-y-4">
                            <div className="flex items-center justify-between border-b border-slate-100 dark:border-zama-dark-border pb-2">
                                <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200">Your Ticket</h3>
                            </div>

                            {/* Winning Numbers (if ended) */}
                            {isEnded && (
                                <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/10 p-4 rounded-xl border border-amber-100 dark:border-amber-900/30 flex items-center justify-between">
                                    <div>
                                        <div className="text-sm font-bold text-amber-600 dark:text-amber-500 uppercase tracking-wider mb-1">Winning Numbers</div>
                                        {round.winningNumbers ? (
                                            <div className="flex gap-2">
                                                {round.winningNumbers.map((n, i) => (
                                                    <div key={i} className="w-8 h-8 rounded-full bg-amber-500 text-white font-bold flex items-center justify-center shadow-sm">
                                                        {n}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <EncryptedBlob hash={null} size="sm" />
                                        )}
                                    </div>
                                    {!round.winningNumbers && onDecryptWinningNumbers && (
                                        <button 
                                            onClick={onDecryptWinningNumbers} 
                                            disabled={loading} 
                                            className="flex items-center gap-1 bg-amber-500 text-white px-3 py-1.5 rounded-lg text-sm font-bold shadow-sm hover:bg-amber-600 transition-colors disabled:opacity-50"
                                        >
                                            <EyeIcon className="w-4 h-4" /> Reveal
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* Ticket Card */}
                            <TicketCard
                                ticket={ticket}
                                onSettle={onSettleTicket}
                                isRoundClosed={isEnded}
                                onDecryptNumbers={onDecryptNumbers}
                                onDecryptMatches={onDecryptMatches}
                                onDecryptPayout={onDecryptPayout}
                                loading={loading}
                            />
                        </section>
                    )}

                    {!ticket && isActive && (
                        <p className="text-center text-slate-400 py-4 italic">No ticket purchased for this round.</p>
                    )}
                </div>
            </div>
        </div>
    );
};

export default RoundDetailModal;

