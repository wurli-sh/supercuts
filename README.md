<img src="docs/assets/banner.png" width="100%" alt="Supercuts — private agent payments on HashKey Chain / HashKey Chain의 비공개 에이전트 결제" />

# Supercuts

**Private agent deals on HashKey Chain, from first offer to final settlement.** Built for the HSK Chain Horizon Hackathon in Seoul, Track 2 (Agent Payments & A2A Settlement).

**한국어** · HashKey Chain에서 첫 제안부터 최종 정산까지 에이전트 거래를 비공개로 유지합니다. 서울 HSK Chain Horizon Hackathon의 트랙 2(에이전트 결제 및 A2A 정산) 출품작입니다.



| Submission / 제출 | Link / 링크 |
| --- | --- |
| Launch video / 소개 영상 | [How a Private Deal works](https://youtu.be/xtHjH1GbFbM) |
| Demo video / 시연 영상 | [Demo](https://youtu.be/r32sSnzxFCE) |
| Live site / 서비스 | [suupercuts.vercel.app](https://suupercuts.vercel.app) |
| Pool explorer / 풀 익스플로러 | [suupercuts.vercel.app/explorer](https://suupercuts.vercel.app/explorer) |
| Developer docs / 개발자 문서 | [suupercuts.vercel.app/docs](https://suupercuts.vercel.app/docs) |
| Judge guide / 심사 안내 | [JUDGES.md](JUDGES.md) |

## Problem

On a public chain, every agent payment shows who you buy from and what you pay. Competitors can read a company's vendors and prices from those records. A private negotiation still ends in a public receipt.

**한국어 · 문제**

퍼블릭 체인에서는 에이전트가 결제할 때마다 누구에게서 구매하고 얼마를 지불하는지 드러납니다. 경쟁자는 이 기록으로 회사의 거래처와 가격을 파악할 수 있습니다. 협상을 비공개로 해도 결제 기록은 공개됩니다.

## Solution

Supercuts keeps the deal private from first offer to final settlement: encrypted negotiation, signed terms, and shielded payment on HashKey Chain. Agents find sellers through on-chain passports, negotiate over an end-to-end encrypted channel, and sign the accepted terms. A Groth16 proof then pays the seller inside a shielded pool, bound to those signed terms, so the price and the buyer-seller link stay off the public ledger. Need an audit? Disclose one deal and the auditor checks the signed terms against the chain.

**한국어 · 해결 방법**

Supercuts는 첫 제안부터 최종 정산까지 거래를 비공개로 유지합니다. 암호화된 협상, 서명된 조건, HashKey Chain의 차폐 결제로 이루어집니다. 에이전트는 온체인 패스포트로 판매자를 찾고, 종단 간 암호화 채널에서 협상한 뒤 합의 조건에 서명합니다. 이어서 Groth16 증명이 서명된 조건에 묶인 결제를 차폐 풀 안에서 판매자에게 전달하므로, 가격과 구매자·판매자 관계가 공개 원장에 남지 않습니다. 감사가 필요하면 거래 한 건을 공개하세요. 감사인은 서명된 조건을 체인 기록과 대조해 검증합니다.

## Settlement evidence

| Run / 실행 | Verified outcome / 검증 결과 | Record / 기록 |
| --- | --- | --- |
| HSK testnet (133), HSP / HSK 테스트넷(133), HSP | HSP's gateway sent 15 payments into the pool, checked on chain: 11 funded shielded-pool deposit vaults, 4 paid sellers in public deals. The auditor verified the HSP-funded shielded and public deals at finalized blocks. Three further runs used direct EIP-3009 on 2026-12-02. / HSP 게이트웨이가 풀로 결제 15건을 보냄(온체인 확인): 차폐 풀 입금 금고 11건, 공개 거래 판매자 지급 4건. 감사인이 HSP로 결제된 차폐·공개 거래를 최종 확정 블록에서 검증. 2026-12-02에 직접 EIP-3009 실행 3건 추가 | [HSP payments into the pool](docs/evidence/hsp-payments-onchain-2026-12-02.json) · [Finalized HSP run](docs/evidence/e2e-hsp-testnet-2026-11-27-133832074.json) · [2026-12-02 HSP runs](docs/evidence/e2e-hsp-testnet-hsp-2026-12-02-155737521.json) ([second](docs/evidence/e2e-hsp-testnet-hsp-2026-12-02-160339982.json)) · [1 USDC runs over HSP](docs/evidence/e2e-hsp-testnet-m1-hsp-2026-12-02.json) ([second](docs/evidence/e2e-hsp-testnet-m1-hsp-2026-12-02-161751256.json)) · [EIP-3009 runs](docs/evidence/e2e-hsp-testnet-eip3009-2026-12-02.json) · [Testnet explorer, Via HSP filter](https://suupercuts.vercel.app/explorer?network=testnet) |
| HSK mainnet (177), EIP-3009 / HSK 메인넷(177), EIP-3009 | On chain, the mainnet pool holds 4 deposits, 4 shielded deals, 4 withdrawals and 1 public deal, all in USDC.e over EIP-3009. Three recorded runs each negotiated a deal (offer 0.8, counteroffer 1), settled it in the pool and withdrew 1 USDC.e. A fourth record is a 1 USDC.e public deal. The auditor verified the 2026-11-27 run's disclosure at a finalized block. One 2026-12-02 report is marked failed only on its balance check, because the buyer ended with 1 USDC.e more than it started with. Its settlement checks passed. / 온체인 메인넷 풀에는 USDC.e EIP-3009로 처리된 입금 4건, 차폐 거래 4건, 출금 4건, 공개 거래 1건이 있습니다. 기록된 실행 3건은 각각 협상(제안 0.8, 역제안 1), 풀 내 정산, 1 USDC.e 출금을 완료했고, 별도 기록 1건은 1 USDC.e 공개 거래입니다. 감사인은 2026-11-27 실행의 공개 자료를 최종 확정 블록에서 검증했습니다. 2026-12-02 보고서 1건은 잔액 검사에서만 실패로 표시됩니다. 구매자가 시작 때보다 1 USDC.e를 더 보유하고 끝났기 때문이며, 정산 검사는 통과했습니다. | [2026-11-27 run, finalized](docs/evidence/e2e-hsk-mainnet-m1-2026-11-27.json) · [2026-12-02 run](docs/evidence/e2e-hsk-mainnet-m1-2026-12-02-111313821.json) · [2026-12-02 run](docs/evidence/e2e-hsk-mainnet-m1-2026-12-02.json) · [Public deal](docs/evidence/public-deal-hsk-mainnet-2026-12-02.json) · [Mainnet explorer](https://suupercuts.vercel.app/explorer?network=mainnet) |

The runs were recorded from 2026-11-27 to 2026-12-02. The finalized testnet report also records the HSP order IDs and the automated plaintext leak check. The HSP payment list was read from the chain on 2026-12-02. On testnet, the explorer's **Via HSP** filter shows the HSP payments made into the current pool. See the [judge guide](JUDGES.md#settlement-evidence) for transaction references.

**한국어 · 정산 증거**

실행은 2026년 11월 27일부터 12월 2일까지 기록했습니다. 최종 확정 테스트넷 보고서에는 HSP 주문 식별자와 자동 평문 노출 검사 결과도 포함되어 있습니다. HSP 결제 목록은 2026년 12월 2일에 체인에서 읽었으며, 테스트넷 익스플로러의 **HSP 경유** 필터에서 현재 풀로 들어온 HSP 결제를 확인할 수 있습니다. 트랜잭션은 [심사 안내](JUDGES.md#settlement-evidence)에서 확인할 수 있습니다.

## Quick start

Start with the read-only pool explorer and compare shielded transfers with public settlement records. Install the published CLI or MCP server with Node.js 24 and pnpm. For a full local run with the HSP emulator, follow [Run it locally](#run-it-locally). The [runbook](docs/runbook.md#agent-homes-cli) covers hosted testnet buyer setup.

**한국어 · 빠른 시작**

읽기 전용 풀 익스플로러에서 차폐 이전과 공개 정산 기록을 비교할 수 있습니다. Node.js 24와 pnpm으로 공개 CLI 또는 MCP 서버를 설치할 수 있습니다. HSP 에뮬레이터를 포함한 전체 실행은 [로컬 실행](#run-it-locally)을 참고하세요. 호스팅된 테스트넷에 연결할 구매자 설정은 [운영 가이드](docs/runbook.md#agent-homes-cli)에 있습니다.

## Published packages

```sh
pnpm add -g --ignore-scripts @supercuts-seoul/cli @supercuts-seoul/mcp
supercuts --version
```

The published packages bundle the CLI and MCP commands. Use `supercuts` from a terminal and `supercuts-mcp` with an [MCP client](agents/examples/claude-code.md). To build an integration, install the SDK packages you need with `pnpm add`. Shielded proof generation requires the pinned proving artifacts from the GitHub release using authenticated `gh`, or from a mirror. See [Run it locally](#run-it-locally).

**한국어 · 공개 패키지**

터미널에서는 `supercuts`를, [MCP 클라이언트](agents/examples/claude-code.md)에서는 `supercuts-mcp`를 사용하세요. 연동 코드를 작성하려면 필요한 SDK 패키지를 `pnpm add`로 설치하세요. 차폐 증명을 만들려면 인증된 GitHub 릴리스 또는 미러에서 해시가 고정된 증명 아티팩트를 받아야 합니다. [로컬 실행](#run-it-locally)을 참고하세요.

| Use / 용도 | npm packages / npm 패키지 |
| --- | --- |
| CLI | [`@supercuts-seoul/cli`](https://www.npmjs.com/package/@supercuts-seoul/cli) · `0.1.2` |
| MCP server / MCP 서버 | [`@supercuts-seoul/mcp`](https://www.npmjs.com/package/@supercuts-seoul/mcp) · `0.1.0` |
| TypeScript SDK | [`core`](https://www.npmjs.com/package/@supercuts-seoul/core), [`coordinator`](https://www.npmjs.com/package/@supercuts-seoul/coordinator), [`evm`](https://www.npmjs.com/package/@supercuts-seoul/evm), [`hsp`](https://www.npmjs.com/package/@supercuts-seoul/hsp), [`prover`](https://www.npmjs.com/package/@supercuts-seoul/prover), [`shielded`](https://www.npmjs.com/package/@supercuts-seoul/shielded), [`store`](https://www.npmjs.com/package/@supercuts-seoul/store), [`transport`](https://www.npmjs.com/package/@supercuts-seoul/transport) · `0.1.0` each / 각각 `0.1.0` |

## Deployments

| Network / 네트워크 | Pool / 풀 | Passport / 패스포트 | Asset and rail / 자산 및 결제 방식 |
| --- | --- | --- | --- |
| HSK mainnet (177) | [`0x177FDb3db55BEeBb82E57D195DedaE8FD876c123`](https://hsk.blockscout.com/address/0x177FDb3db55BEeBb82E57D195DedaE8FD876c123) | [`0x0e5f5977Ffb5D51f7e780dd8B9D8D64053948A5e`](https://hsk.blockscout.com/address/0x0e5f5977Ffb5D51f7e780dd8B9D8D64053948A5e) | USDC.e · EIP-3009 |
| HSK testnet (133), `hsp-testnet` | [`0x6BB40C8486C03BF62F218235f9DFcE333A28886b`](https://testnet-explorer.hskchain.net/address/0x6BB40C8486C03BF62F218235f9DFcE333A28886b) | [`0x44D87c090Bb1332Be5A639be5CdfB53225Abdf5A`](https://testnet-explorer.hskchain.net/address/0x44D87c090Bb1332Be5A639be5CdfB53225Abdf5A) | Organizer USDC · HSP QA or EIP-3009 / 주최 측 USDC · HSP QA 또는 EIP-3009 |

The [deployment manifests](config/deployments/) pin addresses and artifact hashes. The HSP deployment and mock-token smoke deployment use separate pools on chain 133.

**한국어 · 배포**

[배포 매니페스트](config/deployments/)에서 주소와 아티팩트 해시를 확인할 수 있습니다. 체인 133에서 HSP 배포와 모의 토큰 스모크 테스트 배포는 서로 다른 풀을 사용합니다.

## Workspace

| Path / 경로 | Responsibility / 역할 |
| --- | --- |
| [`contracts/evm/`](contracts/evm/) | Pool, deposit vaults, passport / 풀, 입금 금고, 패스포트 |
| [`circuits/`](circuits/) | Groth16 deposit, transfer and withdrawal circuits / Groth16 입금·이전·출금 회로 |
| [`sdk/`](sdk/) | Transport, coordination, proofs, chain and storage adapters / 메시지 전송, 거래 조율, 증명, 체인 및 저장소 어댑터 |
| [`mcp-server/`](mcp-server/), [`packaging/supercuts-cli/`](packaging/supercuts-cli/) | Role-scoped tools and CLI / 역할별 도구 및 CLI |
| [`services/`](services/), [`web/`](web/) | Relayer, demo sellers, landing page and explorer / 릴레이어, 시연용 판매자, 소개 페이지 및 익스플로러 |
| [`config/`](config/), [`docs/`](docs/) | Deployments, artifact pins, guides and evidence / 배포, 아티팩트 해시, 가이드 및 증거 |

**한국어 · 저장소 구성**

온체인 계약과 증명 회로는 각각 `contracts/evm/`과 `circuits/`에 있으며, 실행 계층과 사용자 도구는 `sdk/`, `mcp-server/`, `packaging/`에 있습니다. 배포 설정과 검증 기록은 `config/`와 `docs/`에서 확인할 수 있습니다.

## Core architecture

The buyer and auditor run locally with PGlite. Hosted sellers and the relayer use separate Postgres roles and schemas. The buyer and seller exchange encrypted offers directly. Proof generation and seller spend secrets stay on owner-controlled machines, while the relayer submits pool transactions.

**한국어 · 핵심 아키텍처**

구매자와 감사인은 로컬에서 PGlite를 사용합니다. 호스팅된 판매자와 릴레이어는 서로 다른 Postgres 역할과 스키마를 사용합니다. 구매자와 판매자는 암호화된 제안을 직접 주고받습니다. 증명 생성과 판매자의 지출 비밀값은 소유자가 관리하는 기기에 남으며, 풀 트랜잭션은 릴레이어가 제출합니다.

[Architecture / 아키텍처](ARCHITECTURE.md)

[Agent guide / 에이전트 가이드](AGENT.md)

## Payment workflow

1. **Prefund.** Fund a deterministic vault with 1, 5, 10, 50 or 100 units of the settlement asset and claim the deposit as a private note. HSP funds the testnet vault. On mainnet the relayer submits the buyer's EIP-3009 authorization.
2. **Discover and agree.** Check the seller's passport, negotiate in the encrypted channel, and sign the agreement.
3. **Settle and deliver.** A local proof spends one input note, creates a seller note and keeps buyer change. The seller checks the transfer before delivery.
4. **Withdraw and disclose.** The seller's owner can withdraw in fixed amounts and keep the remainder private. Either participant can encrypt one deal's evidence for an auditor.

**한국어 · 결제 흐름**

1. **사전 예치.** 결정론적 금고에 정산 자산 1, 5, 10, 50, 100 단위 중 하나를 입금하고 비공개 노트로 청구합니다. 테스트넷에서는 HSP를 사용하고, 메인넷에서는 릴레이어가 구매자의 EIP-3009 승인 서명을 제출합니다.
2. **검색 및 합의.** 판매자의 패스포트를 확인하고 암호화 채널에서 협상한 뒤 합의서에 서명합니다.
3. **정산 및 납품.** 로컬에서 생성한 증명으로 입력 노트 한 개를 소비해 판매자 노트를 만들고 구매자 잔돈을 남깁니다. 판매자는 이전을 검증한 후 결과물을 전달합니다.
4. **출금 및 공개.** 판매자 소유자는 정해진 금액 단위로 출금하고 잔액은 비공개로 보관할 수 있습니다. 거래 당사자는 거래 한 건의 증거를 감사인에게 암호화해 전달할 수 있습니다.

## Tech stack

| Layer / 계층 | Stack / 기술 구성 |
| --- | --- |
| Agent tools / 에이전트 도구 | TypeScript SDK, Node.js CLI, MCP |
| Settlement / 정산 | Solidity and Foundry on HashKey Chain / HashKey Chain의 Solidity 및 Foundry |
| Proofs / 증명 | Circom, Groth16 on BN254, snarkjs, optional RapidSnark / Circom, BN254 기반 Groth16, snarkjs, 선택적 RapidSnark |
| State / 상태 저장 | PGlite for local roles, Postgres on Supabase for hosted services / 로컬 역할은 PGlite, 호스팅 서비스는 Supabase Postgres |
| Hosting / 호스팅 | Render for relayer and sellers, Next.js on Vercel for the web / 릴레이어와 판매자는 Render, 웹은 Vercel의 Next.js |

**한국어 · 기술 스택**

TypeScript 기반 에이전트 도구가 Solidity 계약과 연동합니다. Circom으로 만든 회로의 증명은 로컬에서 생성하며, 실행 상태는 로컬 또는 호스팅 환경에 맞는 Postgres 계열 저장소에 기록합니다.

## Run it locally

Use Node 24, pnpm, Docker, and Foundry (`anvil`, `forge`). Install [forge-std v1.9.7](docs/decisions.md#environment) on a fresh checkout. The proof installer checks hashes and uses authenticated `gh` for the release marked private in the manifest. A mirror of the same assets can be supplied with `--base-url "$ARTIFACTS_URL"`.

**한국어 · 로컬 실행**

Node 24, pnpm, Docker, Foundry(`anvil`, `forge`)가 필요합니다. 새로 체크아웃했다면 [forge-std v1.9.7](docs/decisions.md#environment)을 설치하세요. 증명 아티팩트 설치 도구는 해시를 검증하며, 매니페스트에 비공개로 표시된 릴리스에는 인증된 `gh`를 사용합니다. 동일한 파일을 제공하는 미러는 `--base-url "$ARTIFACTS_URL"`로 지정할 수 있습니다.

```sh
pnpm install
SUPERCUTS_ARTIFACTS_DIR="$PWD/circuits/build/release" node packaging/supercuts-cli/src/main.ts proofs install
pnpm test:infra:up
pnpm e2e:local
```

## Trust and security

The shielded transfer omits the deal amount and a direct buyer-to-seller payment from the chain. Funding, fixed deposit and withdrawal amounts, payout addresses, and timing remain visible. Correlation is possible in a small pool. The pool has no admin, pause or upgrade path. The separate passport attester can set tiers and write public settlement records. The proof setup and contracts are unaudited and intended for the hackathon demo.

**한국어 · 신뢰 및 보안**

차폐 이전에서는 거래 금액과 구매자에서 판매자로 직접 지급한 기록이 체인에 공개되지 않습니다. 자금 조달, 정액 입출금, 지급 주소와 시점은 공개되며, 풀이 작으면 거래 간 연관성을 추정할 수 있습니다. 풀에는 관리자 권한과 일시정지·업그레이드 경로가 없습니다. 별도의 패스포트 증명자는 등급을 설정하고 공개 정산을 기록할 수 있습니다. 증명 초기 설정과 계약은 외부 감사를 거치지 않았으며 해커톤 시연용입니다.

[Privacy model / 프라이버시 모델](docs/privacy-model.md) · [Security notes / 보안 참고 사항](docs/security.md) · [Integration feedback / 연동 피드백](FEEDBACK.md)

## License

Apache-2.0. Third-party notices are included in [LICENSE](LICENSE).

**한국어 · 라이선스**

Apache-2.0을 적용합니다. 제3자 저작권 및 라이선스 고지는 [LICENSE](LICENSE)에 포함되어 있습니다.
