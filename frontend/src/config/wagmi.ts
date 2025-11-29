import { getDefaultWallets } from '@rainbow-me/rainbowkit';
import { createConfig, http } from 'wagmi';
import { sepolia } from 'wagmi/chains';

// Only use popular EVM wallets (MetaMask, Coinbase Wallet, etc)
// Using temporary projectId (required by RainbowKit) but WalletConnect will not be displayed
const { connectors } = getDefaultWallets({
  appName: 'Blind Jackpot',
  projectId: '00000000000000000000000000000000', // Dummy projectId - not using WalletConnect
});

export const config = createConfig({
  chains: [sepolia],
  connectors,
  transports: {
    [sepolia.id]: http(),
  },
});
