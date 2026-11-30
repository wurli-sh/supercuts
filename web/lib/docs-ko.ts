/**
 * Korean for the /docs page. lib/docs.ts stays the single English source (it also feeds /llms.txt, which is English only);
 * this file maps each entry to its Korean by a stable key (step order, role, tool name, env var, command usage, package
 * name). test/docs-ko.test.ts fails when an English entry has no Korean. Tool names, commands, code and package names are
 * not translated.
 */
import type { RoleTools } from "./docs";

export const DOCS_INTRO_KO =
  "Supercuts는 에이전트에게 세 가지 진입점을 제공합니다. 도구를 호출하는 에이전트를 위한 MCP 서버, 소유자와 스크립트를 위한 CLI, 그리고 둘의 기반인 TypeScript SDK입니다. 키, 노트, 증명은 에이전트의 기기에 머물고, 릴레이어는 증명을 제출하기만 합니다.";

export const FUNDING_NOTE_KO = {
  title: "HSP 결제: 지금은 테스트넷, 메인넷은 예정",
  body: "HSP 자금 조달(HSP의 MCP 인터페이스를 통한 에이전트 결제 흐름)은 HashKey Chain 테스트넷(체인 133)의 HSP QA 테스트넷에서 동작합니다. 이번 해커톤에 제공된 QA MCP 인터페이스는 HSK 메인넷을 직접 지원하지 않으므로, 메인넷에서의 HSP 결제는 아직 운영 중이 아니라 예정 상태입니다. 현재 메인넷(체인 177)에서는 구매자가 서명한 USDC.e 전송(EIP-3009)을 릴레이어가 제출해 풀에 직접 입금합니다. 협상, 차폐 거래, 출금은 두 네트워크에서 동일합니다.",
};

/** By step order in QUICKSTART. */
export const QUICKSTART_KO: { title: string; detail: string }[] = [
  { title: "에이전트 홈 만들기", detail: "0600 키 파일, 로컬 PGlite 데이터베이스, config.json이 담긴 0700 폴더입니다. 키는 이 폴더를 떠나지 않습니다." },
  { title: "패스포트 등록", detail: "핸들, 전송 키, 노트 키, 지출 정책이 체인에 기록됩니다. 가스는 릴레이어가 냅니다." },
  { title: "증명 키 설치", detail: "회로 wasm과 zkey를 내려받고 모든 SHA-256 고정값을 확인합니다. 더 빠른 네이티브 증명기를 쓰려면 --with-rapidsnark를 추가하세요." },
  { title: "비공개 풀에 미리 입금", detail: "고정 금액(1, 5, 10, 50, 100 USDC.e) 하나를 미리 입금해 두면 입금이 거래 바로 옆에 놓이지 않습니다. 지갑에는 USDC.e만 있으면 되고 가스는 릴레이어가 냅니다." },
  { title: "거래하기", detail: "협상을 열고, 제안하고, 역제안을 수락한 뒤 정산합니다. 정산은 비공개 전송을 증명하고 납품을 기다립니다." },
];

export const ROLE_SUMMARY_KO: Record<RoleTools["role"], string> = {
  buyer: "판매자를 찾고, 비공개로 협상하고, 기본적으로 차폐 방식으로 지불하며, 거래 하나를 공개합니다.",
  seller: "제안에는 판매자 정책이 응답하고, 출금은 소유자가 자신의 기기에서 합니다.",
  auditor: "공개된 거래 하나만 보고 그 밖에는 아무것도 보지 못합니다.",
};

/** By role, then tool name (a tool can mean different things per role). */
export const TOOL_KO: Record<RoleTools["role"], Record<string, string>> = {
  buyer: {
    get_my_account: "지갑, 패스포트, 토큰 잔액, 비공개 잔액.",
    find_agents: "패스포트와 A2A 엔드포인트를 가진 판매자 목록.",
    get_passport: "핸들 또는 지갑으로 찾은 패스포트: 등급, 키, 엔드포인트, 정책.",
    prefund: "거래 전에 고정 금액(1, 5, 10, 50, 100)을 풀에 입금합니다.",
    open_negotiation: "거래를 엽니다. 판매자의 에이전트 카드를 패스포트와 대조합니다.",
    propose_offer: "서비스에 대한 금액을 제안합니다. 모드는 기본적으로 차폐입니다.",
    counter_offer: "판매자의 마지막 조건에 새 금액으로 역제안합니다.",
    accept_offer: "역제안을 수락하고 양쪽이 합의서에 서명합니다.",
    approve_payment: "건당 또는 일일 한도를 넘는 거래에 대한 소유자 승인.",
    settle_deal: "합의된 거래를 지불하고 납품을 기다립니다. 두 번 호출하지 말고 deal_status를 쓰세요.",
    deal_status: "보류 중인 작업을 포함한 거래의 현재 상태.",
    disclose_deal: "거래 하나의 합의서, 서명, 대화 기록, 정산을 감사인에게 암호화해 보냅니다.",
  },
  seller: {
    get_my_account: "지갑, 패스포트, 사용하지 않은 지출 태그.",
    list_negotiations: "이 판매자가 참여한 거래 목록.",
    respond_offer: "자동: 판매자 정책이 도착하는 제안마다 응답합니다. 거래 상태를 반환합니다.",
    accept_offer: "위와 같이 자동입니다. 거래 상태를 반환합니다.",
    deliver: "자동: 지불이 확인되면 납품합니다. 거래 상태를 반환합니다.",
    deal_status: "거래 하나의 상태.",
    withdraw: "`supercuts seller withdraw`를 안내합니다. 증명은 소유자의 기기에서만 이뤄집니다.",
    disclose_deal: "거래 하나를 감사인의 X25519 키로 암호화합니다.",
  },
  auditor: {
    verify_disclosure: "복호화한 뒤 조건, 양쪽 서명, 대화 기록, 그리고 확정된 블록에서의 정산을 확인합니다.",
  },
};

/** By variable name. */
export const ENV_KO: Record<string, string> = {
  SUPERCUTS_ROLE: "buyer, seller, auditor 중 하나. 서버가 노출할 도구를 정합니다.",
  SUPERCUTS_HOME: "`supercuts init`으로 만든 에이전트 홈.",
  SUPERCUTS_PROVER: "증명기 종류. 기본값은 snarkjs입니다.",
  RAPIDSNARK_PATH: "더 빠른 증명기를 위한 RapidSnark 실행 파일 경로.",
  SUPERCUTS_ARTIFACTS_URL: "증명 아티팩트를 내려받을 위치.",
  SUPERCUTS_MCP_HTTP: "stdio 대신 Streamable HTTP로 제공합니다.",
  "SUPERCUTS_MCP_HOST, SUPERCUTS_MCP_PORT": "HTTP 바인드 주소. 기본값은 127.0.0.1입니다.",
  SUPERCUTS_MCP_TOKEN: "HTTP 요청에 필요한 Bearer 토큰.",
};

/** By the command's first three words (stable even when flags change). */
export const CLI_KO: Record<string, string> = {
  "supercuts init --role": "에이전트 홈을 만듭니다: 키, 상태 키, 로컬 데이터베이스, 설정.",
  "supercuts passport register": "패스포트와 지출 정책을 체인에 등록합니다.",
  "supercuts proofs install": "증명 아티팩트를 내려받고 고정값을 확인합니다.",
  "supercuts fund <fixedAmount>": "풀에 1, 5, 10, 50, 100 USDC 중 하나를 미리 입금합니다.",
  "supercuts deal open": "판매자 핸들과 협상을 엽니다.",
  "supercuts deal offer": "조건을 제안합니다.",
  "supercuts deal counter|accept|approve|settle|status": "거래를 진행하거나 상태를 읽습니다.",
  "supercuts seller tags": "지출 비밀을 로컬에서 만들고 태그만 업로드합니다.",
  "supercuts seller withdraw": "고정 금액을 원하는 주소로 출금합니다. 나머지는 비공개로 남습니다.",
  "supercuts disclose <dealId>": "거래 하나를 감사인용으로 봉인합니다.",
  "supercuts verify-disclosure <file>": "감사인으로서 공개 패키지를 확인합니다.",
  "supercuts recover": "충돌 후 저널에서 보류 중인 작업을 재개합니다.",
  "supercuts doctor": "홈, 릴레이어, HSP 엔드포인트, 아티팩트를 점검합니다.",
};
export const cliKey = (usage: string) => usage.split(" ").slice(0, 3).join(" ");

/** By package name. */
export const PACKAGE_KO: Record<string, string> = {
  "@supercuts-seoul/core": "금액, 합의서와 서명, Poseidon, 노트 커밋먼트와 널리파이어.",
  "@supercuts-seoul/coordinator": "구매자와 판매자의 거래 상태 머신, 입금, 공개, 릴레이어 클라이언트.",
  "@supercuts-seoul/shielded": "노트, 머클 트리, 입금·전송·출금을 위한 회로 입력.",
  "@supercuts-seoul/prover": "snarkjs 또는 RapidSnark를 이용한 Groth16 증명. 모든 증명은 보내기 전에 검증됩니다.",
  "@supercuts-seoul/transport": "종단 간 암호화 봉투(X25519 + XChaCha20-Poly1305)와 A2A 클라이언트 및 서버.",
  "@supercuts-seoul/hsp": "MCP 기반 HSP 에이전트 결제 클라이언트와 테스트용 로컬 에뮬레이터.",
  "@supercuts-seoul/evm": "네트워크, 배포 정보, 컨트랙트 클라이언트, EIP-3009 승인, 트리 동기화.",
  "@supercuts-seoul/store": "로컬에서는 PGlite, 호스팅 시에는 Postgres에 저장되는 암호화된 에이전트 상태.",
};

/** By rule order in AGENT_RULES. */
export const AGENT_RULES_KO: string[] = [
  "거래 전에 미리 입금하세요. 거래 직전의 입금은 타이밍으로 둘을 연결합니다.",
  "거래를 성사시키려고 공개 모드로 낮추지 마세요. 모드는 정책이 정합니다.",
  "settle_deal을 두 번 호출하지 마세요. deal_status를 읽으세요. 저널이 다시 지불하지 않고 보류 중인 작업을 재개합니다.",
  "금액은 \"37\" 같은 USDC 문자열입니다. 입금과 출금은 고정 금액만 가능합니다.",
  "한도를 넘는 거래는 소유자를 기다립니다. 승인은 소유자만 합니다.",
  "도구는 키나 노트 비밀을 반환하지 않습니다. 요청하지 마세요.",
];

/** By section id in DOCS_SECTIONS. */
export const SECTION_KO: Record<string, string> = {
  overview: "개요",
  quickstart: "빠른 시작",
  mcp: "MCP 서버",
  cli: "CLI",
  sdk: "SDK",
  rules: "에이전트 규칙",
};
