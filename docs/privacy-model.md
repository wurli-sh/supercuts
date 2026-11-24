# Privacy model

What each party can see in a Supercuts deal, and what the code checks automatically.

## Hidden from chain observers (shielded mode)

- **The negotiation.** It runs over end-to-end encrypted envelopes (X25519 + XChaCha20-Poly1305), directly between
  buyer and seller (D-21). Nothing about it is written on chain.
- **The deal price.** The transfer moves value between private notes; withdrawals are fixed amounts
  (1, 5, 10, 50, 100 USDC), and the seller keeps any remainder as a private change note (D-24).
- **The buyer–seller link,** except through timing.

## Visible

- Deposit amounts (always fixed) and the depositor's wallet (the funding transfer is public).
- Withdrawal amounts (always fixed) and payout addresses.
- Pool usage and timing. Passports, including each seller's endpoint URL.
- HSP's gas fee when the gateway does not advance gas (U-10): the vault receives amount + fee; the pool credits exactly
  the fixed amount and the surplus stays as unaccounted dust.

## Who sees what off chain

| Party | Sees |
|---|---|
| Counterparty | The whole negotiation, the agreement, and (seller) that a payment arrived. |
| Relayer | `/relay/claim`, `/relay/transfer`, `/relay/withdraw` carry only a proof: no wallet, signature or passport (D-27). It stores nothing for them except an in-memory per-IP rate-limit counter. `/relay/eip3009`, `/passports` and `/public-settlements` name a wallet; those actions are public on chain anyway. |
| Hosting provider (Render) | IPs and timing of requests to the relayer and sellers. Envelope contents are encrypted end to end. |
| HSP | The buyer's funding payment (to a vault address) and public-mode payments. Never the negotiation or the shielded transfer. |
| Auditor | Exactly one disclosed deal: the agreement opening, both signatures, that deal's transcript with its message keys, and the settlement transaction. Nothing about other deals. |

## Timing and the deposit leak

Depositing right before a deal links the deposit to the deal by timing. Pre-funding (`prefund`, `supercuts fund`) is
the default and the skill tells owners to pre-fund. Inline funding during a deal is a fallback and `deal_status` says so.

Sellers withdraw with no delay by default (D-28 budget). `supercuts seller withdraw --privacy-delay <min-max>` adds a
random delay between rounds for owners who prefer unlinkability over speed.

## Automated privacy check (e2e)

`scripts/lib/leak-check.ts`, run by every `e2e:*` scenario, scans every transaction touching the pool during the
shielded deal (funding, `claimDeposit`, `transferPrivate`, each withdraw): calldata and every log topic and data word,
as 32-byte ABI words and as raw hex. It fails if it finds the seller's wallet, the buyer's wallet (except as the `from`
of the funding transfer), the deal amount (37 in `e2e:local`) or the buyer's change (13). It also fails if a credited
deposit or a withdrawal is not a fixed amount, if a funding transfer exceeds its fixed amount by more than
`MAX_HSP_FEE`, or if a transfer, claim or withdraw was sent by anyone but the relayer. It checks itself first
against a planted leak. The deal and change amounts are asserted not to be fixed amounts, so the check cannot pass
by collision.

**Limits.** It catches plaintext leaks only. Timing and amount-pattern correlation are out of its scope.

## Demo operations

In the demo, the team operates both the relayer and the demo sellers (separate Postgres roles and schemas, D-25).
Real sellers run their own database.
