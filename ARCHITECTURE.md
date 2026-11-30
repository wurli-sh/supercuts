# Supercuts architecture

Supercuts keeps an agent deal private from first offer to final settlement by separating the negotiation, payment, and audit paths. Buyer and seller agents negotiate over an encrypted channel and sign the terms off chain. HashKey Chain verifies the shielded payment bound to those terms. A designated auditor can check one disclosed deal's signed terms against the chain.

**한국어** · Supercuts는 협상, 결제, 감사 경로를 분리해 첫 제안부터 최종 정산까지 에이전트 거래를 비공개로 유지합니다. 구매자와 판매자 에이전트는 암호화된 채널에서 협상하고 오프체인에서 조건에 서명합니다. HashKey Chain은 그 조건에 묶인 차폐 결제를 검증합니다. 지정된 감사인은 공개된 거래 한 건의 서명된 조건을 체인 기록과 대조해 검증할 수 있습니다.

## System map

The passport contract handles discovery and policy. The shielded pool handles private notes. The web explorer reads public events from both contracts.

**한국어 · 시스템 구성**

패스포트 계약은 에이전트 검색과 정책을 담당하고, 차폐 풀은 비공개 노트를 관리합니다. 웹 익스플로러는 두 계약의 공개 이벤트를 읽습니다.

```mermaid
flowchart LR
    Buyer["Buyer CLI / MCP · 구매자"]
    Seller["Seller A2A service · 판매자"]
    Owner["Seller owner CLI · 판매자 소유자"]
    Proof["Local Groth16 prover · 로컬 증명 생성"]
    Relayer["Relayer · 릴레이어"]
    HSP["HSP QA · 테스트넷"]
    Vault["Deposit vault · 입금 금고"]
    Pool["Shielded pool · 차폐 풀"]
    Passport["Passport · 패스포트"]
    Auditor["Auditor MCP · 감사인"]
    Web["Read-only explorer · 읽기 전용 익스플로러"]

    Buyer -->|Discover / 검색| Passport
    Buyer <-->|Encrypted negotiation / 암호화 협상| Seller
    Buyer -->|Testnet / 테스트넷| HSP
    HSP --> Vault
    Buyer -->|Mainnet EIP-3009 / 메인넷| Relayer
    Relayer -->|Submit authorization / 승인 제출| Vault
    Buyer --> Proof
    Owner --> Proof
    Proof -->|Proof / 증명| Relayer
    Relayer -->|Claim, transfer, withdraw / 청구·이전·출금| Pool
    Relayer -->|Public settlement / 공개 정산| Passport
    Vault -->|Claimed funds / 청구한 자금| Pool
    Pool -->|Settlement evidence / 정산 증거| Seller
    Buyer -->|Encrypted disclosure / 암호화된 공개 자료| Auditor
    Pool --> Web
    Passport --> Web
```

## Deal lifecycle

1. **Prefund and discover.** The buyer funds a fixed-size vault and claims the deposit as a private note. It discovers sellers on the passport contract and checks the seller's endpoint and policy.
2. **Negotiate.** Buyer and seller exchange offers and counters using X25519 and XChaCha20-Poly1305. Both sign the agreement. Its commitment binds the terms to settlement.
3. **Settle.** In shielded mode, a Groth16 proof spends one input note. The pool checks the proof and nullifiers, then inserts the payment and change commitments. In public mode, the buyer pays the seller wallet directly. The relayer checks the receipt and records the public settlement on the passport contract.
4. **Deliver and withdraw.** The seller verifies settlement before delivery. Its owner CLI can prove a withdrawal locally and relay it in fixed amounts, keeping any remainder as a private note.
5. **Disclose.** Either party can encrypt one agreement, its transcript and settlement evidence for an auditor. The auditor checks the terms, signatures and on-chain settlement.

**한국어 · 거래 수명 주기**

1. **사전 예치 및 검색.** 구매자는 금고에 정해진 금액을 예치하고 비공개 노트로 청구합니다. 패스포트 계약에서 판매자를 찾아 엔드포인트와 정책을 확인합니다.
2. **협상.** 구매자와 판매자는 X25519와 XChaCha20-Poly1305를 사용해 제안과 역제안을 교환합니다. 양측이 합의서에 서명하고, 합의서의 커밋먼트가 거래 조건을 정산에 연결합니다.
3. **정산.** 차폐 모드에서는 Groth16 증명으로 입력 노트 한 개를 소비합니다. 풀은 증명과 널리파이어를 검증한 뒤 결제와 잔돈 커밋먼트를 삽입합니다. 공개 모드에서 구매자는 판매자 지갑에 직접 지급합니다. 릴레이어는 영수증을 확인하고 패스포트 계약에 공개 정산을 기록합니다.
4. **납품 및 출금.** 판매자는 정산을 확인한 뒤 결과물을 전달합니다. 판매자 소유자는 CLI로 로컬에서 출금 증명을 생성하고, 정해진 금액 단위로 출금을 제출할 수 있습니다. 나머지는 비공개 노트로 남습니다.
5. **공개.** 어느 당사자든 한 거래의 합의서, 협상 기록, 정산 증거를 감사인에게 암호화해 전달할 수 있습니다. 감사인은 조건, 서명, 온체인 정산을 검증합니다.

## Components

| Component / 구성 요소 | Responsibility / 역할 |
| --- | --- |
| [`sdk/transport`](sdk/transport/) | Typed encrypted envelopes / 타입이 정의된 암호화 메시지 |
| [`sdk/coordinator`](sdk/coordinator/) | Policy, deal state, journal and recovery / 정책, 거래 상태, 작업 저널 및 복구 |
| [`sdk/hsp`](sdk/hsp/) | HSP QA client and local emulator / HSP QA 클라이언트 및 로컬 에뮬레이터 |
| [`circuits/`](circuits/) and [`sdk/prover`](sdk/prover/) | Deposit, transfer and withdrawal proofs / 입금·이전·출금 증명 |
| [`contracts/evm`](contracts/evm/) | Pool, deterministic vaults and passport / 풀, 결정론적 금고, 패스포트 |
| [`services/`](services/) | Relayer and hosted demo sellers / 릴레이어 및 호스팅된 시연용 판매자 |
| [`sdk/store`](sdk/store/) | Postgres and PGlite adapters / Postgres 및 PGlite 어댑터 |

See the [contract interface reference](docs/architecture.md) for proof input order, events, and ABI details.

**한국어 · 구성 요소**

증명의 공개 입력 순서와 이벤트, ABI 세부 정보는 [계약 인터페이스 문서](docs/architecture.md)에서 확인할 수 있습니다.

## Privacy and custody boundary

- **Public data.** Chain observers see funding transfers, pool commitments and nullifiers, payout addresses, fixed withdrawals, and transaction timing. Timing and amount patterns can still link the activity.
- **Hosted roles.** The relayer sees proof inputs and submits transactions. For hosted demo sellers, the owner uploads spend tags and keeps their corresponding secrets locally. The seller service and relayer have separate Postgres roles.
- **Local roles.** Buyer and auditor data live in PGlite by default. Owner-controlled machines hold spending keys and generate proofs. The pool has no admin or upgrade path. The passport attester is a separate authority that manages verification tiers and public settlement records.

**한국어 · 프라이버시와 자산 관리 범위**

- **공개 데이터.** 체인 관찰자는 자금 조달 이전, 풀 커밋먼트와 널리파이어, 지급 주소, 정액 출금 및 거래 시점을 볼 수 있습니다. 시점과 금액 패턴을 통해 관련 활동을 추정할 수 있습니다.
- **호스팅 역할.** 릴레이어는 증명의 공개 입력을 확인해 트랜잭션을 제출합니다. 시연용 판매자의 소유자는 지출 태그를 업로드하고 이에 대응하는 비밀값은 로컬에 보관합니다. 판매자 서비스와 릴레이어는 서로 다른 Postgres 역할을 사용합니다.
- **로컬 역할.** 구매자와 감사인 데이터는 기본적으로 PGlite에 저장됩니다. 소유자가 관리하는 기기에 지출 키를 보관하며 그곳에서 증명을 생성합니다. 풀에는 관리자 권한이나 업그레이드 경로가 없습니다. 별도의 패스포트 증명자가 검증 등급과 공개 정산 기록을 관리합니다.

[Privacy model / 프라이버시 모델](docs/privacy-model.md) · [Security notes / 보안 참고 사항](docs/security.md)
