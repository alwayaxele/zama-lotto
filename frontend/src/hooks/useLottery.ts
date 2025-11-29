import { useState, useCallback } from "react";
import { BrowserProvider, Contract, hexlify } from "ethers";
import { getFheInstance, reencrypt, reencryptMultiple, publicDecrypt, publicDecryptMultiple } from "../utils/fhevm";
import { useFhevm } from "../components/FhevmProvider";
import MiniLotteryABI from "../abi/MiniLottery.json";

const CONTRACT_ADDRESS = MiniLotteryABI.address;
const ABI = MiniLotteryABI.abi;

type Handle = bigint | null;

export const useLottery = () => {
    const { isInitialized, account } = useFhevm();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Buy ticket with 3 encrypted numbers (0-9)
    const buyTicket = useCallback(async (roundId: number, numbers: [number, number, number]) => {
        if (!window.ethereum || !account || !isInitialized) {
            setError("Wallet not connected or FHEVM not initialized");
            return false;
        }

        // Validate numbers
        for (const num of numbers) {
            if (num < 0 || num > 9) {
                setError("Numbers must be between 0 and 9");
                return false;
            }
        }

        setLoading(true);
        setError(null);

        try {
            const instance = getFheInstance();
            if (!instance) throw new Error("FHE instance not initialized");

            const provider = new BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const contract = new Contract(CONTRACT_ADDRESS, ABI, signer);

            // Encrypt 3 numbers
            const input = instance.createEncryptedInput(CONTRACT_ADDRESS, account);
            input.add8(numbers[0]);
            input.add8(numbers[1]);
            input.add8(numbers[2]);
            const { handles, inputProof } = await input.encrypt();

            // Convert handles to hex strings (handles can be Uint8Array, string, or bigint)
            const encryptedTicket = handles.map((h: any) => {
                if (typeof h === 'string') {
                    return h.startsWith('0x') ? h : '0x' + h;
                } else {
                    // Uint8Array or bigint → use hexlify
                    return hexlify(h);
                }
            });

            // Convert inputProof to hex if needed
            const attestationBytes = typeof inputProof === 'string' 
                ? (inputProof.startsWith('0x') ? inputProof : '0x' + inputProof)
                : hexlify(inputProof);

            const ticketPrice = await contract.TICKET_PRICE();
            const tx = await contract.buyTicket(roundId, encryptedTicket, attestationBytes, {
                value: ticketPrice
            });

            await tx.wait();
            return true;
        } catch (err: any) {
            console.error("Error buying ticket:", err);
            setError(err.message || "Failed to buy ticket");
            return false;
        } finally {
            setLoading(false);
        }
    }, [account, isInitialized]);

    // Settle ticket after round closed
    const settle = useCallback(async (roundId: number) => {
        if (!window.ethereum || !account || !isInitialized) {
            setError("Wallet not connected or FHEVM not initialized");
            return false;
        }

        setLoading(true);
        setError(null);

        try {
            const provider = new BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const contract = new Contract(CONTRACT_ADDRESS, ABI, signer);

            const tx = await contract.settle(roundId);
            await tx.wait();
            return true;
        } catch (err: any) {
            console.error("Error settling ticket:", err);
            setError(err.message || "Failed to settle ticket");
            return false;
        } finally {
            setLoading(false);
        }
    }, [account, isInitialized]);

    // Get encrypted balance handle
    const getEncryptedBalance = useCallback(async (): Promise<Handle> => {
        if (!window.ethereum || !account) return null;
        try {
            const provider = new BrowserProvider(window.ethereum);
            const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);
            const handle = await contract.getEncryptedBalance(account);
            return handle;
        } catch (err: any) {
            console.error("Error getting encrypted balance:", err);
            setError(err.message);
            return null;
        }
    }, [account]);

    // Decrypt balance
    const decryptBalance = useCallback(async (handle: Handle): Promise<number | null> => {
        if (!handle || !account || !isInitialized) return null;
        try {
            const value = await reencrypt(handle, CONTRACT_ADDRESS, account);
            return Number(value);
        } catch (err: any) {
            console.error("Error decrypting balance:", err);
            setError(err.message);
            return null;
        }
    }, [account, isInitialized]);

    // Decrypt winning numbers (array of 3 handles) - decrypt all at once with one call
    const decryptWinningNumbers = useCallback(async (handles: bigint[]): Promise<number[] | null> => {
        if (!handles || handles.length !== 3 || !account || !isInitialized) {
            console.warn("decryptWinningNumbers: Invalid inputs", { handles, account, isInitialized });
            return null;
        }
        
        try {
            // Convert handles to bigint array
            const validHandles: (bigint | string)[] = [];
            for (const handle of handles) {
                if (handle) {
                    validHandles.push(handle);
                } else {
                    console.warn("decryptWinningNumbers: Invalid handle", handle);
                    return null;
                }
            }
            
            // Convert to bigint array for publicDecrypt
            const bigintHandles = validHandles.map(h => BigInt(h));
            
            // Try publicDecryptMultiple first (if makePubliclyDecryptable was called)
            try {
                const abiEncodedArray = await publicDecryptMultiple(bigintHandles, CONTRACT_ADDRESS);
                
                // Decode uint8 from each abiEncodedClearValues
                const numbers = abiEncodedArray.map((abiEncoded: string) => {
                    // abiEncodedClearValues is hex string like "0x0000000000000005" for uint64
                    // For uint8, we need to take the last 2 hex chars (1 byte)
                    const hexStr = abiEncoded.startsWith('0x') ? abiEncoded.slice(2) : abiEncoded;
                    // Take last 2 hex chars for uint8
                    const uint8Hex = hexStr.slice(-2);
                    const value = parseInt(uint8Hex, 16);
                    return isNaN(value) ? 0 : value;
                });
                
                return numbers;
            } catch (publicDecryptErr: any) {
                // If publicDecrypt fails, try reencryptMultiple (might work for owner or if allow was called)
                console.warn("publicDecryptMultiple failed, trying reencryptMultiple:", publicDecryptErr.message);
                const values = await reencryptMultiple(validHandles, CONTRACT_ADDRESS, account);
                
                const numbers = values.map((v: any) => {
                    const num = Number(v);
                    return isNaN(num) ? 0 : num;
                });
                
                return numbers;
            }
        } catch (err: any) {
            console.error("decryptWinningNumbers: Error:", err);
            const errorMsg = err.message || "Failed to decrypt winning numbers";
            setError(errorMsg);
            return null;
        }
    }, [account, isInitialized]);

    // Decrypt matches count (euint8 - 1 byte)
    const decryptMatches = useCallback(async (handle: Handle): Promise<number | null> => {
        if (!handle || !account || !isInitialized) {
            console.warn("decryptMatches: Invalid inputs", { handle, account, isInitialized });
            return null;
        }
        try {
            console.log("decryptMatches: Attempting to decrypt handle:", handle, "for contract:", CONTRACT_ADDRESS);
            const value = await reencrypt(handle, CONTRACT_ADDRESS, account);
            
            // Handle different return types from reencrypt
            let numValue: number;
            if (typeof value === 'bigint') {
                numValue = Number(value);
            } else if (typeof value === 'string') {
                // If it's a hex string (abiEncodedClearValues for uint8)
                if (value.startsWith('0x') || /^[0-9a-fA-F]+$/.test(value)) {
                    const cleanHex = value.startsWith('0x') ? value.slice(2) : value;
                    // For uint8, take last 2 hex chars (1 byte)
                    const padded = cleanHex.padStart(64, '0');
                    const uint8Hex = padded.slice(-2);
                    numValue = parseInt(uint8Hex, 16);
                } else {
                    numValue = Number(value);
                }
            } else {
                numValue = Number(value);
            }
            
            if (isNaN(numValue)) {
                console.warn("decryptMatches: Decoded value is NaN. Raw value:", value, "Type:", typeof value);
                return null;
            }
            
            console.log("decryptMatches: Successfully decrypted:", numValue);
            return numValue;
        } catch (err: any) {
            console.error("Error decrypting matches:", err);
            // Check if error is about authorization
            if (err.message && err.message.includes("not authorized")) {
                setError("Matches not available. Please ensure ticket is settled and you are the ticket owner.");
            } else {
                setError(err.message || "Failed to decrypt matches");
            }
            return null;
        }
    }, [account, isInitialized]);

    // Decrypt payout amount (euint64 - 8 bytes)
    const decryptPayout = useCallback(async (handle: Handle): Promise<number | null> => {
        if (!handle || !account || !isInitialized) {
            console.warn("decryptPayout: Invalid inputs", { handle, account, isInitialized });
            return null;
        }
        try {
            console.log("decryptPayout: Attempting to decrypt handle:", handle, "for contract:", CONTRACT_ADDRESS);
            const value = await reencrypt(handle, CONTRACT_ADDRESS, account);
            
            // Handle different return types from reencrypt
            let numValue: number;
            if (typeof value === 'bigint') {
                numValue = Number(value);
            } else if (typeof value === 'string') {
                // If it's a hex string (abiEncodedClearValues for uint64)
                if (value.startsWith('0x') || /^[0-9a-fA-F]+$/.test(value)) {
                    const cleanHex = value.startsWith('0x') ? value.slice(2) : value;
                    // For uint64, take last 16 hex chars (8 bytes)
                    const padded = cleanHex.padStart(64, '0');
                    const uint64Hex = padded.slice(-16);
                    numValue = Number(BigInt('0x' + uint64Hex));
                } else {
                    numValue = Number(value);
                }
            } else {
                numValue = Number(value);
            }
            
            if (isNaN(numValue)) {
                console.warn("decryptPayout: Decoded value is NaN. Raw value:", value, "Type:", typeof value);
                return null;
            }
            
            console.log("decryptPayout: Successfully decrypted:", numValue);
            return numValue;
        } catch (err: any) {
            console.error("Error decrypting payout:", err);
            // Check if error is about authorization
            if (err.message && err.message.includes("not authorized")) {
                setError("Payout not available. Please ensure ticket is settled and you are the ticket owner.");
            } else {
                setError(err.message || "Failed to decrypt payout");
            }
            return null;
        }
    }, [account, isInitialized]);

    // Decrypt ticket numbers (array of 3 handles) - decrypt all at once with one signature
    const decryptTicketNumbers = useCallback(async (roundId: number): Promise<number[] | null> => {
        if (!window.ethereum || !account || !isInitialized) return null;
        try {
            const provider = new BrowserProvider(window.ethereum);
            const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);
            const ticketHandles = await contract.getEncryptedTicket(roundId, account);
            
            // Filter out null handles and keep as-is (can be string or bigint)
            const validHandles: (bigint | string)[] = [];
            for (const handle of ticketHandles) {
                if (handle) {
                    validHandles.push(handle);
                } else {
                    return null;
                }
            }
            
            // Decrypt all handles at once with one signature
            const values = await reencryptMultiple(validHandles, CONTRACT_ADDRESS, account);
            
            // Convert values to numbers, handling different formats
            return values.map((v: any) => {
                if (v === null || v === undefined) {
                    return NaN;
                }
                // Handle bigint, string, or number
                if (typeof v === 'bigint') {
                    return Number(v);
                }
                if (typeof v === 'string') {
                    const num = Number(v);
                    return isNaN(num) ? NaN : num;
                }
                const num = Number(v);
                return isNaN(num) ? NaN : num;
            });
        } catch (err: any) {
            console.error("Error decrypting ticket numbers:", err);
            setError(err.message);
            return null;
        }
    }, [account, isInitialized]);

    // Get round info
    const getRoundInfo = useCallback(async (roundId: number) => {
        if (!window.ethereum) return null;
        try {
            const provider = new BrowserProvider(window.ethereum);
            const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);

            const [prizePool, isClosed, winningNumbers, startTime, endTime] = await Promise.all([
                contract.getRoundPrizePool(roundId),
                contract.isRoundClosed(roundId),
                contract.getEncryptedWinningNumbers(roundId),
                contract.getRoundStartTime(roundId),
                contract.getRoundEndTime(roundId)
            ]);

            return {
                prizePool: prizePool.toString(),
                isClosed,
                winningNumbers: winningNumbers, // Array of 3 handles
                startTime: startTime.toString(),
                endTime: endTime.toString()
            };
        } catch (err: any) {
            console.error("Error getting round info:", err);
            setError(err.message);
            return null;
        }
    }, []);

    // Get all rounds by scanning from round 1 to maxRoundId
    const getAllRounds = useCallback(async (maxRoundId: number = 50): Promise<any[]> => {
        if (!window.ethereum) return [];
        try {
            const provider = new BrowserProvider(window.ethereum);
            const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);

            const rounds: any[] = [];
            let consecutiveEmpty = 0; // Count consecutive empty rounds
            
            // Scan rounds from 1 to maxRoundId
            for (let roundId = 1; roundId <= maxRoundId; roundId++) {
                try {
                    const [prizePool, isClosed, startTime, endTime] = await Promise.all([
                        contract.getRoundPrizePool(roundId).catch(() => null),
                        contract.isRoundClosed(roundId).catch(() => null),
                        contract.getRoundStartTime(roundId).catch(() => null),
                        contract.getRoundEndTime(roundId).catch(() => null)
                    ]);

                    // Check if round exists:
                    // - Round exists if startTime > 0 OR if there's a prize pool OR if it's closed
                    const hasStartTime = startTime && BigInt(startTime.toString()) > 0n;
                    const hasPrizePool = prizePool && BigInt(prizePool.toString()) > 0n;
                    const isClosedValue = isClosed === true;
                    
                    // Skip if round doesn't exist (no startTime, no prizePool, not closed)
                    if (!hasStartTime && !hasPrizePool && !isClosedValue) {
                        consecutiveEmpty++;
                        // If we hit 5 consecutive empty rounds, stop scanning (no more rounds exist)
                        if (consecutiveEmpty >= 5) {
                            break;
                        }
                        continue;
                    }

                    // Round exists, reset consecutive empty counter
                    consecutiveEmpty = 0;

                    rounds.push({
                        id: roundId,
                        prizePool: prizePool ? prizePool.toString() : "0",
                        isClosed: isClosed === true,
                        startTime: startTime ? startTime.toString() : "0",
                        endTime: endTime ? endTime.toString() : "0"
                    });
                } catch (err) {
                    // Round doesn't exist or error, count as empty
                    consecutiveEmpty++;
                    if (consecutiveEmpty >= 5) {
                        break;
                    }
                    continue;
                }
            }

            return rounds;
        } catch (err: any) {
            console.error("Error getting all rounds:", err);
            return [];
        }
    }, []);

    // Get ticket info
    const getTicketInfo = useCallback(async (roundId: number) => {
        if (!window.ethereum || !account) return null;
        try {
            const provider = new BrowserProvider(window.ethereum);
            const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);

            const [ticketInfo, matchesHandle, payoutHandle] = await Promise.all([
                contract.getTicketInfo(roundId, account),
                contract.getEncryptedMatches(roundId, account),
                contract.getEncryptedPayout(roundId, account)
            ]);

            // Log handles for debugging
            console.log("getTicketInfo: matchesHandle:", matchesHandle, "payoutHandle:", payoutHandle);

            return {
                exists: ticketInfo.exists,
                settled: ticketInfo.settled,
                matchesHandle: matchesHandle || null,
                payoutHandle: payoutHandle || null
            };
        } catch (err: any) {
            console.error("Error getting ticket info:", err);
            setError(err.message);
            return null;
        }
    }, [account]);

    // Request withdraw (step 1)
    const requestWithdraw = useCallback(async (amount: number) => {
        if (!window.ethereum || !account || !isInitialized) {
            setError("Wallet not connected or FHEVM not initialized");
            return null;
        }

        setLoading(true);
        setError(null);

        try {
            const instance = getFheInstance();
            if (!instance) throw new Error("FHE instance not initialized");

            const provider = new BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const contract = new Contract(CONTRACT_ADDRESS, ABI, signer);

            // Encrypt withdraw amount
            const input = instance.createEncryptedInput(CONTRACT_ADDRESS, account);
            input.add64(amount);
            const { handles, inputProof } = await input.encrypt();

            const encryptedAmount = typeof handles[0] === 'string'
                ? (handles[0].startsWith('0x') ? handles[0] : '0x' + handles[0])
                : hexlify(handles[0]);

            const inputProofBytes = typeof inputProof === 'string'
                ? (inputProof.startsWith('0x') ? inputProof : '0x' + inputProof)
                : hexlify(inputProof);

            // Listen for WithdrawRequested event
            const eventFilter = contract.filters.WithdrawRequested(null, account);
            let requestId: bigint | null = null;

            const eventPromise = new Promise<bigint>((resolve, reject) => {
                const timeout = setTimeout(() => {
                    contract.removeAllListeners(eventFilter);
                    reject(new Error('WithdrawRequested event timeout'));
                }, 60000); // 1 minute timeout

                const handler = (reqId: bigint, user: string) => {
                    if (user.toLowerCase() === account?.toLowerCase()) {
                        clearTimeout(timeout);
                        contract.removeAllListeners(eventFilter);
                        resolve(reqId);
                    }
                };

                contract.on(eventFilter, handler);
            });

            // Call requestWithdraw
            const tx = await contract.requestWithdraw(encryptedAmount, inputProofBytes);
            const receipt = await tx.wait();

            // Wait for event
            requestId = await eventPromise;

            // Get handle from event logs
            const event = receipt.logs.find((log: any) => {
                try {
                    const parsed = contract.interface.parseLog(log);
                    return parsed && parsed.name === 'WithdrawRequested';
                } catch {
                    return false;
                }
            });

            if (!event) {
                throw new Error('WithdrawRequested event not found');
            }

            const parsed = contract.interface.parseLog(event);
            const handle = parsed?.args[2]; // handle is the 3rd argument

            return { requestId, handle };
        } catch (err: any) {
            console.error("Error requesting withdraw:", err);
            setError(err.message || "Failed to request withdraw");
            return null;
        } finally {
            setLoading(false);
        }
    }, [account, isInitialized]);

    // Claim withdraw (step 2)
    const claimWithdraw = useCallback(async (requestId: bigint, handle: bigint) => {
        if (!window.ethereum || !account || !isInitialized) {
            setError("Wallet not connected or FHEVM not initialized");
            return false;
        }

        setLoading(true);
        setError(null);

        try {
            const instance = getFheInstance();
            if (!instance) throw new Error("FHE instance not initialized");

            const provider = new BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const contract = new Contract(CONTRACT_ADDRESS, ABI, signer);

            // Public decrypt to get decryption proof
            const { abiEncodedClearValues, decryptionProof } = await publicDecrypt(
                [handle],
                CONTRACT_ADDRESS
            );

            // Decode cleartext amount (uint64)
            const decryptedAmount = BigInt(abiEncodedClearValues);

            // Claim withdraw
            const tx = await contract.claimWithdraw(requestId, decryptedAmount, decryptionProof);
            await tx.wait();

            return true;
        } catch (err: any) {
            console.error("Error claiming withdraw:", err);
            setError(err.message || "Failed to claim withdraw");
            return false;
        } finally {
            setLoading(false);
        }
    }, [account, isInitialized]);

    // Get constants
    const getConstants = useCallback(async () => {
        if (!window.ethereum) return null;
        try {
            const provider = new BrowserProvider(window.ethereum);
            const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);

            const [ticketPrice, prizeOne, prizeTwo, prizeThree] = await Promise.all([
                contract.TICKET_PRICE(),
                contract.PRIZE_ONE_FIXED(),
                contract.PRIZE_TWO_FIXED(),
                contract.PRIZE_THREE_FIXED()
            ]);

            return {
                ticketPrice: ticketPrice.toString(),
                prizeOne: prizeOne.toString(),
                prizeTwo: prizeTwo.toString(),
                prizeThree: prizeThree.toString()
            };
        } catch (err: any) {
            console.error("Error getting constants:", err);
            return null;
        }
    }, []);

    // Check if user is owner (for admin functions)
    const isOwner = useCallback(async (): Promise<boolean> => {
        if (!window.ethereum || !account) return false;
        try {
            const provider = new BrowserProvider(window.ethereum);
            const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);
            const owner = await contract.owner();
            return owner.toLowerCase() === account.toLowerCase();
        } catch (err: any) {
            console.error("Error checking owner:", err);
            return false;
        }
    }, [account]);

    // Close round (only owner)
    const closeRound = useCallback(async (roundId: number) => {
        if (!window.ethereum || !account || !isInitialized) {
            setError("Wallet not connected or FHEVM not initialized");
            return false;
        }

        setLoading(true);
        setError(null);

        try {
            const provider = new BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const contract = new Contract(CONTRACT_ADDRESS, ABI, signer);

            // Check chain ID - App only supports Sepolia (11155111)
            const network = await provider.getNetwork();
            const SEPOLIA_CHAIN_ID = 11155111;
            if (Number(network.chainId) !== SEPOLIA_CHAIN_ID) {
                setError(`Unsupported network. Chain ID: ${network.chainId}. Please switch to Sepolia testnet (Chain ID: ${SEPOLIA_CHAIN_ID})`);
                return false;
            }

            // Check if user is owner
            const owner = await contract.owner();
            if (owner.toLowerCase() !== account.toLowerCase()) {
                setError("Only owner can close rounds");
                return false;
            }

            // Check if round is already closed
            const isClosed = await contract.isRoundClosed(roundId);
            if (isClosed) {
                setError(`Round ${roundId} is already closed`);
                return false;
            }

            const tx = await contract.closeRound(roundId);
            await tx.wait();
            return true;
        } catch (err: any) {
            console.error("Error closing round:", err);
            console.error("Error details:", {
                data: err.data,
                reason: err.reason,
                code: err.code,
                message: err.message,
                transaction: err.transaction
            });
            
            // Try to decode error if we have the contract interface
            let errorMessage = "Failed to close round";
            
            if (err.data) {
                const errorData = err.data;
                console.error("Error data (hex):", errorData);
                
                // Try to decode using contract interface
                try {
                    const provider = new BrowserProvider(window.ethereum);
                    const contract = new Contract(CONTRACT_ADDRESS, ABI, provider);
                    const decodedError = contract.interface.parseError(errorData);
                    if (decodedError) {
                        errorMessage = `Contract error: ${decodedError.name}(${decodedError.args.join(", ")})`;
                    }
                } catch (decodeErr) {
                    // If decoding fails, use raw error data
                    if (errorData && errorData.length >= 10) {
                        errorMessage = `Contract reverted with error code: ${errorData.slice(0, 10)}. Full error data: ${errorData}`;
                    }
                }
            }
            
            // Fallback to reason or message
            if (errorMessage === "Failed to close round") {
                if (err.reason) {
                    errorMessage = err.reason;
                } else if (err.message) {
                    errorMessage = err.message;
                }
            }
            
            setError(errorMessage);
            return false;
        } finally {
            setLoading(false);
        }
    }, [account, isInitialized]);

    // Create new round (only owner)
    const createRound = useCallback(async (roundId: number, startTime: number, endTime: number) => {
        if (!window.ethereum || !account || !isInitialized) {
            setError("Wallet not connected or FHEVM not initialized");
            return false;
        }

        setLoading(true);
        setError(null);

        try {
            const provider = new BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const contract = new Contract(CONTRACT_ADDRESS, ABI, signer);

            // Check chain ID - App only supports Sepolia (11155111)
            const network = await provider.getNetwork();
            const SEPOLIA_CHAIN_ID = 11155111;
            if (Number(network.chainId) !== SEPOLIA_CHAIN_ID) {
                setError(`Unsupported network. Chain ID: ${network.chainId}. Please switch to Sepolia testnet (Chain ID: ${SEPOLIA_CHAIN_ID})`);
                return false;
            }

            // Check if user is owner
            const owner = await contract.owner();
            if (owner.toLowerCase() !== account.toLowerCase()) {
                setError("Only owner can create rounds");
                return false;
            }

            const tx = await contract.createRound(roundId, startTime, endTime);
            await tx.wait();
            return true;
        } catch (err: any) {
            console.error("Error creating round:", err);
            setError(err.message || "Failed to create round");
            return false;
        } finally {
            setLoading(false);
        }
    }, [account, isInitialized]);

    // Set round time (only owner)
    const setRoundTime = useCallback(async (roundId: number, startTime: number, endTime: number) => {
        if (!window.ethereum || !account || !isInitialized) {
            setError("Wallet not connected or FHEVM not initialized");
            return false;
        }

        setLoading(true);
        setError(null);

        try {
            const provider = new BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const contract = new Contract(CONTRACT_ADDRESS, ABI, signer);

            // Check chain ID - App only supports Sepolia (11155111)
            const network = await provider.getNetwork();
            const SEPOLIA_CHAIN_ID = 11155111;
            if (Number(network.chainId) !== SEPOLIA_CHAIN_ID) {
                setError(`Unsupported network. Chain ID: ${network.chainId}. Please switch to Sepolia testnet (Chain ID: ${SEPOLIA_CHAIN_ID})`);
                return false;
            }

            // Check if user is owner
            const owner = await contract.owner();
            if (owner.toLowerCase() !== account.toLowerCase()) {
                setError("Only owner can set round time");
                return false;
            }

            const tx = await contract.setRoundTime(roundId, startTime, endTime);
            await tx.wait();
            return true;
        } catch (err: any) {
            console.error("Error setting round time:", err);
            setError(err.message || "Failed to set round time");
            return false;
        } finally {
            setLoading(false);
        }
    }, [account, isInitialized]);

    return {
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
        setRoundTime,
        contractAddress: CONTRACT_ADDRESS
    };
};

