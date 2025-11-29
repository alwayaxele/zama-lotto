# Blind Jackpot

A fully encrypted lottery game built on FHEVM. Play securely with privacy-preserving blockchain technology. Numbers are encrypted end-to-end for complete anonymity.

A privacy-preserving lottery dApp built with Zama's **FHE (Fully Homomorphic Encryption)** technology on the **Sepolia** network.

The project consists of:
1. **Contracts**: A Hardhat project containing the FHE Smart Contract (`MiniLottery.sol`).
2. **Frontend**: A React (Vite) app to interact with the contract.

## 🎮 Features

### Lottery Game Mechanics
* **Buy Tickets**: Users can buy tickets with 3 encrypted numbers (0-9) using FHE.
* **Round Management**: 
  - Owner can create new rounds with custom start/end times
  - Owner can set start/end time for existing rounds
  - Default round duration: 24 hours
  - Time presets: Daily (00:00 - 23:59:59) and Weekly options
  - Rounds display in categories: Active, Upcoming, Ended
  - Rounds sorted by ID (newest first)
  - Expired rounds (past endTime but not closed) clearly marked for owner
* **Close Round**: Owner closes a round (only after endTime) and generates 3 winning numbers (encrypted, using FHE.randEuint8).
* **Settle Tickets**: Users settle their tickets after round closes to calculate matches and payout (all in FHE).
* **View Results**: 
  - Decrypt and view your ticket numbers (batch decrypt with single signature)
  - Decrypt and view winning numbers (publicly decryptable)
  - Decrypt matches count
  - Decrypt payout amount

### Prize Structure
* **3 Matches**: 50% of prize pool (per ticket)
* **2 Matches**: 30% of prize pool (per ticket)
* **1 Match**: 20% of prize pool (per ticket)
* **0 Matches**: 0 payout

### Privacy Features
* All ticket numbers are encrypted (euint8)
* Winning numbers are encrypted during generation
* Matches calculation done entirely in FHE
* Payout calculation done entirely in FHE
* Users can decrypt their own data with EIP-712 signatures
* Winning numbers are publicly decryptable after round closes

## 📦 Versions Used (Tested & Compatible)

### Backend (Contracts)
* **Hardhat**: `^2.19.0`
* **@fhevm/solidity**: `^0.9.1` (Supports Sepolia)
* **@fhevm/hardhat-plugin**: `^0.3.0-1`

### Frontend
* **React**: `^18.2.0`
* **Vite**: `^5.2.0`
* **Ethers**: `^6.11.1`
* **Tailwind CSS**: `^3.4.17` (Modern UI framework)
* **RainbowKit**: `^2.2.1` (Wallet connection UI)
* **Wagmi**: `^2.12.10` (Ethereum React Hooks)
* **Viem**: `^2.21.45` (TypeScript Ethereum interface)
* **Zama Relayer SDK**: `0.3.0-5` (Loaded via CDN, compatible with FHEVM 0.9)

## 🛠️ Setup Instructions

### 1. Contracts Setup

Navigate to the contracts directory:
```bash
cd contracts
npm install
```

Environment Configuration:
* Create a `.env` file (template provided).
* Fill in the `PRIVATE_KEY` of your deployer wallet (requires Sepolia ETH).

Compile contracts:
```bash
npx hardhat compile
```

Deploy to Sepolia:
```bash
npx hardhat run scripts/deploy.ts --network sepolia
```
*After successful deployment, update `frontend/src/abi/MiniLottery.json` with the new contract address.*

### 2. Frontend Setup

Navigate to the frontend directory:
```bash
cd ../frontend
npm install
```

Update contract address in `src/abi/MiniLottery.json`:
```json
{
  "address": "0xYourContractAddressHere"
}
```

Run the application:
```bash
npm run dev
```

Access `http://localhost:5173`, connect your Metamask wallet, and start playing!

## ✅ Completed Features

### Core Functionality
- [x] Buy tickets with encrypted numbers (0-9)
- [x] Owner can create new rounds with auto-calculated IDs
- [x] Owner can set round start/end times
- [x] Time presets (Daily, Weekly) for quick setup
- [x] Default round duration: 24 hours
- [x] Owner can close rounds (only after endTime)
- [x] Expired round handling (past endTime but not closed)
- [x] Users can settle tickets after round closes
- [x] FHE-based matches calculation
- [x] FHE-based payout calculation
- [x] Encrypted balance tracking
- [x] Withdraw functionality (2-step with public decrypt)
- [x] Round filtering and sorting

### UI/UX
- [x] Modern UI with Tailwind CSS
- [x] Dark mode (default) with light mode toggle
- [x] RainbowKit wallet connection integration
- [x] Responsive design
- [x] Display round information (prize pool, status, times)
- [x] Round filtering (Active, Upcoming, Ended tabs)
- [x] Round sorting (newest first by ID)
- [x] Round cards with visual status indicators
- [x] Round detail modal with full information
- [x] Buy ticket interface (number selector 0-9)
- [x] Display your ticket numbers (with decrypt button)
- [x] Display winning numbers (with decrypt button)
- [x] Display matches count (with decrypt button)
- [x] Display payout amount (with decrypt button)
- [x] Owner controls for round management (create, set time, close)
- [x] Portfolio tab for wallet balance and withdraw
- [x] Toast notifications (success, error, info, warning)
- [x] Error handling and loading states
- [x] Sepolia network restriction

### Technical Implementation
- [x] Random number generation using FHE.randEuint8(16) + mapping to [0,9]
- [x] Proper FHE authorization (FHE.allow + FHE.allowThis)
- [x] Public decryption for winning numbers (FHE.makePubliclyDecryptable)
- [x] Batch decryption (single signature for multiple handles)
- [x] Handle format compatibility fixes (0x prefix handling)
- [x] Proper decoding for euint8 (matches) and euint64 (payout)
- [x] Round time management with startTime/endTime
- [x] Expired round detection and handling
- [x] Auto-calculate next round ID when creating new rounds

## 🔧 Recent Updates

### Latest Changes
1. **UI Redesign**: Complete UI overhaul with Tailwind CSS
   - Modern, clean design with dark mode as default
   - Responsive layout for all screen sizes
   - Custom icons and visual indicators

2. **Wallet Integration**: Integrated RainbowKit for seamless wallet connection
   - Support for MetaMask, OKX, and other wallets
   - Clean connection UI
   - Automatic owner detection

3. **Round Management Improvements**:
   - Round filtering by status (Active, Upcoming, Ended)
   - Round sorting (newest first)
   - Expired round detection and visual indicators
   - Time presets (Daily, Weekly) for quick round creation
   - Auto-calculated round IDs

4. **User Experience**:
   - Toast notifications replace alert dialogs
   - Portfolio tab for wallet management
   - Improved error handling and user feedback
   - Number range changed from 1-10 to 0-9

5. **Technical Improvements**:
   - Key format compatibility fixes
   - Proper decoding for uint8 and uint64
   - Better error messages and validation
   - Batch decryption optimization

## 📝 Development Notes

### Important Implementation Details

* **Random Number Generation**: 
  - Uses `FHE.randEuint8(16)` (power-of-2 bound required)
  - Maps [0,15] to [0,9] using FHE.lt, FHE.sub, FHE.select
  - Result range: [0,9]

* **FHE Authorization**:
  - Must call `FHE.allow(value, user)` for user decryption
  - Must call `FHE.allowThis(value)` for contract usage
  - Authorization must be done on storage variables, not local variables

* **Handle Format**:
  - SDK may return keys with or without `0x` prefix
  - Always try multiple formats when accessing result objects
  - Log result structure for debugging

* **Decryption**:
  - Use `reencrypt` for user-decryptable handles (requires EIP-712 signature)
  - Use `publicDecrypt` for publicly decryptable handles (no signature needed)
  - Batch multiple handles with `reencryptMultiple` to save signatures

* **Auto-generated Deployments**: The frontend automatically reads the contract address from `src/abi/MiniLottery.json`.

* **FHEVM Context**: The frontend uses `FhevmProvider` to manage connection state and SDK initialization.

* **Checksum Addresses**: All addresses passed to the SDK are automatically normalized (checksummed) to avoid WASM errors.

## 🚧 TODO / Future Improvements

### Potential Enhancements
- [ ] Add round history/archive view
- [ ] Add statistics dashboard (total players, total tickets, etc.)
- [ ] Add round countdown timer
- [ ] Add notifications for round events
- [ ] Add ticket history per user
- [ ] Add rollover display for prize pools
- [ ] Optimize gas costs
- [ ] Add tests for contracts
- [ ] Add integration tests for frontend
- [ ] Add mobile app optimization
- [ ] Add multi-language support

## 🐛 Known Issues / Notes

* **Contract Address**: Remember to update `frontend/src/abi/MiniLottery.json` after each deployment
* **Network**: App only supports Sepolia testnet (Chain ID: 11155111)
* **Decryption**: May require contract to have latest code with proper FHE.allow/allowThis calls

## 📚 Resources

* [Zama FHEVM Documentation](https://docs.zama.ai/fhevm)
* [FHEVM Solidity Library](https://github.com/zama-ai/fhevm-solidity)
* [Zama Examples](https://github.com/zama-ai/zama-template)
