import { parseAbi } from "viem";

/** Event fragments copied from contracts/evm/src (SupercutsShieldedPool.sol:68-73, SupercutsPassport.sol:53-61). */
export const POOL_EVENTS = parseAbi([
  "event NoteInserted(uint256 indexed index, uint256 indexed commitment, uint256 root)",
  "event DealTransferred(uint256 indexed dealCommitment, uint256 indexed dealNullifier, uint256 indexed inputNullifier)",
  "event NoteWithdrawn(uint256 indexed nullifier, address indexed recipient, uint256 amount)",
  "event DepositClaimed(uint256 indexed commitment, uint256 amount, address vault)",
]);

export const PASSPORT_EVENTS = parseAbi([
  "event Registered(address indexed wallet, address indexed owner, string handle)",
  "event PublicSettlement(bytes32 indexed paymentRef, address indexed from, address indexed to, uint128 amount, uint256 dealCommitment)",
]);

export const ACTIVITY_ABI = [...POOL_EVENTS, ...PASSPORT_EVENTS] as const;
