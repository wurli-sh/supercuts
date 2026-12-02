# Judging Supercuts

**HSP on HSK testnet (133): 24 payments, checked on chain.** HSP's gateway sent 24 USDC payments for Supercuts between 2026-11-27 and 2026-12-02. HSP is the payment rail into the shielded pool:

- **16 shielded-pool fundings.** Each HSP order paid a deposit vault (thirteen 5 USDC, two 10 USDC, one 50 USDC), and the pool then claimed the vault as a private note.
- **7 public deals.** HSP paid the seller's wallet directly, 3 USDC each.
- **1 access check.** 1 USDC on the first QA day.

A payment counts only if HSP's gateway relayer (`0x85Afd346143690AFbEc392524A8bae1e9ea8f500`) sent the transaction. Another 34 payments used direct EIP-3009 and are not counted. [All 24 payments with explorer links](docs/evidence/hsp-payments-onchain-2026-12-02.json) · [HSP vault funding, 5 USDC](https://testnet-explorer.hskchain.net/tx/0x8ba77f28cd7d96bfd9e55b1584c6c95705c0a9a8a8e91857985167e3773d104c) · [HSP vault funding, 50 USDC](https://testnet-explorer.hskchain.net/tx/0xe288532daebbf0c6b41a1c5814bf99e7949ba57deeae93dd8925a54f62186e54) · [HSP vault funding, 10 USDC, 2026-12-02](https://testnet-explorer.hskchain.net/tx/0xdcc4d50bd7ec752aab8895bab81c6920355d09c224431aa8bc9481eaae00f34a) · [HSP public payment, 3 USDC](https://testnet-explorer.hskchain.net/tx/0xa819bf4431dd7f2c3be804d6ce1ce3036e115cf3463b4a6d6ed44513a0f8111b)

The [pool explorer](https://suupercuts.vercel.app/explorer?network=testnet) tags these payments "via HSP" and has a **Via HSP** filter. It reads the current testnet pool, so it shows the 13 HSP payments made into that pool (9 vault fundings and 4 public deals). The other 11 are the access check and 10 payments into the pool this one replaced on 2026-11-27 (7 vault fundings and 3 public deals). The JSON file lists every claim transaction and pool.

The auditor verified the HSP-funded shielded and public deals at finalized blocks. [Finalized HSP run report](docs/evidence/e2e-hsp-testnet-2026-11-27-133832074.json)

**HSK mainnet (177).** Our HSP access is HSP QA on testnet, and the organisers said testnet is enough for submission. So mainnet runs the same vault flow over EIP-3009. Changing the rail is a config change (`fundingRail` in `config/networks.json`). On chain, the mainnet pool holds 4 deposits, 4 shielded deals, 4 withdrawals and 1 public deal, all in USDC.e over EIP-3009. Three recorded runs each negotiated a deal (offer 0.8, counteroffer 1), settled it in the pool and withdrew 1 USDC.e. A fourth record is a 1 USDC.e public deal. The auditor verified the 2026-11-27 run's disclosure at a finalized block. One 2026-12-02 report is marked failed only on its balance check, because the buyer ended with 1 USDC.e more than it started with. Its settlement checks passed. [2026-11-27 run, finalized](docs/evidence/e2e-hsk-mainnet-m1-2026-11-27.json) · [2026-12-02 run](docs/evidence/e2e-hsk-mainnet-m1-2026-12-02-111313821.json) · [2026-12-02 run](docs/evidence/e2e-hsk-mainnet-m1-2026-12-02.json) · [Public deal](docs/evidence/public-deal-hsk-mainnet-2026-12-02.json) · [Mainnet explorer](https://suupercuts.vercel.app/explorer?network=mainnet)

**한국어** · HSK 테스트넷(133)에서 HSP 게이트웨이가 Supercuts의 USDC 결제 24건을 보냈습니다. 16건은 차폐 풀 입금 금고를 채웠고(5 USDC 13건, 10 USDC 2건, 50 USDC 1건), 7건은 공개 거래로 판매자에게 직접 3 USDC씩 지급했으며, 1건은 접속 확인 결제입니다. HSP 게이트웨이 릴레이어가 보낸 트랜잭션만 집계했습니다. [24건 전체 목록](docs/evidence/hsp-payments-onchain-2026-12-02.json) · 풀 익스플로러의 테스트넷 화면에서 **HSP 경유** 필터로 확인할 수 있습니다.

**한국어** · 감사인은 HSP로 결제된 차폐 거래와 공개 거래를 최종 확정 블록에서 검증했습니다. HSK 메인넷(177)은 같은 금고 흐름을 EIP-3009로 실행합니다. 온체인 메인넷 풀에는 USDC.e EIP-3009로 처리된 입금 4건, 차폐 거래 4건, 출금 4건, 공개 거래 1건이 있습니다. 기록된 실행 3건은 각각 협상(제안 0.8, 역제안 1), 풀 내 정산, 1 USDC.e 출금을 완료했고, 별도 기록 1건은 1 USDC.e 공개 거래입니다. 감사인은 2026-11-27 실행의 공개 자료를 최종 확정 블록에서 검증했습니다. 2026-12-02 보고서 1건은 잔액 검사에서만 실패로 표시됩니다. 구매자가 시작 때보다 1 USDC.e를 더 보유하고 끝났기 때문이며, 정산 검사는 통과했습니다.

On a public chain, every agent payment shows who you buy from and what you pay. Supercuts keeps the deal private from first offer to final settlement: encrypted negotiation, signed terms, and shielded payment on HashKey Chain. When an audit is needed, either side discloses one deal and the auditor checks the signed terms against the chain. The live evidence covers HSP on HSK testnet and EIP-3009 on HSK mainnet.

**한국어** · 퍼블릭 체인에서는 에이전트가 결제할 때마다 누구에게서 구매하고 얼마를 지불하는지 드러납니다. Supercuts는 암호화된 협상, 서명된 조건, HashKey Chain의 차폐 결제로 첫 제안부터 최종 정산까지 거래를 비공개로 유지합니다. 감사가 필요하면 어느 쪽이든 거래 한 건을 공개하고, 감사인은 서명된 조건을 체인 기록과 대조해 검증합니다. 실제 실행 증거는 HSK 테스트넷의 HSP 결제와 HSK 메인넷의 EIP-3009 결제를 포함합니다.

## Submission

| Entry / 항목 | Evidence / 확인 자료 |
| --- | --- |
| HSK Chain Horizon Hackathon, Seoul | Track 2 · Agent Payments & A2A Settlement / 트랙 2 · 에이전트 결제 및 A2A 정산 |
| Every HSP payment (count) / 모든 HSP 결제(건수) | [24 HSP payments: 16 shielded-pool fundings, 7 public deals, 1 access check / HSP 결제 24건: 차폐 풀 입금 16건, 공개 거래 7건, 접속 확인 1건](docs/evidence/hsp-payments-onchain-2026-12-02.json) |
| HSK testnet deployment / HSK 테스트넷 배포 | [Deployment manifest / 배포 매니페스트](config/deployments/hsp-testnet.json) · [Pool / 풀](https://testnet-explorer.hskchain.net/address/0x6BB40C8486C03BF62F218235f9DFcE333A28886b) · [Finalized HSP run / 최종 확정 HSP 실행](docs/evidence/e2e-hsp-testnet-2026-11-27-133832074.json) |
| HSK mainnet deployment / HSK 메인넷 배포 | [Deployment manifest / 배포 매니페스트](config/deployments/hsk-mainnet.json) · [Pool / 풀](https://hsk.blockscout.com/address/0x177FDb3db55BEeBb82E57D195DedaE8FD876c123) · [Finalized run / 최종 확정 실행](docs/evidence/e2e-hsk-mainnet-m1-2026-11-27.json) · [2026-12-02 runs and public deal / 2026-12-02 실행 및 공개 거래](docs/evidence/public-deal-hsk-mainnet-2026-12-02.json) |
| Launch video / 소개 영상 | [How a Private Deal works](https://youtu.be/xtHjH1GbFbM) |
| Demo video / 시연 영상 | [Demo](https://youtu.be/r32sSnzxFCE) |
| npm packages / npm 패키지 | [CLI, MCP server and TypeScript SDK / CLI, MCP 서버 및 TypeScript SDK](README.md#published-packages) |
| Submission page / 제출 페이지 | [dorahacks.io/build/52506](https://dorahacks.io/build/52506/) |

**한국어 · 제출 자료**

트랙 2 심사에는 테스트넷 HSP 연동과 메인넷 정산을 각각 확인할 수 있는 증거를 제공합니다. 공개 영상에서 거래 흐름과 시연을 볼 수 있습니다.

## Fast review

1. Open the [read-only pool explorer](https://suupercuts.vercel.app/explorer). Switch between mainnet and testnet to compare the visible events for shielded and public activity. On testnet, the **Via HSP** filter lists the deposits and public settlements HSP paid for. Each one links to its HSP funding transaction.
2. Read the settlement table below, then compare the transactions with the full run reports.
3. Follow the lifecycle and custody boundaries in the [architecture guide](ARCHITECTURE.md).
4. Check the [HSP integration notes](docs/hsp-integration.md) for the order flow, vault funding and the on-chain receipt check.

**한국어 · 빠른 심사**

1. [읽기 전용 풀 익스플로러](https://suupercuts.vercel.app/explorer)를 열고 메인넷과 테스트넷을 전환해 차폐 모드와 공개 모드의 이벤트를 비교합니다. 테스트넷의 **HSP 경유** 필터는 HSP로 결제된 입금과 공개 정산을 보여 주며, 각 항목은 HSP 결제 트랜잭션으로 연결됩니다.
2. 아래 정산 표의 트랜잭션을 전체 실행 보고서와 대조합니다.
3. [아키텍처 가이드](ARCHITECTURE.md)에서 거래 흐름과 자산 관리 범위를 확인합니다.
4. [HSP 연동 문서](docs/hsp-integration.md)에서 주문 흐름, 금고 입금, 온체인 영수증 확인을 살펴봅니다.

## Settlement evidence

Testnet: 24 HSP payments (16 shielded-pool fundings, 7 public deals, 1 access check), with HSP-funded deals verified at finalized blocks. Mainnet: 4 deposits, 4 shielded deals, 4 withdrawals and 1 public deal in USDC.e over EIP-3009. The receipts below are examples. The JSON reports hold every transaction.

**한국어 · 정산 증거**

테스트넷: HSP 결제 24건(차폐 풀 입금 16건, 공개 거래 7건, 접속 확인 1건). HSP로 결제된 거래는 최종 확정 블록에서 검증했습니다. 메인넷: USDC.e EIP-3009로 입금 4건, 차폐 거래 4건, 출금 4건, 공개 거래 1건. 아래 영수증은 예시이며 전체 트랜잭션은 JSON 보고서에 있습니다.

| Network / 네트워크 | Step / 단계 | Transaction / 트랜잭션 |
| --- | --- | --- |
| HSK testnet (133) | HSP vault funding / HSP 금고 입금 | [`0x8ba77f28…`](https://testnet-explorer.hskchain.net/tx/0x8ba77f28cd7d96bfd9e55b1584c6c95705c0a9a8a8e91857985167e3773d104c) |
| HSK testnet (133) | Vault claim / 금고 청구 | [`0x0342a6d4…`](https://testnet-explorer.hskchain.net/tx/0x0342a6d42cf47b0174b48ed339744916479e8d96528e413f05740d38606b6f16) |
| HSK testnet (133) | Shielded transfer / 차폐 이전 | [`0x3b409d24…`](https://testnet-explorer.hskchain.net/tx/0x3b409d24f8e52ad2c2bcd7ec0c90c05eb2bba0b6d2880bac540aa2a8010e82e4) |
| HSK testnet (133) | HSP public payment / HSP 공개 결제 | [`0xa819bf44…`](https://testnet-explorer.hskchain.net/tx/0xa819bf4431dd7f2c3be804d6ce1ce3036e115cf3463b4a6d6ed44513a0f8111b) |
| HSK mainnet (177) | EIP-3009 vault funding / EIP-3009 금고 입금 | [View receipt / 영수증 보기](https://hsk.blockscout.com/tx/0x4b3ae466f5250836990f31d86646cde10aae2905ad84dc59c039f4543b3ebe44) |
| HSK mainnet (177) | Vault claim / 금고 청구 | [View receipt / 영수증 보기](https://hsk.blockscout.com/tx/0x447763d18379217ef80a154cffaed2b15b479dc46e7a18857210b3406e0406ec) |
| HSK mainnet (177) | Shielded transfer / 차폐 이전 | [View receipt / 영수증 보기](https://hsk.blockscout.com/tx/0x3cb44665b4bf8a6a1ff6b437817eef79f19f351d6eeb99730410c5cb8d36cfbc) |
| HSK mainnet (177) | Withdrawal / 출금 | [View receipt / 영수증 보기](https://hsk.blockscout.com/tx/0x4781da244c95830cf9bf5658d3b033ff6c7276bc481ffe50cf406a1e01f73cb2) |

[All 24 HSP payments / HSP 결제 24건](docs/evidence/hsp-payments-onchain-2026-12-02.json) · [Testnet runs / 테스트넷 실행](docs/evidence/e2e-hsp-testnet-2026-11-27-133832074.json) · [Mainnet runs / 메인넷 실행](docs/evidence/e2e-hsk-mainnet-m1-2026-11-27.json) · [Mainnet public deal / 메인넷 공개 거래](docs/evidence/public-deal-hsk-mainnet-2026-12-02.json)

## Reproduce the walkthrough

For a local run, follow the [README quickstart](README.md#run-it-locally). It exercises the checkout with Anvil, Docker Postgres, the HSP emulator, local services and the MCP agents. For an operator-led live run, use the [remote e2e runbook](docs/runbook.md#remote-e2e). A fresh HSP run requires QA access through an allowlisted IP and a funded testnet buyer.

**한국어 · 시연 재현**

로컬에서 실행하려면 [README의 빠른 시작](README.md#run-it-locally)을 따르세요. Anvil, Docker Postgres, HSP 에뮬레이터, 로컬 서비스, MCP 에이전트로 전체 흐름을 실행합니다. 운영자가 실제 네트워크에서 다시 실행하려면 [원격 E2E 운영 가이드](docs/runbook.md#remote-e2e)를 따르세요. HSP를 새로 실행하려면 허용 목록에 등록된 IP를 통한 QA 접근 권한과 자금이 준비된 테스트넷 구매자가 필요합니다.

## What the evidence shows

Public settlement shows the payer, recipient, and amount. The shielded transfer publishes commitments and nullifiers. Funding, fixed withdrawals and timing remain visible. The standard HSP testnet run checks for plaintext leaks in the shielded transaction data. The mainnet M1 run checks receipts and disclosure and skips the plaintext leak scan because its deal amount equals a public fixed amount. The [privacy model](docs/privacy-model.md) explains the difference.

**한국어 · 증거의 범위**

공개 정산에서는 지급인, 수취인, 금액을 볼 수 있습니다. 차폐 이전은 커밋먼트와 널리파이어를 공개하며, 자금 조달과 정액 출금, 거래 시점도 체인에 남습니다. 표준 HSP 테스트넷 실행은 차폐 트랜잭션 데이터의 평문 노출을 검사합니다. 메인넷 M1 실행에서는 영수증과 공개 자료를 검증하며, 거래 금액이 공개된 정액 단위와 같으므로 평문 노출 검사는 생략합니다. 자세한 내용은 [프라이버시 모델](docs/privacy-model.md)을 참고하세요.
