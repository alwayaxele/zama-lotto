import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { useAccount } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { initializeFheInstance } from '../utils/fhevm';

interface FhevmContextType {
    isInitialized: boolean;
    error: string | null;
    connect: () => Promise<void>;
    account: string | null;
}

const FhevmContext = createContext<FhevmContextType>({
    isInitialized: false,
    error: null,
    connect: async () => { },
    account: null,
});

export const useFhevm = () => useContext(FhevmContext);

export const FhevmProvider = ({ children }: { children: ReactNode }) => {
    const { address, isConnected } = useAccount();
    const { openConnectModal } = useConnectModal();
    const [isInitialized, setIsInitialized] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Initialize FHEVM when wallet is connected
    useEffect(() => {
        if (isConnected && address && window.ethereum) {
            const init = async () => {
                try {
                    setError(null);
                    await initializeFheInstance();
                    setIsInitialized(true);
                } catch (err: any) {
                    console.error("FHEVM init error:", err);
                    setError(err.message || "Failed to initialize FHEVM");
                    setIsInitialized(false);
                }
            };
            init();
        } else {
            setIsInitialized(false);
        }
    }, [isConnected, address]);

    const connect = async () => {
        if (!isConnected) {
            if (openConnectModal) {
                openConnectModal();
            } else {
                setError("Please connect your wallet");
            }
        }
    };

    return (
        <FhevmContext.Provider value={{ 
            isInitialized, 
            error, 
            connect, 
            account: address || null 
        }}>
            {children}
        </FhevmContext.Provider>
    );
};
