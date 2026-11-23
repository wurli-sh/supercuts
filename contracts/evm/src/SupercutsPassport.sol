// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

/// @notice On-chain agent passports: identity keys, A2A endpoint, tier and owner policy.
/// @dev Nothing about a shielded deal is ever written here: that would reveal who dealt with whom.
/// Daily-limit accounting for shielded deals is done off-chain by the coordinator journal.
contract SupercutsPassport {
    struct Passport {
        address owner;
        string handle;
        uint8 tier; // 0 unverified, 1 owner-KYC, 2 verified-human
        uint64 issuedAt;
        bytes32 transportKey; // X25519 public key for the encrypted channel
        uint256 noteKeyX; // BabyJub EdDSA public key
        uint256 noteKeyY;
        string endpoint; // seller A2A base URL; empty for buyers/auditors
    }

    struct Policy {
        uint128 perDealLimit;
        uint128 dailyLimit;
        uint8 minCounterpartyTier;
        uint128 shieldedAbove; // public deals above this amount are refused
        bool allowPublic; // false -> shielded only
    }

    /// @dev checkDeal reason codes.
    uint8 public constant OK = 0;
    uint8 public constant BUYER_NOT_REGISTERED = 1;
    uint8 public constant SELLER_NOT_REGISTERED = 2;
    uint8 public constant BUYER_PER_DEAL_LIMIT = 3;
    uint8 public constant BUYER_DAILY_LIMIT = 4;
    uint8 public constant SELLER_TIER_TOO_LOW = 5; // seller tier < buyer's minCounterpartyTier
    uint8 public constant BUYER_TIER_TOO_LOW = 6; // buyer tier < seller's minCounterpartyTier
    uint8 public constant PUBLIC_NOT_ALLOWED = 7;
    uint8 public constant SHIELDED_REQUIRED = 8;
    uint8 public constant SELLER_LIMIT = 9; // amount above the seller's per-deal or daily limit
    uint8 public constant INVALID_MODE = 10;

    uint8 public constant MODE_SHIELDED = 0;
    uint8 public constant MODE_PUBLIC = 1;
    uint8 public constant MAX_TIER = 2;
    uint256 public constant MAX_ENDPOINT_BYTES = 200;

    address public immutable admin;
    mapping(address => bool) public isAttester;

    mapping(address => Passport) private _passports; // keyed by agent wallet
    mapping(address => Policy) private _policies;
    mapping(bytes32 => address) private _handles; // keccak256(handle) -> wallet
    mapping(bytes32 => bool) public settlementRecorded;

    event Registered(address indexed wallet, address indexed owner, string handle);
    event TierSet(address indexed wallet, uint8 tier);
    event PolicySet(address indexed wallet);
    event KeysRotated(address indexed wallet);
    event EndpointSet(address indexed wallet, string endpoint);
    event AttesterSet(address indexed attester, bool allowed);
    event PublicSettlement(
        bytes32 indexed paymentRef, address indexed from, address indexed to, uint128 amount, uint256 dealCommitment
    );

    modifier onlyAttester() {
        require(isAttester[msg.sender], "not attester");
        _;
    }

    modifier onlyOwnerOf(address wallet) {
        require(_passports[wallet].owner == msg.sender, "not owner");
        _;
    }

    constructor(address admin_, address attester_) {
        require(admin_ != address(0), "zero admin");
        admin = admin_;
        if (attester_ != address(0)) {
            isAttester[attester_] = true;
            emit AttesterSet(attester_, true);
        }
    }

    function setAttester(address attester, bool allowed) external {
        require(msg.sender == admin, "not admin");
        isAttester[attester] = allowed;
        emit AttesterSet(attester, allowed);
    }

    /// @notice Self-registration: `wallet` must be the caller. A separate owner registers through an attester.
    function register(
        string calldata handle,
        address wallet,
        bytes32 transportKey,
        uint256 noteKeyX,
        uint256 noteKeyY,
        string calldata endpoint
    ) external {
        // A wallet can only be registered by itself, or by an attester via registerFor. Otherwise anyone
        // could squat another agent's wallet address with their own keys and endpoint.
        require(msg.sender == wallet, "wallet must self-register");
        _register(msg.sender, handle, wallet, transportKey, noteKeyX, noteKeyY, endpoint, _defaultPolicy());
    }

    function registerFor(
        address owner,
        string calldata handle,
        address wallet,
        bytes32 transportKey,
        uint256 noteKeyX,
        uint256 noteKeyY,
        string calldata endpoint,
        Policy calldata policy
    ) external onlyAttester {
        require(owner != address(0), "zero owner");
        _register(owner, handle, wallet, transportKey, noteKeyX, noteKeyY, endpoint, policy);
    }

    function setTier(address wallet, uint8 tier) external onlyAttester {
        require(_passports[wallet].owner != address(0), "unregistered");
        require(tier <= MAX_TIER, "bad tier");
        _passports[wallet].tier = tier;
        emit TierSet(wallet, tier);
    }

    function setPolicy(address wallet, Policy calldata policy) external onlyOwnerOf(wallet) {
        require(policy.minCounterpartyTier <= MAX_TIER, "bad tier");
        _policies[wallet] = policy;
        emit PolicySet(wallet);
    }

    function rotateKeys(address wallet, bytes32 transportKey, uint256 noteKeyX, uint256 noteKeyY)
        external
        onlyOwnerOf(wallet)
    {
        require(transportKey != bytes32(0) && noteKeyX != 0 && noteKeyY != 0, "zero key");
        Passport storage p = _passports[wallet];
        p.transportKey = transportKey;
        p.noteKeyX = noteKeyX;
        p.noteKeyY = noteKeyY;
        emit KeysRotated(wallet);
    }

    function setEndpoint(address wallet, string calldata endpoint) external onlyOwnerOf(wallet) {
        _checkEndpoint(endpoint);
        _passports[wallet].endpoint = endpoint;
        emit EndpointSet(wallet, endpoint);
    }

    function passportOf(address wallet) external view returns (Passport memory) {
        return _passports[wallet];
    }

    function policyOf(address wallet) external view returns (Policy memory) {
        return _policies[wallet];
    }

    function resolve(string calldata handle) external view returns (address) {
        return _handles[keccak256(bytes(handle))];
    }

    /// @notice Whether `buyer` may deal with `seller` for `amount` in `mode` (0 shielded, 1 public).
    /// @dev Reason codes: 0 OK, 1 buyer unregistered, 2 seller unregistered, 3 over buyer per-deal
    /// limit, 4 over buyer daily limit, 5 seller tier below buyer's minimum, 6 buyer tier below
    /// seller's minimum, 7 public mode not allowed by either side, 8 public deal above a side's
    /// shieldedAbove (must be shielded), 9 over seller per-deal or daily limit, 10 invalid mode.
    /// Cumulative daily usage is tracked off-chain; here `dailyLimit` caps a single deal.
    function checkDeal(address buyer, address seller, uint256 amount, uint8 mode)
        external
        view
        returns (bool ok, uint8 reason)
    {
        if (mode > MODE_PUBLIC) return (false, INVALID_MODE);
        Passport storage bp = _passports[buyer];
        Passport storage sp = _passports[seller];
        if (bp.owner == address(0)) return (false, BUYER_NOT_REGISTERED);
        if (sp.owner == address(0)) return (false, SELLER_NOT_REGISTERED);
        Policy storage bo = _policies[buyer];
        Policy storage so = _policies[seller];
        if (amount > bo.perDealLimit) return (false, BUYER_PER_DEAL_LIMIT);
        if (amount > bo.dailyLimit) return (false, BUYER_DAILY_LIMIT);
        if (sp.tier < bo.minCounterpartyTier) return (false, SELLER_TIER_TOO_LOW);
        if (bp.tier < so.minCounterpartyTier) return (false, BUYER_TIER_TOO_LOW);
        if (amount > so.perDealLimit || amount > so.dailyLimit) return (false, SELLER_LIMIT);
        if (mode == MODE_PUBLIC) {
            if (!bo.allowPublic || !so.allowPublic) return (false, PUBLIC_NOT_ALLOWED);
            if (amount > bo.shieldedAbove || amount > so.shieldedAbove) return (false, SHIELDED_REQUIRED);
        }
        return (true, OK);
    }

    /// @notice Records a public-mode payment. Attester-only; idempotent per `paymentRef`.
    /// @dev `paymentRef` is keccak256(payment_request_id) for an HSP payment, or the transaction
    /// hash for a direct EIP-3009 transfer. A repeat call is a silent no-op.
    function recordPublicSettlement(
        bytes32 paymentRef,
        address from,
        address to,
        uint128 amount,
        uint256 dealCommitment
    ) external onlyAttester {
        if (settlementRecorded[paymentRef]) return;
        settlementRecorded[paymentRef] = true;
        emit PublicSettlement(paymentRef, from, to, amount, dealCommitment);
    }

    function _register(
        address owner,
        string calldata handle,
        address wallet,
        bytes32 transportKey,
        uint256 noteKeyX,
        uint256 noteKeyY,
        string calldata endpoint,
        Policy memory policy
    ) private {
        require(wallet != address(0), "zero wallet");
        require(_passports[wallet].owner == address(0), "wallet registered");
        require(_validHandle(bytes(handle)), "invalid handle");
        bytes32 key = keccak256(bytes(handle));
        require(_handles[key] == address(0), "handle taken");
        require(transportKey != bytes32(0) && noteKeyX != 0 && noteKeyY != 0, "zero key");
        require(policy.minCounterpartyTier <= MAX_TIER, "bad tier");
        _checkEndpoint(endpoint);

        _handles[key] = wallet;
        _passports[wallet] = Passport({
            owner: owner,
            handle: handle,
            tier: 0,
            issuedAt: uint64(block.timestamp),
            transportKey: transportKey,
            noteKeyX: noteKeyX,
            noteKeyY: noteKeyY,
            endpoint: endpoint
        });
        _policies[wallet] = policy;
        emit Registered(wallet, owner, handle);
    }

    function _defaultPolicy() private pure returns (Policy memory) {
        return Policy({
            perDealLimit: type(uint128).max,
            dailyLimit: type(uint128).max,
            minCounterpartyTier: 0,
            shieldedAbove: type(uint128).max,
            allowPublic: true
        });
    }

    /// @dev lowercase [a-z0-9.-], 3..32 bytes.
    function _validHandle(bytes memory h) private pure returns (bool) {
        if (h.length < 3 || h.length > 32) return false;
        for (uint256 i; i < h.length; ++i) {
            bytes1 c = h[i];
            bool ok = (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c == 0x2e || c == 0x2d;
            if (!ok) return false;
        }
        return true;
    }

    /// @dev https://..., or http://127.0.0.1 / http://localhost when chainid == 31337. Max 200 bytes.
    function _checkEndpoint(string calldata endpoint) private view {
        bytes memory e = bytes(endpoint);
        if (e.length == 0) return;
        require(e.length <= MAX_ENDPOINT_BYTES, "endpoint too long");
        if (_startsWith(e, "https://")) return;
        require(
            block.chainid == 31337 && (_startsWith(e, "http://127.0.0.1") || _startsWith(e, "http://localhost")),
            "bad endpoint scheme"
        );
    }

    function _startsWith(bytes memory s, bytes memory prefix) private pure returns (bool) {
        if (s.length < prefix.length) return false;
        for (uint256 i; i < prefix.length; ++i) {
            if (s[i] != prefix[i]) return false;
        }
        return true;
    }
}
