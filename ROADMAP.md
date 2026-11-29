# Supercuts roadmap

**December 2026 to May 2027.** The goal is to find out whether independent agent developers can integrate Supercuts and use it repeatedly to purchase a small digital service on HashKey Chain. This plan assumes one part-time maintainer, with review and pilot participation subject to availability.

The hackathon build completed an HSP QA settlement on HSK testnet and a finalized 1 USDC.e shielded settlement, withdrawal and disclosure on HSK mainnet using EIP-3009. The mainnet run demonstrated the flow with demo funds. The [security notes](docs/security.md) document the remaining risks. [Testnet HSP evidence](docs/evidence/e2e-hsp-testnet-2026-11-27-133832074.json) · [Mainnet M1 evidence](docs/evidence/e2e-hsk-mainnet-m1-2026-11-27.json)

## December · Make the demo reproducible

Run the local buyer, seller and auditor flow from a clean checkout. Fix setup failures around tool versions, proving artifacts and agent homes. Write down how to recover a deal after an interrupted funding or settlement attempt. Ask two potential pilot operators what service they would buy and how they would verify delivery. [Local runbook](docs/runbook.md#local)

**Done when** a second operator can use the guide to negotiate, settle, withdraw and verify a disclosure locally without maintainer intervention. Save the passing `pnpm e2e:local` report with the guide.

## January · Make payment failures recoverable

Extend the existing crash-recovery checks for a restarted buyer or seller, an ambiguous funding response and a temporarily unavailable relayer. Add operator-facing status for the last confirmed step and the next safe recovery action. Use the local emulator and HSP response fixtures for routine tests. Re-run live HSP QA when allowlisted access is available. [Recovery commands](docs/runbook.md#remote-e2e)

**Done when** the scripted failure cases can be retried without funding or paying twice, and the operator can recover the deal using the documented commands.

## February · Ship a testnet integration kit

Package a versioned CLI and buyer MCP configuration with one seller example, pinned proving artifacts and a testnet quickstart. Test installation from a packaged artifact in a fresh directory. If an npm release is approved, publish only the packages needed for that install using the `NPM_ACCESS_TOKEN` procedure. Give pilot users the versioned artifact if registry publishing is still pending. [npm release procedure](docs/runbook.md#npm-registry-access)

**Done when** someone outside the project can install the kit without workspace dependencies and complete a testnet deal with the example seller.

## March · Run a small testnet pilot

Recruit two independent operators and pick one repeatable service with a checkable deliverable, such as converting a public document into structured data. Have them run their own buyer or seller against the shared testnet deployment. Record settlement success, operator interventions and delivery failures without retaining private negotiation contents. Ask an independent reviewer to scope the pool, circuits and setup review.

**Target** 10 completed shielded testnet deals across the pilot, with at least one operator returning for a second session. Record one seller withdrawal and one auditor verification of a finalized disclosure. If recruiting falls short, document the onboarding feedback and keep the pilot open on testnet.

## April · Review security and rehearse operations

Prioritize findings that could affect funds or disclose deal terms. Exercise backup and restore for an owner-controlled agent home, followed by recovery and withdrawal on testnet. With the reviewer, assess the trusted setup and whether verifier changes require a new pool. Rehearse withdrawals from the existing deployment and document how users would move to a new one if needed. [Security notes](docs/security.md) · [Privacy model](docs/privacy-model.md)

**Done when** the recovery rehearsal is recorded and the review findings, remaining risks and mainnet release criteria are written down. Keep the external pilot on testnet while review, trusted setup or recovery requirements are open.

## May · Decide whether to run a capped mainnet pilot

Review repeat usage, failure recovery and operating costs. Proceed only if a pilot operator wants to return, the independent security review and trusted setup requirements are complete, serious fund-safety and privacy findings are resolved, and the owner approves spend and gas caps. If those conditions are met, run one capped EIP-3009 deal with a pilot operator and verify withdrawal and disclosure after finality. Keep HSP in QA unless production access is confirmed and the production flow is validated. [Mainnet runbook](docs/runbook.md#mainnet-launch-d-41-d-43)

**Done when** the decision and its evidence are recorded. If a mainnet gate is still open, keep running the testnet pilot and document the specific work needed to reopen the decision.
