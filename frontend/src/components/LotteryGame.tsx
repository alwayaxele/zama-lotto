import { useState, useEffect, useMemo } from "react";
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount } from 'wagmi';
import { useLottery } from "../hooks/useLottery";
import { useFhevm } from "./FhevmProvider";
import { formatEther } from "ethers";
import RoundCard from "./RoundCard";
import RoundDetailModal from "./RoundDetailModal";
import EncryptedBlob from "./EncryptedBlob";
import { 
    TicketIcon, 
    WalletIcon, 
    LockIcon, 
    EyeIcon, 
    RefreshIcon, 
    ArrowRightLeftIcon,
    SunIcon,
    MoonIcon,
    PlusIcon,
    XIcon
} from "./Icons";
import { useToast } from "./Toast";

export const LotteryGame = () => {
    const { address } = useAccount();
    const { isInitialized, account } = useFhevm();
    const { showToast } = useToast();
    const {
        loading,
        error,
        buyTicket,
        settle,
        getEncryptedBalance,
        decryptBalance,
        getRoundInfo,
        getAllRounds,
        getTicketInfo,
        decryptWinningNumbers,
        decryptMatches,
        decryptPayout,
        decryptTicketNumbers,
        requestWithdraw,
        claimWithdraw,
        getConstants,
        isOwner,
        closeRound,
        createRound,
    } = useLottery();

    const [balanceHandle, setBalanceHandle] = useState<bigint | null>(null);
    const [decryptedBalance, setDecryptedBalance] = useState<number | null>(null);
    const [allRounds, setAllRounds] = useState<any[]>([]);
    const [roundsLoading, setRoundsLoading] = useState<boolean>(false);
    const [constants, setConstants] = useState<any>(null);
    const [withdrawAmount, setWithdrawAmount] = useState<string>("");
    const [withdrawRequestId, setWithdrawRequestId] = useState<bigint | null>(null);
    const [withdrawHandle, setWithdrawHandle] = useState<bigint | null>(null);
    const [activeTab, setActiveTab] = useState<'dashboard' | 'portfolio'>('dashboard');
    const [dashboardFilter, setDashboardFilter] = useState<'active' | 'upcoming' | 'ended'>('active');
    const [userIsOwner, setUserIsOwner] = useState<boolean>(false);

    // Selected round for modal
    const [selectedRoundId, setSelectedRoundId] = useState<number | null>(null);
    const [selectedRoundInfo, setSelectedRoundInfo] = useState<any>(null);
    const [selectedTicketInfo, setSelectedTicketInfo] = useState<any>(null);
    
    // Decrypted values for selected round
    const [winningNumbers, setWinningNumbers] = useState<number[] | null>(null);
    const [matches, setMatches] = useState<number | null>(null);
    const [payout, setPayout] = useState<number | null>(null);
    const [myTicketNumbers, setMyTicketNumbers] = useState<number[] | null>(null);
    
    // Modal states
    const [isDarkMode, setIsDarkMode] = useState(true);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newRoundId, setNewRoundId] = useState<number>(1);
    const [roundStartTime, setRoundStartTime] = useState<string>("");
    const [roundEndTime, setRoundEndTime] = useState<string>("");
    const [timePreset, setTimePreset] = useState<'custom' | 'daily' | 'weekly'>('custom');

    // Auto-calculate next round ID based on highest existing round ID
    const nextRoundId = useMemo(() => {
        if (allRounds.length === 0) return 1;
        const maxId = Math.max(...allRounds.map(r => r.id));
        return maxId + 1;
    }, [allRounds]);

    // Auto check owner when account changes
    useEffect(() => {
        if (isInitialized && account) {
            checkOwner();
        } else {
            setUserIsOwner(false);
        }
    }, [isInitialized, account]);

    // Load all rounds when initialized
    useEffect(() => {
        if (isInitialized && account) {
            loadAllRounds();
            loadConstants();
            loadBalance();
        }
    }, [isInitialized, account]);

    // Load round info when selected round changes
    useEffect(() => {
        if (selectedRoundId && isInitialized && account) {
            loadSelectedRoundData();
        }
    }, [selectedRoundId, isInitialized, account]);

    // Initialize dark mode on mount
    useEffect(() => {
        document.documentElement.classList.add('dark');
    }, []);

    useEffect(() => {
        if (isDarkMode) {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    }, [isDarkMode]);

    // Filter rounds by status - MUST be before early returns
    const filteredRounds = useMemo(() => {
        const now = Date.now() / 1000;
        
        const filtered = allRounds.filter(round => {
            const startTime = typeof round.startTime === 'string' ? parseFloat(round.startTime) : round.startTime;
            const endTime = typeof round.endTime === 'string' ? parseFloat(round.endTime) : round.endTime;
            
            if (dashboardFilter === 'ended') {
                return round.isClosed;
            } else if (dashboardFilter === 'upcoming') {
                // Upcoming: not closed, has startTime, and hasn't started yet
                return !round.isClosed && startTime > 0 && now < startTime;
            } else { // active
                // Active: not closed, and either:
                // - Has started (startTime > 0 && now >= startTime) and within time window (endTime == 0 || now <= endTime)
                // OR expired (endTime passed but not closed) - show in active tab so owner can see and close
                // OR round has prizePool > 0 but no startTime set (legacy rounds that have tickets)
                const hasPrizePool = parseFloat(round.prizePool || "0") > 0;
                if (startTime > 0) {
                    // Round with startTime: check if expired first, then check if within time window
                    const isExpired = endTime > 0 && now > endTime;
                    if (isExpired && !round.isClosed) {
                        // Show expired rounds in active tab so owner can close them
                        return true;
                    }
                    // Normal active: must be within time window
                    return !round.isClosed && now >= startTime && (endTime === 0 || now <= endTime);
                } else if (hasPrizePool && !round.isClosed) {
                    // Legacy round: has prizePool (meaning tickets were bought) but no startTime, consider as active if not closed
                    return true;
                }
                // Round with startTime = 0 and no prizePool = round doesn't exist or hasn't started yet
                return false;
            }
        });
        
        // Sort by ID descending (newest first: 4, 3, 2, 1)
        return [...filtered].sort((a, b) => b.id - a.id);
    }, [allRounds, dashboardFilter]);

    // Build ticket object for TicketCard - MUST be before early returns
    const ticketForCard = selectedTicketInfo && selectedTicketInfo.exists && selectedRoundId !== null ? {
        roundId: selectedRoundId,
        numbers: myTicketNumbers || null,
        settled: selectedTicketInfo.settled || false,
        matches: matches,
        matchesHandle: selectedTicketInfo.matchesHandle || null,
        payout: payout,
        payoutHandle: selectedTicketInfo.payoutHandle || null
    } : null;

    const checkOwner = async () => {
        const owner = await isOwner();
        setUserIsOwner(owner);
    };

    const loadAllRounds = async () => {
        if (!account) return;
        setRoundsLoading(true);
        try {
            const rounds = await getAllRounds(50); // Scan up to round 50
            setAllRounds(rounds);
        } catch (err) {
            console.error("Error loading rounds:", err);
        } finally {
            setRoundsLoading(false);
        }
    };

    const loadConstants = async () => {
        const consts = await getConstants();
        setConstants(consts);
    };

    const loadBalance = async () => {
        if (!account) return;
        const balance = await getEncryptedBalance();
        setBalanceHandle(balance);
    };

    const loadSelectedRoundData = async () => {
        if (!selectedRoundId || !account) return;
        // Reset decrypted values
        setWinningNumbers(null);
        setMatches(null);
        setPayout(null);
        setMyTicketNumbers(null);
        
        const [info, ticket] = await Promise.all([
            getRoundInfo(selectedRoundId),
            getTicketInfo(selectedRoundId)
        ]);
        setSelectedRoundInfo(info);
        setSelectedTicketInfo(ticket);
    };

    const handleBuyTicket = async (numbers: number[]) => {
        if (!selectedRoundId) return;
        const success = await buyTicket(selectedRoundId, numbers as [number, number, number]);
        if (success) {
            await loadSelectedRoundData();
            await loadAllRounds(); // Refresh rounds list
            showToast("Ticket purchased successfully!", "success");
        }
    };

    const handleSettle = async () => {
        if (!selectedRoundId) return;
        const success = await settle(selectedRoundId);
        if (success) {
            await loadSelectedRoundData();
            await loadAllRounds(); // Refresh rounds list
            showToast("Ticket settled successfully!", "success");
        }
    };

    const handleDecryptBalance = async () => {
        if (!balanceHandle) return;
        const value = await decryptBalance(balanceHandle);
        setDecryptedBalance(value);
    };

    const handleRequestWithdraw = async () => {
        if (!withdrawAmount) return;
        const amountWei = parseFloat(withdrawAmount);
        if (isNaN(amountWei) || amountWei <= 0) {
            showToast("Invalid amount", "error");
            return;
        }

        const result = await requestWithdraw(amountWei);
        if (result) {
            setWithdrawRequestId(result.requestId);
            setWithdrawHandle(result.handle);
            showToast("Withdraw requested! Now claim your ETH.", "info");
        }
    };

    const handleClaimWithdraw = async () => {
        if (!withdrawRequestId || !withdrawHandle) return;
        const success = await claimWithdraw(withdrawRequestId, withdrawHandle);
        if (success) {
            setWithdrawRequestId(null);
            setWithdrawHandle(null);
            setWithdrawAmount("");
            await loadBalance();
            showToast("ETH withdrawn successfully!", "success");
        }
    };

    const handleDecryptNumbers = async () => {
        if (!selectedRoundId) return;
        const nums = await decryptTicketNumbers(selectedRoundId);
        setMyTicketNumbers(nums);
    };

    const handleDecryptWinningNumbers = async () => {
        if (!selectedRoundInfo?.winningNumbers) return;
        const nums = await decryptWinningNumbers(selectedRoundInfo.winningNumbers);
        if (nums && nums.length === 3) {
            setWinningNumbers(nums);
        }
    };

    const handleDecryptMatches = async () => {
        if (!selectedTicketInfo?.matchesHandle) return;
        const m = await decryptMatches(selectedTicketInfo.matchesHandle);
        if (m !== null && !isNaN(m)) {
            setMatches(m);
        }
    };

    const handleDecryptPayout = async () => {
        if (!selectedTicketInfo?.payoutHandle) return;
        const p = await decryptPayout(selectedTicketInfo.payoutHandle);
        if (p !== null && !isNaN(p) && p >= 0) {
            setPayout(p);
        }
    };

    // Helper functions to calculate Daily/Weekly times
    const calculateDailyTimes = () => {
        const now = new Date();
        const tomorrow = new Date(now);
        tomorrow.setDate(now.getDate() + 1);
        tomorrow.setHours(0, 0, 0, 0);
        
        const endOfDay = new Date(tomorrow);
        endOfDay.setHours(23, 59, 59, 999);
        
        // Format for datetime-local input (YYYY-MM-DDTHH:mm)
        const formatDateTime = (date: Date) => {
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            const hours = String(date.getHours()).padStart(2, '0');
            const minutes = String(date.getMinutes()).padStart(2, '0');
            return `${year}-${month}-${day}T${hours}:${minutes}`;
        };
        
        return {
            start: formatDateTime(tomorrow),
            end: formatDateTime(endOfDay)
        };
    };

    const calculateWeeklyTimes = () => {
        const now = new Date();
        // Get next Monday (0 = Sunday, 1 = Monday, ...)
        const daysUntilMonday = (8 - now.getDay()) % 7 || 7; // If today is Monday, get next Monday
        const nextMonday = new Date(now);
        nextMonday.setDate(now.getDate() + daysUntilMonday);
        nextMonday.setHours(0, 0, 0, 0);
        
        // End of week = next Sunday at 23:59:59
        const nextSunday = new Date(nextMonday);
        nextSunday.setDate(nextMonday.getDate() + 6);
        nextSunday.setHours(23, 59, 59, 999);
        
        // Format for datetime-local input (YYYY-MM-DDTHH:mm)
        const formatDateTime = (date: Date) => {
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            const hours = String(date.getHours()).padStart(2, '0');
            const minutes = String(date.getMinutes()).padStart(2, '0');
            return `${year}-${month}-${day}T${hours}:${minutes}`;
        };
        
        return {
            start: formatDateTime(nextMonday),
            end: formatDateTime(nextSunday)
        };
    };

    const handleTimePresetChange = (preset: 'custom' | 'daily' | 'weekly') => {
        setTimePreset(preset);
        if (preset === 'daily') {
            const times = calculateDailyTimes();
            setRoundStartTime(times.start);
            setRoundEndTime(times.end);
        } else if (preset === 'weekly') {
            const times = calculateWeeklyTimes();
            setRoundStartTime(times.start);
            setRoundEndTime(times.end);
        } else {
            // Custom: clear times
            setRoundStartTime("");
            setRoundEndTime("");
        }
    };

    const handleCreateRound = async () => {
        if (!newRoundId || newRoundId < 1) {
            showToast("Please enter a valid Round ID (>= 1)", "error");
            return;
        }
        const start = roundStartTime ? Math.floor(new Date(roundStartTime).getTime() / 1000) : 0;
        const end = roundEndTime ? Math.floor(new Date(roundEndTime).getTime() / 1000) : 0;
        const success = await createRound(newRoundId, start, end);
        if (success) {
            showToast(`Round ${newRoundId} created successfully!`, "success");
            setRoundStartTime("");
            setRoundEndTime("");
            setTimePreset('custom');
            setShowCreateModal(false);
            setNewRoundId(nextRoundId); // Reset to next auto ID
            await loadAllRounds(); // Refresh rounds list
        }
    };


    const handleCloseRound = async () => {
        if (!selectedRoundId) return;
        if (!confirm(`Are you sure you want to close Round ${selectedRoundId}? This will generate winning numbers.`)) {
            return;
        }
        const success = await closeRound(selectedRoundId);
        if (success) {
            await loadSelectedRoundData();
            await loadAllRounds(); // Refresh rounds list
            setWinningNumbers(null);
            showToast("Round closed successfully! Winning numbers have been generated.", "success");
        }
    };

    // Show connect prompt if no wallet connected
    if (!address) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#121212]">
                <div className="text-center space-y-4">
                    <h2 className="text-3xl font-bold text-slate-800 dark:text-slate-200">Welcome to Blind Jackpot</h2>
                    <p className="text-slate-600 dark:text-slate-400">Please connect your wallet to start playing!</p>
                    <div className="flex justify-center">
                        <ConnectButton />
                    </div>
                </div>
            </div>
        );
    }

    if (!isInitialized) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#121212]">
                <div className="text-center">
                    <p className="text-slate-600 dark:text-slate-400">Initializing FHEVM...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen pb-24 font-sans bg-slate-50 dark:bg-[#121212] text-slate-800 dark:text-slate-200 transition-colors duration-300">
            
            {/* Header */}
            <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#191919]/90 backdrop-blur-md border-b border-slate-200 dark:border-zama-dark-border px-4 shadow-sm transition-colors duration-300">
                <div className="max-w-[89%] mx-auto h-16 flex items-center justify-between">
                    
                    {/* LEFT: Logo & Navigation Tabs */}
                    <div className="flex items-center gap-8">
                        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setActiveTab('dashboard')}>
                            <img src="/jackpot.png" alt="Blind Jackpot" className="w-12 h-12 object-contain" />
                            <h1 className="text-xl font-bold tracking-tight text-slate-800 dark:text-white hidden sm:block">Blind Jackpot</h1>
                        </div>
                        <div className="flex items-center gap-2">
                            <button 
                                onClick={() => setActiveTab('dashboard')}
                                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-base font-bold transition-colors ${activeTab === 'dashboard' ? 'bg-slate-100 dark:bg-white/10 text-zama-primary' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}
                            >
                                <TicketIcon className="w-4 h-4" />
                                <span>Dashboard</span>
                            </button>
                            <button
                                onClick={() => setActiveTab('portfolio')}
                                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-base font-bold transition-colors ${activeTab === 'portfolio' ? 'bg-slate-100 dark:bg-white/10 text-zama-primary' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}
                            >
                                <WalletIcon className="w-4 h-4" />
                                <span>Portfolio</span>
                            </button>
                        </div>
                    </div>
                    
                    {/* RIGHT: Controls */}
                    <div className="flex items-center gap-3">
                        {/* Theme Switch */}
                        <div 
                            onClick={() => setIsDarkMode(!isDarkMode)}
                            className="relative flex items-center bg-slate-200 dark:bg-black/40 border border-slate-300 dark:border-white/10 w-[52px] h-[26px] rounded-full cursor-pointer p-0.5 transition-colors duration-300 shrink-0"
                        >
                            <div className={`absolute w-[22px] h-[22px] rounded-full shadow-sm transition-transform duration-300 ease-out flex items-center justify-center ${isDarkMode ? 'translate-x-[26px] bg-[#333]' : 'translate-x-0 bg-white'}`}></div>
                            <div className="z-10 w-1/2 flex justify-center items-center"><SunIcon className={`w-3 h-3 ${!isDarkMode ? 'text-amber-500' : 'text-slate-400'}`} /></div>
                            <div className="z-10 w-1/2 flex justify-center items-center"><MoonIcon className={`w-3 h-3 ${isDarkMode ? 'text-orange-400' : 'text-slate-400'}`} /></div>
                        </div>
                        {/* Divider */}
                        <div className="h-6 w-px bg-slate-200 dark:bg-white/10 mx-1 hidden sm:block"></div>
                        {/* Connect Wallet Button */}
                        <ConnectButton />
                    </div>
                </div>
            </header>

            {error && (
                <div className="max-w-6xl mx-auto p-4 pt-6">
                    <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/30 rounded-xl p-4">
                        <strong className="text-red-800 dark:text-red-400">Error:</strong> <span className="text-red-700 dark:text-red-300">{error}</span>
                    </div>
                </div>
            )}

            <main className="max-w-5xl mx-auto p-4 pt-6">
                {/* Dashboard Tab */}
                {activeTab === 'dashboard' && (
                    <div className="space-y-6">
                        
                        {/* Filter Tabs & Create Button */}
                        <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
                            <div className="flex items-center gap-3">
                                <div className="flex bg-slate-200 dark:bg-black/20 p-1 rounded-lg">
                                    {(['active', 'upcoming', 'ended'] as const).map(filter => (
                                        <button
                                            key={filter}
                                            onClick={() => setDashboardFilter(filter)}
                                            className={`flex-1 sm:flex-none px-6 py-1.5 rounded-md text-base font-bold capitalize transition-all ${
                                                dashboardFilter === filter 
                                                    ? 'bg-white dark:bg-[#333] text-slate-800 dark:text-white shadow-sm' 
                                                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                                            }`}
                                        >
                                            {filter}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    onClick={loadAllRounds}
                                    disabled={roundsLoading}
                                    className="p-2 bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-200 dark:hover:bg-[#333] transition-colors disabled:opacity-50 flex items-center justify-center"
                                    title="Refresh rounds"
                                >
                                    <RefreshIcon className="w-5 h-5" />
                                </button>
                            </div>
                            {userIsOwner && (
                                <button 
                                    onClick={() => {
                                        setNewRoundId(nextRoundId); // Auto-set next round ID
                                        setShowCreateModal(true);
                                    }}
                                    className="w-full sm:w-auto bg-zama-primary hover:bg-sky-600 text-white px-4 py-2 rounded-lg text-base font-bold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-sky-200 dark:shadow-none"
                                >
                                    <PlusIcon className="w-4 h-4" /> Create Round
                                </button>
                            )}
                        </div>

                        {/* Rounds Grid */}
                        {roundsLoading ? (
                            <div className="text-center py-20 bg-white dark:bg-zama-dark-card rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                                <p className="text-slate-400">Loading rounds...</p>
                            </div>
                        ) : filteredRounds.length === 0 ? (
                            <div className="text-center py-20 bg-white dark:bg-zama-dark-card rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                                <p className="text-slate-400">No {dashboardFilter} rounds found.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {filteredRounds.map(round => (
                                    <RoundCard 
                                        key={round.id} 
                                        round={round} 
                                        onClick={() => setSelectedRoundId(round.id)} 
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* Portfolio Tab */}
                {activeTab === 'portfolio' && (
                    <div className="space-y-6 max-w-xl mx-auto pt-6">
                        {/* Balance Card */}
                        <div className="bg-white dark:bg-zama-dark-card p-6 rounded-2xl border border-slate-200 dark:border-zama-dark-border shadow-sm">
                            <div className="flex items-center gap-2 mb-4 text-slate-500 dark:text-slate-400 font-bold text-base uppercase">
                                <LockIcon className="w-4 h-4" /> Encrypted Balance
                            </div>
                            
                            <div className="flex items-center justify-between mb-4">
                        {decryptedBalance !== null ? (
                                    <span className="text-5xl font-bold text-emerald-500 tracking-tight">{formatEther(decryptedBalance.toString())} ETH</span>
                        ) : (
                                    <EncryptedBlob hash={balanceHandle?.toString() || null} size="lg" />
                                )}
                            </div>
                            
                            <button
                                onClick={handleDecryptBalance}
                                disabled={loading}
                                className="w-full bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 py-3 rounded-xl text-base font-bold flex items-center justify-center gap-2 hover:bg-slate-200 dark:hover:bg-[#333] transition-colors disabled:opacity-50"
                            >
                                {decryptedBalance !== null ? <RefreshIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                                {decryptedBalance !== null ? "Refresh Balance" : "Decrypt to View"}
                            </button>
                    </div>

                        {/* Withdraw Form */}
                        <div className="bg-white dark:bg-zama-dark-card p-6 rounded-2xl border border-slate-200 dark:border-zama-dark-border shadow-sm space-y-4">
                            <h3 className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-bold text-xl">
                                <ArrowRightLeftIcon className="w-5 h-5" /> Withdraw Assets
                            </h3>

                        {!withdrawRequestId ? (
                                <div className="flex gap-2">
                                <input
                                    type="number"
                                        placeholder="Amount to withdraw" 
                                    value={withdrawAmount}
                                        onChange={e => setWithdrawAmount(e.target.value)}
                                        className="flex-1 bg-slate-50 dark:bg-zama-dark-hover border-none rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-zama-primary dark:text-white"
                                />
                                <button
                                    onClick={handleRequestWithdraw}
                                    disabled={loading || !withdrawAmount}
                                        className="bg-zama-primary text-white font-bold px-6 py-3 rounded-xl hover:bg-sky-600 disabled:opacity-50 transition-colors"
                                    >
                                        Request
                                </button>
                                </div>
                            ) : (
                                <div className="bg-amber-50 dark:bg-amber-900/10 p-4 rounded-xl border border-amber-100 dark:border-amber-900/30">
                                    <div className="mb-3">
                                        <div className="font-bold text-amber-700 dark:text-amber-500">Request #{withdrawRequestId.toString()}</div>
                                    </div>
                                <button
                                    onClick={handleClaimWithdraw}
                                    disabled={loading}
                                        className="w-full text-sm bg-emerald-500 text-white px-4 py-2 rounded-lg font-bold hover:bg-emerald-600 shadow-sm transition-colors disabled:opacity-50"
                                    >
                                        Claim Now
                                </button>
                            </div>
                        )}
                        </div>
                    </div>
                )}
            </main>

            {/* Round Detail Modal */}
            {selectedRoundId !== null && selectedRoundInfo && (
                <RoundDetailModal
                    round={{
                        id: selectedRoundId,
                        prizePool: selectedRoundInfo.prizePool || "0",
                        isClosed: selectedRoundInfo.isClosed || false,
                        startTime: selectedRoundInfo.startTime || "0",
                        endTime: selectedRoundInfo.endTime || "0",
                        winningNumbers: winningNumbers,
                        winningNumbersEncrypted: selectedRoundInfo.winningNumbers || null
                    }}
                    onClose={() => {
                        setSelectedRoundId(null);
                        setSelectedRoundInfo(null);
                        setSelectedTicketInfo(null);
                        setWinningNumbers(null);
                        setMatches(null);
                        setPayout(null);
                        setMyTicketNumbers(null);
                    }}
                    ticket={ticketForCard}
                    onBuyTicket={handleBuyTicket}
                    onSettleTicket={handleSettle}
                    isOwner={userIsOwner}
                    onCloseRound={handleCloseRound}
                    loading={loading}
                    onDecryptNumbers={handleDecryptNumbers}
                    onDecryptWinningNumbers={handleDecryptWinningNumbers}
                    onDecryptMatches={handleDecryptMatches}
                    onDecryptPayout={handleDecryptPayout}
                    ticketPrice={constants?.ticketPrice || "0"}
                />
            )}

            {/* Create Round Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-[#191919] w-full max-w-md rounded-2xl shadow-2xl p-6 border border-slate-200 dark:border-zama-dark-border">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-xl font-bold text-slate-800 dark:text-white">Create New Round</h3>
                            <button onClick={() => {
                                setShowCreateModal(false);
                                setNewRoundId(nextRoundId); // Reset to auto ID when closing
                                setRoundStartTime("");
                                setRoundEndTime("");
                                setTimePreset('custom');
                            }}>
                                <XIcon className="w-5 h-5 text-slate-500" />
                            </button>
                        </div>
                        <div className="space-y-3">
                            <div className="space-y-1">
                                <label className="text-sm font-bold text-slate-500 uppercase">Round ID</label>
                                <input 
                                    type="number" 
                                    placeholder="Round ID" 
                                    value={newRoundId} 
                                    onChange={e => setNewRoundId(parseInt(e.target.value) || nextRoundId)} 
                                    className="w-full p-3 bg-slate-50 dark:bg-zama-dark-hover rounded-xl border-none outline-none dark:text-white" 
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-bold text-slate-500 uppercase">Time Preset</label>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleTimePresetChange('custom')}
                                        className={`flex-1 px-3 py-2 rounded-lg text-base font-bold transition-colors ${
                                            timePreset === 'custom'
                                                ? 'bg-zama-primary text-white'
                                                : 'bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#333]'
                                        }`}
                                    >
                                        Custom
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleTimePresetChange('daily')}
                                        className={`flex-1 px-3 py-2 rounded-lg text-base font-bold transition-colors ${
                                            timePreset === 'daily'
                                                ? 'bg-zama-primary text-white'
                                                : 'bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#333]'
                                        }`}
                                    >
                                        Daily
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleTimePresetChange('weekly')}
                                        className={`flex-1 px-3 py-2 rounded-lg text-base font-bold transition-colors ${
                                            timePreset === 'weekly'
                                                ? 'bg-zama-primary text-white'
                                                : 'bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#333]'
                                        }`}
                                    >
                                        Weekly
                                    </button>
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-sm font-bold text-slate-500 uppercase">Start Time</label>
                                <input 
                                    type="datetime-local" 
                                    value={roundStartTime} 
                                    onChange={e => {
                                        setRoundStartTime(e.target.value);
                                        setTimePreset('custom'); // Switch to custom when manually editing
                                    }} 
                                    className="w-full p-3 bg-slate-50 dark:bg-zama-dark-hover rounded-xl border-none outline-none dark:text-white" 
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-sm font-bold text-slate-500 uppercase">End Time</label>
                                <input 
                                    type="datetime-local" 
                                    value={roundEndTime} 
                                    onChange={e => {
                                        setRoundEndTime(e.target.value);
                                        setTimePreset('custom'); // Switch to custom when manually editing
                                    }} 
                                    className="w-full p-3 bg-slate-50 dark:bg-zama-dark-hover rounded-xl border-none outline-none dark:text-white" 
                                />
                            </div>
                            <button 
                                onClick={handleCreateRound} 
                                disabled={loading} 
                                className="w-full py-3 bg-emerald-500 text-white font-bold rounded-xl mt-4 disabled:opacity-50 transition-colors hover:bg-emerald-600"
                            >
                                {loading ? "Processing..." : "Confirm Create"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
