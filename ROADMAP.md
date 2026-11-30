# Supercuts roadmap

This roadmap starts from the November 2026 hackathon build and assumes one part-time maintainer. The order reflects what an outside operator needs to run a deal. Pilot participation and independent review depend on availability.

## Hackathon baseline

On November 27, Supercuts completed a shielded deal funded through HSP QA on HSK testnet and a 1 USDC.e shielded settlement, withdrawal and finalized disclosure on HSK mainnet using EIP-3009. Both were demo runs. [HSP QA report](docs/evidence/e2e-hsp-testnet-2026-11-27-133832074.json) · [Mainnet M1 report](docs/evidence/e2e-hsk-mainnet-m1-2026-11-27.json)

## What Supercuts is for

On a public chain, every agent payment shows who you buy from and what you pay. Supercuts keeps the deal private from first offer to final settlement: a buyer agent finds a seller through its on-chain passport, negotiates over an encrypted channel, signs the terms and settles them with a shielded payment on HashKey Chain. When an audit is needed, either party discloses that one deal and the auditor checks the signed terms against the chain. The next product question is whether outside operators can use that flow repeatedly to buy a small digital service with a deliverable they can verify. [Privacy model](docs/privacy-model.md)

## Three-month plan · December 2026 to February 2027

| Month | Engineering | Completion criteria |
| --- | --- | --- |
| **December 2026** | <ul><li>Tighten circuit constraints and contract checks for proof inputs, token accounting, settlement and withdrawals.</li><li>Add regression tests and reproduce the deal from a clean checkout.</li><li>Scope an independent audit and trusted setup ceremony.</li></ul> | Circuit, contract and local end-to-end tests pass. A second operator follows the guide through settlement, withdrawal and disclosure. Audit scope, reviewer availability and ceremony needs are recorded. |
| **January 2027** | <ul><li>Run the independent audit and resolve serious findings.</li><li>Freeze the reviewed circuits, run and verify the multi-party trusted setup ceremony, and check that the published artifacts match the deployed verifiers.</li><li>Rehearse backup and restore, retries after interruptions, and withdrawal from the existing pool if a new pool is needed.</li><li>Validate HSP funding and recovery in QA when allowlisted access is available.</li></ul> | Record the audit findings and fixes, ceremony verification and testnet recovery results. Confirm production HSP access and requirements before live integration. |
| **February 2027** | <ul><li>After the security and recovery checks pass, run progressively larger USDC.e settlements and withdrawals on HashKey mainnet within owner-approved spend and gas caps.</li><li>Exercise partial and full withdrawals of available balances, interrupted operations and retries.</li><li>With confirmed production access, integrate HSP on mainnet and verify funding through withdrawal.</li><li>Evaluate additional mainnet tokens and aim to pilot one after verifying its contract, funding compatibility, accounting and withdrawals.</li></ul> | Reconcile balances and fees against finalized receipts, verify selective disclosure, and confirm that retries avoid duplicate funding or settlement. Record results and limits for each validated funding route and token. |

Mainnet testing with larger amounts and any external mainnet pilot depend on a completed independent audit, resolution of serious fund-safety and privacy findings, verified ceremony artifacts and a passing recovery rehearsal. Keep the external pilot on testnet while those requirements are open. If production HSP access is delayed, continue QA validation and record the dependency. [Security notes](docs/security.md) · [Mainnet runbook](docs/runbook.md#mainnet-launch-d-41-d-43)
