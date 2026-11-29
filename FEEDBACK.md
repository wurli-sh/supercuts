# Integration feedback

Engineering notes from integrating HashKey's Agentic Payment MCP with Supercuts. Each item describes what we observed in the recorded QA runs, how our client handled it, and what would make another integration easier.

**한국어** · Supercuts에 HashKey의 Agentic Payment MCP를 연동하며 정리한 기술 피드백입니다. 각 항목에는 QA 실행에서 확인한 동작, 클라이언트의 대응 방식, 이후 연동 작업을 쉽게 하기 위한 제안을 담았습니다.

## How we use HSP

The buyer calls `get_chain_config`, creates an order, checks the recipient and prepared EIP-712 authorization, signs, submits, and polls for status. For shielded funding the recipient is a deterministic deposit vault. For a public deal it is the seller's wallet. The relayer and seller verify settlement from on-chain receipts.

**한국어 · HSP 사용 방식**

구매자는 `get_chain_config`를 호출해 주문을 생성하고, 수취인과 준비된 EIP-712 승인 데이터를 검증한 뒤 서명·제출하고 상태를 조회합니다. 차폐 자금 조달에서는 결정론적 입금 금고가 수취인이며, 공개 거래에서는 판매자 지갑이 수취인입니다. 릴레이어와 판매자는 온체인 영수증으로 정산을 검증합니다.

[Integration guide / 연동 가이드](docs/hsp-integration.md) · [QA tool schemas / QA 도구 스키마](docs/evidence/hsp-tools-2026-11-27.json)

## 1. QA access and egress IP

**Observed.** A changing public IP interrupted QA access. Even after switching to a fixed egress IP, the team received HTTP 403 responses before a successful check on 2026-11-27.

**Our approach.** We routed HSP calls through an allowlisted static-IP tunnel and checked the effective outbound IP before opening a session. The access script stops after an earlier 403 and waits for confirmation before another attempt.

**Request.** Provide a way to confirm that an allowlist entry is active and distinguish an IP mismatch from a pending activation in the 403 response.

**한국어 · QA 접근과 송신 IP**

**관찰.** 공인 IP가 바뀌면서 QA 접근이 중단됐습니다. 고정 송신 IP로 전환한 뒤에도 HTTP 403이 반환됐으며, 2026년 11월 27일에 접근을 확인했습니다.

**대응.** HSP 호출을 허용 목록에 등록된 고정 IP 터널로 보내고, 세션을 시작하기 전에 실제 송신 IP를 확인합니다. 이전에 403을 받은 경우 접근 스크립트는 중단하고, 재시도 전에 등록 확인을 기다립니다.

**제안.** 등록한 IP의 활성화 상태를 확인할 수 있게 하고, IP 불일치와 활성화 대기 상태를 403 응답에서 구분해 주세요.

[QA access record / QA 접근 기록](docs/decisions.md#static-ip-hsp-egress-host-d-38-2026-11-25)

## 2. Response shapes and signing examples

**Observed.** The live `submit_payment` status arrived under `data.metadata`. `query_payment` exposed the status and nested the transaction hash under `payment.tx_signature`. The prepared EIP-712 domain used a hex chain ID and included `types.EIP712Domain`.

**Our approach.** We updated the client and emulator together and replay the saved QA response through the adapter in a fixture test.

**Request.** Publish a versioned request and response example for each payment tool. Include a Node.js EIP-712 signing example that shows how to handle the domain and recover the on-chain transaction hash.

**한국어 · 응답 구조와 서명 예제**

**관찰.** 실제 `submit_payment` 응답의 상태는 `data.metadata` 아래에 있었습니다. `query_payment`는 상태를 제공하며 트랜잭션 해시는 `payment.tx_signature`에 포함했습니다. 준비된 EIP-712 도메인에는 16진수 체인 ID와 `types.EIP712Domain`이 포함됐습니다.

**대응.** 클라이언트와 에뮬레이터를 함께 수정했으며, 저장한 QA 응답을 고정 테스트 데이터로 사용해 어댑터 동작을 검증합니다.

**제안.** 결제 도구별로 버전이 명시된 요청·응답 예제를 공개해 주세요. 도메인 처리와 온체인 트랜잭션 해시 확인을 보여 주는 Node.js EIP-712 서명 예제도 있으면 좋겠습니다.

[Live response fixture / 실제 응답 테스트 픽스처](sdk/hsp/test/live-fixture.test.ts) · [First payment / 첫 결제](docs/evidence/hsp-payment-2026-11-27.json)

## 3. Quote totals and status recovery

**Observed.** The first 1 USD test order quoted 1.000211 USDC with `gas_fee_advanced: false`. That distinction matters for a fixed-size deposit vault. An ambiguous submit also needs a known recovery path, because creating a new order can result in a second payment.

**Our approach.** The buyer checks the quoted token, recipient and total before signing. It accepts a bounded surplus above the fixed deposit, journals the flow ID before submission, and queries the existing flow when the submit result is uncertain. The pool credits the fixed amount and holds any surplus as unaccounted dust.

**Request.** Include worked examples for both gas-fee modes. Document the relation between the cart amount, quoted token total and signed authorization value. For each payment status and expiry error, document when clients should query, prepare again, or stop.

**한국어 · 견적 총액과 상태 복구**

**관찰.** 첫 1 USD 테스트 주문에서 `gas_fee_advanced: false`일 때 견적은 1.000211 USDC였습니다. 정해진 금액을 청구하는 입금 금고에서는 이 차이가 중요합니다. 제출 응답이 모호할 때 새 주문을 생성하면 이중 결제가 발생할 수 있으므로 복구 절차도 필요합니다.

**대응.** 구매자는 서명 전에 견적의 토큰, 수취인, 총액을 검증합니다. 고정 예치금보다 높은 금액은 정해진 한도까지만 허용합니다. 제출 전에 흐름 ID를 기록하고, 제출 결과가 불확실하면 기존 흐름의 상태를 조회합니다. 풀은 고정 금액을 적립하고 초과분은 회계에 반영하지 않은 잔여분으로 보관합니다.

**제안.** 두 가지 가스 수수료 모드의 계산 예시를 제공해 주세요. 장바구니 금액, 토큰 견적 총액, 서명한 승인 금액의 관계를 문서화하고, 각 결제 상태와 만료 오류에서 상태 조회, 승인 재준비, 중단 중 무엇을 해야 하는지 안내해 주세요.

[Payment record / 결제 기록](docs/evidence/hsp-payment-2026-11-27.json) · [Funding coordination / 자금 조달 로직](sdk/coordinator/src/funding.ts)
