// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    FHE,
    ebool,
    euint8,
    euint64,
    externalEuint8,
    externalEuint64
} from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title MiniLottery - Xổ số mini với FHEVM + prize pool + 2-step withdraw
contract MiniLottery is ZamaEthereumConfig {
    // =========================
    // =====   EVENTS     ======
    // =========================
    event TicketBought(uint256 indexed roundId, address indexed player, uint256 amount);
    event RoundClosed(uint256 indexed roundId);
    event TicketSettled(uint256 indexed roundId, address indexed player);
    event WithdrawRequested(uint256 indexed requestId, address indexed user, bytes32 handle);
    event Withdrawn(address indexed user, uint256 amount);
    event OwnerFeeWithdrawn(uint256 amount);

    // =========================
    // ===== CONSTANTS   =======
    // =========================

    // 1 vé = 0.001 ETH
    uint256 public constant TICKET_PRICE = 0.001 ether;

    // 90% tiền vé vào prize pool, 10% fee owner
    uint256 public constant PRIZE_PERCENTAGE = 90; // %
    uint256 public constant OWNER_FEE_PERCENTAGE = 10; // %

    // Round duration: 24 hours (86400 seconds)
    // Mặc định: nếu không set endTime, round sẽ kéo dài 24h từ startTime
    uint256 public constant ROUND_DURATION = 24 hours;

    // Phân bổ nội bộ trong 90% pool (per-ticket economics)
    // Tổng = 100% của phần prize (tức 90% vé)
    uint256 public constant PRIZE_THREE_PERCENT = 50; // 50% của 90% → 45% vé
    uint256 public constant PRIZE_TWO_PERCENT   = 30; // 30% của 90% → 27% vé
    uint256 public constant PRIZE_ONE_PERCENT   = 20; // 20% của 90% → 18% vé

    // Tính sẵn payout cố định per vé (theo tiền ETH, vẫn an toàn < tổng pool)
    // unitPool = TICKET_PRICE * 90% ; từ đó chia 50/30/20
    uint64 public constant PRIZE_THREE_FIXED =
        uint64((TICKET_PRICE * PRIZE_PERCENTAGE * PRIZE_THREE_PERCENT) / 100 / 100);
    uint64 public constant PRIZE_TWO_FIXED =
        uint64((TICKET_PRICE * PRIZE_PERCENTAGE * PRIZE_TWO_PERCENT) / 100 / 100);
    uint64 public constant PRIZE_ONE_FIXED =
        uint64((TICKET_PRICE * PRIZE_PERCENTAGE * PRIZE_ONE_PERCENT) / 100 / 100);

    // =========================
    // ======  STORAGE   =======
    // =========================
    address public owner;

    struct Round {
        bool drawn;
        euint8[3] winningNumbers; // encrypted 3 số trúng
        uint256 prizePool;        // tổng 90% tiền vé (có rollover)
        uint256 startTime;        // thời gian bắt đầu round (block.timestamp khi mua vé đầu tiên)
        uint256 endTime;          // thời gian kết thúc round (startTime + ROUND_DURATION)
    }

    struct Ticket {
        euint8[3] numbers; // encrypted 3 số dự đoán
        bool exists;
        bool settled;
        euint8 matches;    // encrypted match count (0–3)
        euint64 payout;    // encrypted payout (wei)
    }

    mapping(uint256 => Round) private rounds;
    mapping(uint256 => mapping(address => Ticket)) private tickets;

    // encrypted balances (tiền user được claim, dạng euint64)
    mapping(address => euint64) private encryptedBalances;
    mapping(address => bool) private balanceInitialized;

    uint256 private ownerFeeAccumulated; // 10% fee
    uint256 private lastClosedRoundId;   // để rollover pool

    // =========================
    // ===== WITHDRAW STATE ====
    // =========================
    struct WithdrawRequest {
        address user;
        bytes32 amountHandle; // handle của effectiveAmount
        bool exists;
    }

    mapping(uint256 => WithdrawRequest) private withdrawRequests;
    uint256 private nextWithdrawRequestId;

    // =========================
    // ======  MODIFIERS  ======
    // =========================
    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    constructor() {
        owner = msg.sender;
        // ZamaEthereumConfig constructor sẽ tự set FHEVM config
    }

    // =========================
    // ======= BUY TICKET ======
    // =========================

    /// @notice Mua vé cho roundId với 3 số (1–10) đã encrypt bằng Relayer SDK
    function buyTicket(
        uint256 roundId,
        externalEuint8[3] calldata encTicket,
        bytes calldata attestation
    ) external payable {
        require(msg.value == TICKET_PRICE, "Incorrect ticket price");

        Round storage r = rounds[roundId];
        require(!r.drawn, "Round closed");
        require(block.timestamp < r.endTime || r.endTime == 0, "Round ended");

        Ticket storage t = tickets[roundId][msg.sender];
        require(!t.exists, "Already bought");

        // Set startTime và endTime khi mua vé đầu tiên (nếu chưa set)
        if (r.startTime == 0) {
            r.startTime = block.timestamp;
            r.endTime = block.timestamp + ROUND_DURATION;
        }

        // 90% vào prizePool, 10% fee owner
        uint256 prizeAmount = (msg.value * PRIZE_PERCENTAGE) / 100;
        uint256 feeAmount = msg.value - prizeAmount;

        r.prizePool += prizeAmount;
        ownerFeeAccumulated += feeAmount;

        t.exists = true;

        // Convert 3 externalEuint8 → euint8
        for (uint256 i = 0; i < 3; i++) {
            euint8 num = FHE.fromExternal(encTicket[i], attestation);

            t.numbers[i] = num;

            // cho user decrypt số của họ nếu muốn
            FHE.allow(num, msg.sender);
            // cho contract dùng trong logic FHE (matches, payout)
            FHE.allowThis(num);
        }

        emit TicketBought(roundId, msg.sender, msg.value);
    }

    // =========================
    // ===== CLOSE ROUND  ======
    // =========================

    /// @notice Owner kết thúc round, random 3 số trúng encrypted
    /// Đồng thời tự động rollover prizePool của round trước (nếu còn dư)
    /// Có thể close sớm hoặc sau khi hết thời gian
    function closeRound(uint256 roundId) external onlyOwner {
        Round storage r = rounds[roundId];
        require(!r.drawn, "Already closed");
        // Cho phép close sớm hoặc sau khi hết thời gian
        // require(block.timestamp >= r.endTime || r.endTime == 0, "Round not ended yet");

        // Rollover prizePool của round trước (nếu có)
        if (lastClosedRoundId > 0 && lastClosedRoundId < roundId) {
            Round storage prevRound = rounds[lastClosedRoundId];
            if (prevRound.drawn && prevRound.prizePool > 0) {
                r.prizePool += prevRound.prizePool;
                prevRound.prizePool = 0;
            }
        }

        _drawRound(roundId);

        r.drawn = true;
        lastClosedRoundId = roundId;

        emit RoundClosed(roundId);
    }

    /// @dev Random encrypted winning numbers 0–9 bằng FHE.randEuint8(16) + mapping
    function _drawRound(uint256 roundId) internal {
        Round storage r = rounds[roundId];

        for (uint256 i = 0; i < 3; i++) {
            // Random [0,15] với power-of-2 bound
            euint8 rand16 = FHE.randEuint8(16);
            
            // Map [0,15] về [0,9] bằng cách:
            // - Nếu rand16 < 10: giữ nguyên
            // - Nếu rand16 >= 10: trừ 6 để được [0,9]
            euint8 ten = FHE.asEuint8(10);
            ebool isLessThan10 = FHE.lt(rand16, ten);
            euint8 six = FHE.asEuint8(6);
            euint8 val = FHE.select(isLessThan10, rand16, FHE.sub(rand16, six));

            r.winningNumbers[i] = val;

            // contract sẽ dùng để so sánh trong settle
            FHE.allowThis(val);

            // Allow owner to decrypt (useful if contract not yet redeployed with makePubliclyDecryptable)
            FHE.allow(val, owner);

            // Make publicly decryptable để user có thể xem kết quả
            FHE.makePubliclyDecryptable(val);
        }
    }

    // =========================
    // ======   SETTLE    ======
    // =========================

    /// @notice User settle vé sau khi round đã closed
    /// Tính matches & payout hoàn toàn trong FHE, update encryptedBalance
    function settle(uint256 roundId) external {
        Round storage r = rounds[roundId];
        require(r.drawn, "Round not closed");

        Ticket storage t = tickets[roundId][msg.sender];
        require(t.exists, "No ticket");
        require(!t.settled, "Already settled");

        // matches = số lượng vị trí trùng (0–3) trong FHE
        euint8 matches = _computeMatches(t.numbers, r.winningNumbers);

        // payout per vé dựa trên PRIZE_*_FIXED
        euint64 payout = _computePayout(matches);

        // Lưu vào storage trước
        t.matches = matches;
        t.payout = payout;
        t.settled = true;

        // ACL cho user - allow trên handle đã được lưu vào storage
        FHE.allow(t.matches, msg.sender);
        FHE.allowThis(t.matches); // Allow contract to use matches handle
        FHE.allow(t.payout, msg.sender);
        FHE.allowThis(t.payout); // Allow contract to use payout handle

        // update encrypted balance
        euint64 newBal;
        if (!balanceInitialized[msg.sender]) {
            newBal = payout;
            balanceInitialized[msg.sender] = true;
        } else {
            newBal = FHE.add(encryptedBalances[msg.sender], payout);
        }
        encryptedBalances[msg.sender] = newBal;

        // ACL cho balance
        FHE.allow(newBal, msg.sender);

        // Cho contract tiếp tục dùng balance
        FHE.allowThis(newBal);

        emit TicketSettled(roundId, msg.sender);
    }

    // =========================
    // ======= INTERNAL ========
    // =========================

    /// @dev matches = sum(eq(ticket[i], winning[i])) trong FHE (0–3)
    function _computeMatches(
        euint8[3] memory ticket,
        euint8[3] memory winning
    ) internal returns (euint8) {
        euint8 count = FHE.asEuint8(0);
        euint8 one = FHE.asEuint8(1);
        euint8 zero = FHE.asEuint8(0);

        for (uint256 i = 0; i < 3; i++) {
            ebool matchFlag = FHE.eq(ticket[i], winning[i]);
            euint8 addend = FHE.select(matchFlag, one, zero);
            count = FHE.add(count, addend);
        }
        return count;
    }

    /// @dev payout fixed theo tier:
    /// 3 match → PRIZE_THREE_FIXED
    /// 2 match → PRIZE_TWO_FIXED
    /// 1 match → PRIZE_ONE_FIXED
    /// 0 match → 0
    function _computePayout(euint8 matchCount)
        internal
        returns (euint64)
    {
        euint64 payout = FHE.asEuint64(0);

        payout = FHE.select(
            FHE.eq(matchCount, FHE.asEuint8(3)),
            FHE.asEuint64(PRIZE_THREE_FIXED),
            payout
        );

        payout = FHE.select(
            FHE.eq(matchCount, FHE.asEuint8(2)),
            FHE.asEuint64(PRIZE_TWO_FIXED),
            payout
        );

        payout = FHE.select(
            FHE.eq(matchCount, FHE.asEuint8(1)),
            FHE.asEuint64(PRIZE_ONE_FIXED),
            payout
        );

        return payout;
    }

    // =========================
    // ======= GETTERS =========
    // =========================
    // Lưu ý: không dùng FHE.* trong view

    function getEncryptedBalance(address user)
        external
        view
        returns (euint64)
    {
        return encryptedBalances[user];
    }

    function getEncryptedWinningNumbers(uint256 roundId)
        external
        view
        returns (euint8[3] memory)
    {
        return rounds[roundId].winningNumbers;
    }

    function getEncryptedTicket(uint256 roundId, address user)
        external
        view
        returns (euint8[3] memory)
    {
        return tickets[roundId][user].numbers;
    }

    function getEncryptedMatches(uint256 roundId, address user)
        external
        view
        returns (euint8)
    {
        return tickets[roundId][user].matches;
    }

    function getEncryptedPayout(uint256 roundId, address user)
        external
        view
        returns (euint64)
    {
        return tickets[roundId][user].payout;
    }

    function getTicketInfo(uint256 roundId, address user)
        external
        view
        returns (bool exists, bool settled)
    {
        Ticket storage t = tickets[roundId][user];
        return (t.exists, t.settled);
    }

    function isRoundClosed(uint256 roundId) external view returns (bool) {
        return rounds[roundId].drawn;
    }

    function getRoundPrizePool(uint256 roundId) external view returns (uint256) {
        return rounds[roundId].prizePool;
    }

    function getRoundStartTime(uint256 roundId) external view returns (uint256) {
        return rounds[roundId].startTime;
    }

    function getRoundEndTime(uint256 roundId) external view returns (uint256) {
        return rounds[roundId].endTime;
    }

    function getRoundTimeInfo(uint256 roundId) external view returns (uint256 startTime, uint256 endTime) {
        Round storage r = rounds[roundId];
        return (r.startTime, r.endTime);
    }

    function getOwnerFeeAccumulated() external view returns (uint256) {
        return ownerFeeAccumulated;
    }

    // =========================
    // ======  WITHDRAW   ======
    // =========================
    /// Flow 2 bước kiểu FHEDice (FHEVM v0.9):
    /// 1) requestWithdraw: user gửi encryptedAmount (externalEuint64), contract:
    ///    - kiểm tra balance >= amount trong FHE
    ///    - trừ khỏi encryptedBalance
    ///    - FHE.makePubliclyDecryptable(effectiveAmount)
    ///    - lưu handle + requestId
    /// 2) claimWithdraw: user gửi decryptedAmount + decryptionProof (từ publicDecrypt)
    ///    - contract dùng FHE.checkSignatures() verify
    ///    - nếu ok → chuyển ETH

    /// @notice Bước 1: user gửi amount encrypt để request withdraw
    function requestWithdraw(
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external {
        // convert external → euint64 on-chain
        euint64 withdrawAmount = FHE.fromExternal(encryptedAmount, inputProof);

        // check balance >= amount trong FHE
        ebool hasEnough = FHE.ge(encryptedBalances[msg.sender], withdrawAmount);

        // nếu không đủ, effectiveAmount = 0
        euint64 effectiveAmount = FHE.select(
            hasEnough,
            withdrawAmount,
            FHE.asEuint64(0)
        );

        // Trừ từ balance (nếu amount=0 thì không thay đổi)
        encryptedBalances[msg.sender] =
            FHE.sub(encryptedBalances[msg.sender], effectiveAmount);

        // ACL cho user & contract trên balance mới
        FHE.allow(encryptedBalances[msg.sender], msg.sender);
        FHE.allowThis(encryptedBalances[msg.sender]);

        // Cho phép public decrypt effectiveAmount
        FHE.makePubliclyDecryptable(effectiveAmount);

        // Lấy handle để dùng cho checkSignatures
        bytes32 handle = euint64.unwrap(effectiveAmount);

        uint256 requestId = nextWithdrawRequestId++;
        withdrawRequests[requestId] = WithdrawRequest({
            user: msg.sender,
            amountHandle: handle,
            exists: true
        });

        emit WithdrawRequested(requestId, msg.sender, handle);
    }

    /// @notice Bước 2: user gửi decryptedAmount + proof từ SDK publicDecrypt
    function claimWithdraw(
        uint256 requestId,
        uint64 decryptedAmount,
        bytes calldata decryptionProof
    ) external {
        WithdrawRequest memory req = withdrawRequests[requestId];
        require(req.exists, "Unknown request");
        require(req.user == msg.sender, "Not request owner");

        // Chuẩn bị danh sách handle cho FHE.checkSignatures
        bytes32[] memory handlesList = new bytes32[](1);
        handlesList[0] = req.amountHandle;

        // Verify decryption proof từ KMS
        FHE.checkSignatures(
            handlesList,
            abi.encode(decryptedAmount),
            decryptionProof
        );

        // Xoá request để ngăn double-claim
        delete withdrawRequests[requestId];

        if (decryptedAmount == 0) {
            return;
        }

        uint256 ethAmount = uint256(decryptedAmount);
        require(ethAmount <= address(this).balance, "Insufficient ETH in contract");

        payable(req.user).transfer(ethAmount);

        emit Withdrawn(req.user, ethAmount);
    }

    // =========================
    // ===== OWNER WITHDRAW ====
    // =========================

    function withdrawOwnerFee() external onlyOwner {
        uint256 amount = ownerFeeAccumulated;
        require(amount > 0, "No fee to withdraw");
        require(amount <= address(this).balance, "Insufficient balance");

        ownerFeeAccumulated = 0;
        payable(owner).transfer(amount);

        emit OwnerFeeWithdrawn(amount);
    }

    // =========================
    // ===== TRANSFER POOL  ====
    // =========================

    /// @notice Chuyển quỹ còn lại của một round sang round khác (nếu muốn custom rollover)
    function transferRemainingPool(uint256 fromRoundId, uint256 toRoundId) external onlyOwner {
        Round storage fromRound = rounds[fromRoundId];
        Round storage toRound = rounds[toRoundId];

        require(fromRound.drawn, "Source round not closed");
        require(!toRound.drawn, "Target round already closed");

        toRound.prizePool += fromRound.prizePool;
        fromRound.prizePool = 0;
    }

    // =========================
    // ===== ROUND MANAGEMENT ====
    // =========================

    /// @notice Owner tạo round mới với thời gian tùy chỉnh
    /// @param roundId ID của round mới
    /// @param startTime Thời gian bắt đầu (0 = chưa bắt đầu, sẽ set khi mua vé đầu tiên)
    /// @param endTime Thời gian kết thúc (0 = chưa set, sẽ tính từ startTime + ROUND_DURATION)
    function createRound(uint256 roundId, uint256 startTime, uint256 endTime) external onlyOwner {
        Round storage r = rounds[roundId];
        require(!r.drawn, "Round already closed");
        require(r.startTime == 0, "Round already created");

        if (startTime > 0) {
            r.startTime = startTime;
            r.endTime = endTime > 0 ? endTime : startTime + ROUND_DURATION;
        } else {
            // Round sẽ bắt đầu khi mua vé đầu tiên
            r.startTime = 0;
            r.endTime = 0;
        }
    }

    /// @notice Owner set thời gian cho round đã tồn tại
    /// @param roundId ID của round
    /// @param startTime Thời gian bắt đầu (0 = giữ nguyên)
    /// @param endTime Thời gian kết thúc (0 = giữ nguyên hoặc tính từ startTime)
    function setRoundTime(uint256 roundId, uint256 startTime, uint256 endTime) external onlyOwner {
        Round storage r = rounds[roundId];
        require(!r.drawn, "Round already closed");

        if (startTime > 0) {
            r.startTime = startTime;
        }

        if (endTime > 0) {
            r.endTime = endTime;
        } else if (startTime > 0 && r.endTime == 0) {
            // Nếu set startTime mới nhưng endTime = 0, tính từ startTime
            r.endTime = r.startTime + ROUND_DURATION;
        }

        // Validate: endTime phải sau startTime
        if (r.startTime > 0 && r.endTime > 0) {
            require(r.endTime > r.startTime, "End time must be after start time");
        }
    }

    // Allow contract to receive ETH (ví dụ nạp thêm liquidity)
    receive() external payable {}
}
