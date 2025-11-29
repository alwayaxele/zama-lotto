import React from "react";
import { formatEther } from "ethers";
import { EyeIcon } from "./Icons";
import EncryptedBlob from "./EncryptedBlob";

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

interface TicketCardProps {
    ticket: Ticket;
    onSettle: () => Promise<void>;
    isRoundClosed: boolean;
    onDecryptNumbers?: () => Promise<void>;
    onDecryptMatches?: () => Promise<void>;
    onDecryptPayout?: () => Promise<void>;
    loading?: boolean;
}

const TicketCard: React.FC<TicketCardProps> = ({
    ticket,
    onSettle,
    isRoundClosed,
    onDecryptNumbers,
    onDecryptMatches,
    onDecryptPayout,
    loading = false
}) => {
    return (
        <div className="bg-white dark:bg-zama-dark-card border border-slate-200 dark:border-zama-dark-border rounded-xl p-4 shadow-sm">
            <div className="flex justify-between items-start mb-3">
                <div>
                    <div className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                        Ticket #{ticket.roundId}
                    </div>
                    <div className={`text-sm px-2 py-1 rounded-full inline-block ${
                        ticket.settled 
                            ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-500'
                            : 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-500'
                    }`}>
                        {ticket.settled ? "✅ Settled" : "⏳ Pending"}
                    </div>
                </div>
            </div>

            {/* Numbers */}
            <div className="mb-3">
                <div className="text-sm font-bold text-slate-400 dark:text-slate-500 mb-1">Your Numbers</div>
                {ticket.numbers ? (
                    <div className="flex gap-2">
                        {ticket.numbers.map((n, i) => (
                            <div key={i} className="w-8 h-8 rounded-full bg-zama-primary text-white font-bold flex items-center justify-center">
                                {n}
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="flex items-center justify-between">
                        <EncryptedBlob hash={null} size="sm" />
                        {onDecryptNumbers && (
                            <button
                                onClick={onDecryptNumbers}
                                disabled={loading}
                                className="flex items-center gap-1 bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 px-2 py-1 rounded text-sm font-bold hover:bg-slate-200 transition-colors disabled:opacity-50"
                            >
                                <EyeIcon className="w-3 h-3" /> Reveal
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* Matches & Payout (only if settled) */}
            {ticket.settled && (
                <>
                    <div className="mb-3 pt-3 border-t border-slate-100 dark:border-zama-dark-border">
                        <div className="text-sm font-bold text-slate-400 dark:text-slate-500 mb-1">Matches</div>
                        {ticket.matches !== null && ticket.matches !== undefined ? (
                            <div className="text-xl font-bold text-slate-800 dark:text-slate-200">
                                {ticket.matches} / 3
                            </div>
                        ) : ticket.matchesHandle ? (
                            <div className="flex items-center justify-between">
                                <EncryptedBlob hash={null} size="sm" />
                                {onDecryptMatches && (
                                    <button
                                        onClick={onDecryptMatches}
                                        disabled={loading}
                                        className="flex items-center gap-1 bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 px-2 py-1 rounded text-sm font-bold hover:bg-slate-200 transition-colors disabled:opacity-50"
                                    >
                                        <EyeIcon className="w-3 h-3" /> Reveal
                                    </button>
                                )}
                            </div>
                        ) : null}
                    </div>

                    <div className="mb-3">
                        <div className="text-sm font-bold text-slate-400 dark:text-slate-500 mb-1">Payout</div>
                        {ticket.payout !== null && ticket.payout !== undefined && !isNaN(ticket.payout) ? (
                            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-500">
                                {formatEther(ticket.payout.toString())} ETH
                            </div>
                        ) : ticket.payoutHandle ? (
                            <div className="flex items-center justify-between">
                                <EncryptedBlob hash={null} size="sm" />
                                {onDecryptPayout && (
                                    <button
                                        onClick={onDecryptPayout}
                                        disabled={loading}
                                        className="flex items-center gap-1 bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 px-2 py-1 rounded text-sm font-bold hover:bg-slate-200 transition-colors disabled:opacity-50"
                                    >
                                        <EyeIcon className="w-3 h-3" /> Reveal
                                    </button>
                                )}
                            </div>
                        ) : null}
                    </div>
                </>
            )}

            {/* Settle Button */}
            {!ticket.settled && isRoundClosed && (
                <button
                    onClick={onSettle}
                    disabled={loading}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-white py-2 rounded-lg text-base font-bold transition-colors disabled:opacity-50"
                >
                    {loading ? "Processing..." : "Settle Ticket"}
                </button>
            )}
        </div>
    );
};

export default TicketCard;

