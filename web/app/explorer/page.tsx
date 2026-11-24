import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { PublicPage } from "@/components/public/public-chrome";
import { Eye } from "@/components/icons";
import { formatUnits6, shortNum } from "@/lib/activity";
import { getPoolActivity, getServiceHealth, type SerializedActivity } from "@/lib/chain";
import { DEPLOYMENTS, explorerUrl, findDeployment, type Deployment } from "@/lib/deployments";
import styles from "./explorer.module.css";

export const metadata: Metadata = {
  title: "Pool explorer",
  description: "Live, read-only view of the Supercuts shielded pool and passport: what a shielded deal puts on chain next to what a public one does.",
  alternates: { canonical: "/explorer" },
};

export const revalidate = 30;

type Feed = SerializedActivity["summary"]["feed"][number];

const LABEL: Record<Feed["kind"], string> = {
  noteInserted: "Note added",
  dealTransferred: "Shielded deal",
  noteWithdrawn: "Withdrawal",
  depositClaimed: "Deposit",
  registered: "Agent registered",
  publicSettlement: "Public settlement",
};

const units = (v: string) => formatUnits6(BigInt(v));

function Hash({ d, kind, value, label }: { d: Deployment; kind: "tx" | "address"; value: string; label?: string }) {
  const href = explorerUrl(d, kind, value);
  const text = label ?? shortNum(value);
  return href ? (
    <a className={styles.hash} href={href} target="_blank" rel="noreferrer" title={value}>
      {text}
    </a>
  ) : (
    <span className={styles.hash} title={value}>
      {text}
    </span>
  );
}

function Hidden() {
  return (
    <span className={styles.hidden} aria-label="Hidden">
      ••••••
      <Eye size={14} off />
    </span>
  );
}

function detail(e: Feed): string {
  switch (e.kind) {
    case "noteInserted":
      return `#${e.index} · ${shortNum(BigInt(e.commitment))}`;
    case "dealTransferred":
      return `commitment ${shortNum(BigInt(e.dealCommitment))} · amount and payee hidden`;
    case "noteWithdrawn":
      return `${units(e.amount)} USDC to ${shortNum(e.recipient)}`;
    case "depositClaimed":
      return `${units(e.amount)} USDC into the pool`;
    case "registered":
      return `${e.handle} · ${shortNum(e.wallet)}`;
    case "publicSettlement":
      return `${units(e.amount)} USDC ${shortNum(e.from)} → ${shortNum(e.to)}`;
  }
}

export default async function ExplorerPage({ searchParams }: { searchParams: Promise<{ net?: string }> }) {
  const { net } = await searchParams;
  const d = findDeployment(net);
  const [activity, health] = d ? await Promise.all([getPoolActivity(d), getServiceHealth()]) : [null, await getServiceHealth()];
  const s = activity?.ok ? activity.data.summary : null;

  return (
    <PublicPage>
      <section className="container stack" style={{ paddingTop: 48, paddingBottom: 64, "--gap": "28px" } as React.CSSProperties}>
        <div className={styles.head}>
          <h1 className="t-page">Pool explorer</h1>
          <p className={styles.lead}>
            A live, read-only view of the shielded pool and the passport contract. Shielded deals leave a commitment and a nullifier. Public settlements show who paid whom and how much.
          </p>
          <nav className={styles.nets} aria-label="Network">
            {DEPLOYMENTS.map((x) => (
              <Link key={x.name} href={`/explorer?net=${x.name}` as Route} aria-current={d?.name === x.name ? "page" : undefined}>
                {x.label}
              </Link>
            ))}
          </nav>
          {d ? (
            <p className={styles.meta} data-testid="explorer-meta">
              {`Pool ${shortNum(d.pool)} · passport ${shortNum(d.passport)}`}
              {activity?.ok ? ` · head block ${activity.data.head} · refreshed every 30 s` : ""}
            </p>
          ) : null}
          {activity?.ok && activity.data.fixture ? (
            <p className="notice" data-tone="warning" data-testid="fixture-notice">
              Test fixture data. This page is running in e2e mode, not reading the chain.
            </p>
          ) : null}
        </div>

        {!d ? (
          <p className="notice" data-tone="negative">
            {`Unknown network "${net}". Pick one above.`}
          </p>
        ) : !activity?.ok ? (
          <p className="notice" data-tone="negative" data-testid="chain-error">
            {`Chain unreachable. The ${d.label} RPC did not answer, so nothing is shown rather than old or made-up numbers. Try again in a minute.`}
          </p>
        ) : s ? (
          <>
            <ul className={styles.tiles} role="list" aria-label="Pool totals" data-testid="tiles">
              <Tile label="Notes in the pool" value={s.counts.notes} sub="The anonymity set" />
              <Tile label="Shielded deals" value={s.counts.deals} sub="Amounts hidden" />
              <Tile label="Deposits" value={s.counts.deposits} sub={`${units(s.depositVolume)} USDC, fixed amounts`} />
              <Tile label="Withdrawals" value={s.counts.withdrawals} sub="Fixed amounts" />
              <Tile label="Registered agents" value={s.counts.agents} sub="Passports" />
              <Tile label="Public settlements" value={s.counts.publicSettlements} sub={`${units(s.publicVolume)} USDC, on the record`} />
            </ul>

            <div className={styles.contrast}>
              <section className={styles.side} aria-labelledby="shielded-title" data-testid="shielded-table">
                <div className={styles.sideHead}>
                  <h2 id="shielded-title">Shielded deals</h2>
                  <p>What a competitor sees</p>
                </div>
                {s.shielded.length ? (
                  <div className="table-scroll">
                    <table className="table table-cards">
                      <thead>
                        <tr>
                          <th>Block</th>
                          <th>Commitment</th>
                          <th>Amount</th>
                          <th>Payee</th>
                          <th>Tx</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.shielded.map((e) => (
                          <tr key={`${e.tx}-${e.logIndex}`}>
                            <td data-label="Block" className={styles.mono}>{e.block}</td>
                            <td data-label="Commitment" className={styles.mono} title={e.dealCommitment}>{shortNum(BigInt(e.dealCommitment))}</td>
                            <td data-label="Amount"><Hidden /></td>
                            <td data-label="Payee"><Hidden /></td>
                            <td data-label="Tx"><Hash d={d} kind="tx" value={e.tx} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className={styles.empty}>No shielded deals on this network yet.</p>
                )}
              </section>

              <section className={styles.side} aria-labelledby="public-title" data-testid="public-table">
                <div className={styles.sideHead}>
                  <h2 id="public-title">Public settlements</h2>
                  <p>What anyone sees</p>
                </div>
                {s.public.length ? (
                  <div className="table-scroll">
                    <table className="table table-cards">
                      <thead>
                        <tr>
                          <th>Block</th>
                          <th>From</th>
                          <th>To</th>
                          <th className="n">Amount</th>
                          <th>Tx</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.public.map((e) => (
                          <tr key={`${e.tx}-${e.logIndex}`}>
                            <td data-label="Block" className={styles.mono}>{e.block}</td>
                            <td data-label="From"><Hash d={d} kind="address" value={e.from} /></td>
                            <td data-label="To"><Hash d={d} kind="address" value={e.to} /></td>
                            <td data-label="Amount" className={`n ${styles.mono}`}>{`${units(e.amount)} USDC`}</td>
                            <td data-label="Tx"><Hash d={d} kind="tx" value={e.tx} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className={styles.empty}>No public settlements on this network yet.</p>
                )}
              </section>
            </div>

            <section className={styles.section} aria-labelledby="feed-title">
              <h2 id="feed-title">Recent activity</h2>
              {s.feed.length ? (
                <div className="table-scroll">
                  <table className="table table-cards" data-testid="feed">
                    <thead>
                      <tr>
                        <th>Block</th>
                        <th>Event</th>
                        <th>What is public</th>
                        <th>Tx</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.feed.map((e) => (
                        <tr key={`${e.tx}-${e.logIndex}`}>
                          <td data-label="Block" className={styles.mono}>{e.block}</td>
                          <td data-label="Event">{LABEL[e.kind]}</td>
                          <td data-label="What is public" className={styles.mono}>{detail(e)}</td>
                          <td data-label="Tx"><Hash d={d} kind="tx" value={e.tx} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={styles.empty}>No activity since the contracts were deployed.</p>
              )}
              {!d.explorer ? <p className={styles.meta}>This network has no working block explorer, so hashes are shown in full on hover instead of linked.</p> : null}
            </section>
          </>
        ) : null}

        <section className={styles.section} aria-labelledby="health-title">
          <h2 id="health-title">Hosted services</h2>
          <ul className={styles.health} role="list" data-testid="health">
            {health.map((h) => (
              <li key={h.key} className="pill" data-tone={h.ok ? "positive" : "negative"}>
                {`${h.label}: ${h.ok ? `up${h.network ? ` (${h.network})` : ""}` : "down or asleep"}`}
              </li>
            ))}
          </ul>
          <p className={styles.meta}>Free-tier services sleep when idle; the first request can take a minute.</p>
        </section>
      </section>
    </PublicPage>
  );
}

function Tile({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <li className={styles.tile}>
      <p className={styles.tileLabel}>{label}</p>
      <p className={styles.tileValue}>{value.toLocaleString("en-US")}</p>
      <p className={styles.tileSub}>{sub}</p>
    </li>
  );
}
