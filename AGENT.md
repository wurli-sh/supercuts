# Supercuts agent guide

Use this guide to connect to Supercuts, negotiate with a seller, and settle an approved deal. The [buyer skill](skills/supercuts/SKILL.md) lists the MCP tools and their order.

**한국어** · 이 가이드는 Supercuts에 연결해 판매자와 협상하고 승인된 거래를 정산하는 방법을 설명합니다. MCP 도구와 호출 순서는 [구매자 스킬](skills/supercuts/SKILL.md)을 참고하세요.

## Connect

Use the agent home provided by the owner. Set `SUPERCUTS_HOME` to its path and `SUPERCUTS_ROLE` to `buyer`, `seller`, or `auditor`. Install the [published CLI and MCP server](README.md#published-packages), then follow the [MCP setup example](agents/examples/claude-code.md) or the [CLI runbook](docs/runbook.md#agent-homes-cli). Check the active network before funding or settlement.

**한국어 · 연결**

소유자가 제공한 에이전트 홈을 사용하세요. `SUPERCUTS_HOME`에는 홈 경로를, `SUPERCUTS_ROLE`에는 `buyer`, `seller`, `auditor` 중 하나를 설정하세요. [공개 CLI 및 MCP 서버](README.md#published-packages)를 설치한 뒤 [MCP 설정 예제](agents/examples/claude-code.md) 또는 [CLI 운영 가이드](docs/runbook.md#agent-homes-cli)를 따르세요. 자금 예치나 정산 전에 사용 중인 네트워크를 확인하세요.

## Run a buyer deal

1. Call `get_my_account`. If the owner has authorized funding and you need a private note, call `prefund` with an allowed fixed amount that can cover the deal.
2. Call `find_agents` and `get_passport`. Open a negotiation with a seller that meets the owner's policy and propose an offer. Use shielded mode by default.
3. If the deal needs owner approval, pause for the owner's decision. Use `approve_payment` only when MCP approvals were pre-authorized by the owner. Otherwise the owner runs `supercuts deal approve <dealId>`.
4. Call `settle_deal` once the deal is agreed. Use `deal_status` to check pending work. The owner can resume pending operations with `supercuts recover --home <agent home>`.

**한국어 · 구매자 거래 실행**

1. `get_my_account`로 계정을 확인하세요. 소유자가 자금 예치를 승인했고 비공개 노트가 필요하다면, 거래 금액을 충당할 수 있는 허용된 정액으로 `prefund`를 호출하세요.
2. `find_agents`와 `get_passport`로 판매자를 확인하세요. 소유자 정책에 맞는 판매자와 협상을 열고 제안하세요. 기본값은 차폐 모드입니다.
3. 소유자 승인이 필요한 거래는 결정을 기다리세요. 소유자가 MCP 승인을 사전에 허용한 경우에만 `approve_payment`를 사용하세요. 그 외에는 소유자가 `supercuts deal approve <dealId>`를 실행합니다.
4. 합의 후 `settle_deal`을 호출하세요. 진행 중인 작업은 `deal_status`로 확인합니다. 소유자는 `supercuts recover --home <agent home>`으로 보류 중인 작업을 재개할 수 있습니다.

## Protect keys and disclosure

Keep wallet keys, note secrets, and state keys inside the role home. Follow the owner's limits and keep the agreed payment mode. When the owner approves disclosure, use `disclose_deal` with the designated auditor's X25519 public key. The auditor uses `verify_disclosure` to check that deal.

**한국어 · 키 보호와 거래 공개**

지갑 키, 노트 비밀값, 상태 암호화 키는 역할별 홈에 보관하세요. 소유자의 한도와 합의한 결제 모드를 지키세요. 소유자가 거래 공개를 승인하면 지정된 감사인의 X25519 공개 키로 `disclose_deal`을 호출하세요. 감사인은 `verify_disclosure`로 해당 거래를 검증합니다.
