# @supercuts-seoul/shielded

The Supercuts shielded wallet: notes, the pool's Merkle tree, note selection, withdrawal planning, and circuit inputs for deposit, transfer and withdraw.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/shielded
```

## Main exports

- `NoteWallet`: an agent's unspent notes and private balance
- `MerkleTree`: an incremental Poseidon Merkle tree matching the on-chain pool
- `selectNoteFor`: pick a note that covers a payment
- `planWithdrawals`: split a balance into fixed withdrawal sizes

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
