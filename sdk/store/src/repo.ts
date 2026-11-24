// Typed repositories. Every query is schema-qualified and scoped to one agent_id.
import { StateCipher } from "./cipher.ts";
import type { Db, Queryable, Row } from "./adapter.ts";
import { assertSchema, type Schema } from "./migrate.ts";

export type DealState =
  | "draft" | "negotiating" | "agreed" | "funding" | "funded" | "settling" | "settled" | "paying" | "paid"
  | "delivered" | "closed" | "failed" | "needs-owner-approval" | "rejected";
export type OpState = "pending" | "submitted" | "done" | "failed";
export type NoteStatus = "pending-insert" | "spendable" | "reserved" | "spent" | "expected" | "received" | "withdrawing";

export interface DealRow { dealId: string; role: string; state: DealState; mode: string | null; counterparty: string; terms: Record<string, unknown> | null; commitment: string | null; reason: string | null; updatedAt: Date }
export interface OpRow { opRef: string; dealId: string | null; kind: string; state: OpState; payload: unknown; txHash: string | null; hspPaymentRequestId: string | null; result: Record<string, unknown> | null; attempts: number }
export interface NoteRow<O = Record<string, unknown>> { commitment: string; kind: "own" | "payment"; leafIndex: number | null; opening: O | null; spentNullifier: string | null; status: NoteStatus; reservedBy: string | null; dealId: string | null; tagIndex: number | null }
export interface LeafRow { pool: string; leafIndex: number; commitment: string; root: string; blockNumber: bigint; blockHash: string }

export class Store {
  readonly db: Db;
  readonly schema: Schema;
  readonly agentId: string;
  readonly cipher: StateCipher;
  constructor(db: Db, schema: Schema, agentId: string, stateKeyHex: string) {
    assertSchema(schema);
    this.db = db;
    this.schema = schema;
    this.agentId = agentId;
    this.cipher = new StateCipher(stateKeyHex);
  }
  /** Same database and key, another agent. */
  forAgent(agentId: string): Store {
    const s = Object.create(Store.prototype) as Store;
    Object.assign(s, { db: this.db, schema: this.schema, agentId, cipher: this.cipher });
    return s;
  }
  t(table: string): string {
    return `${this.schema}.${table}`;
  }
  private seal(table: string, pk: string, v: unknown) {
    return this.cipher.sealJson(v, StateCipher.aad(table, this.agentId, pk));
  }
  private open<T>(table: string, pk: string, b: unknown): T | null {
    return b ? this.cipher.openJson<T>(b as Uint8Array, StateCipher.aad(table, this.agentId, pk)) : null;
  }
  q<T extends Row = Row>(sql: string, params: unknown[] = [], tx?: Queryable): Promise<T[]> {
    return (tx ?? this.db).query<T>(sql, params);
  }

  // ---- agents ----
  async upsertAgent(role: string, handle: string | null, wallet: string | null): Promise<void> {
    await this.q(`insert into ${this.t("agents")} (agent_id, role, handle, wallet) values ($1,$2,$3,$4)
      on conflict (agent_id) do update set role = excluded.role, handle = excluded.handle, wallet = excluded.wallet`,
    [this.agentId, role, handle, wallet]);
  }

  // ---- transcripts ----
  async appendEnvelope(dealId: string, seq: number, direction: "in" | "out", envelope: unknown, body: unknown, hash: string, prevHash: string, tx?: Queryable): Promise<void> {
    await this.q(`insert into ${this.t("transcripts")} (agent_id, deal_id, seq, direction, envelope, body_encrypted, hash, prev_hash)
      values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [this.agentId, dealId, seq, direction, JSON.stringify(envelope), this.seal("transcripts", `${dealId}|${seq}`, body), hash, prevHash], tx);
  }
  async listTranscript(dealId: string): Promise<{ seq: number; direction: "in" | "out"; envelope: Record<string, unknown>; body: Record<string, unknown>; hash: string; prevHash: string }[]> {
    const rows = await this.q(`select seq, direction, envelope, body_encrypted, hash, prev_hash from ${this.t("transcripts")}
      where agent_id = $1 and deal_id = $2 order by seq`, [this.agentId, dealId]);
    return rows.map((r) => ({
      seq: Number(r.seq), direction: r.direction as "in" | "out", envelope: r.envelope as Record<string, unknown>,
      body: this.open("transcripts", `${dealId}|${r.seq}`, r.body_encrypted) as Record<string, unknown>, hash: String(r.hash), prevHash: String(r.prev_hash),
    }));
  }

  // ---- deals ----
  async insertDeal(d: { dealId: string; role: string; state: DealState; mode?: string | null; counterparty: string; terms?: unknown }, tx?: Queryable): Promise<void> {
    await this.q(`insert into ${this.t("deals")} (agent_id, deal_id, role, state, mode, counterparty, terms_encrypted) values ($1,$2,$3,$4,$5,$6,$7)`,
      [this.agentId, d.dealId, d.role, d.state, d.mode ?? null, d.counterparty, d.terms ? this.seal("deals", d.dealId, d.terms) : null], tx);
  }
  async getDeal(dealId: string, tx?: Queryable, forUpdate = false): Promise<DealRow | null> {
    const [r] = await this.q(`select * from ${this.t("deals")} where agent_id = $1 and deal_id = $2${forUpdate ? " for update" : ""}`, [this.agentId, dealId], tx);
    return r ? this.dealRow(r) : null;
  }
  private dealRow(r: Row): DealRow {
    return {
      dealId: String(r.deal_id), role: String(r.role), state: r.state as DealState, mode: (r.mode as string) ?? null, counterparty: String(r.counterparty),
      terms: this.open("deals", String(r.deal_id), r.terms_encrypted), commitment: (r.commitment as string) ?? null, reason: (r.reason as string) ?? null,
      updatedAt: new Date(r.updated_at as string),
    };
  }
  async updateDeal(dealId: string, patch: { state?: DealState; mode?: string; terms?: unknown; commitment?: string; reason?: string | null }, tx?: Queryable): Promise<void> {
    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [this.agentId, dealId];
    const add = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
    if (patch.state) add("state", patch.state);
    if (patch.mode) add("mode", patch.mode);
    if (patch.terms !== undefined) add("terms_encrypted", this.seal("deals", dealId, patch.terms));
    if (patch.commitment) add("commitment", patch.commitment);
    if (patch.reason !== undefined) add("reason", patch.reason);
    await this.q(`update ${this.t("deals")} set ${sets.join(", ")} where agent_id = $1 and deal_id = $2`, params, tx);
  }
  async listDeals(state?: DealState): Promise<DealRow[]> {
    const rows = await this.q(`select * from ${this.t("deals")} where agent_id = $1 ${state ? "and state = $2" : ""} order by created_at`,
      state ? [this.agentId, state] : [this.agentId]);
    return rows.map((r) => this.dealRow(r));
  }

  // ---- operations (journal) ----
  /** Journal-before-broadcast. Idempotent: an existing op_ref is returned unchanged. */
  async journal(opRef: string, kind: string, dealId: string | null, payload: unknown, tx?: Queryable): Promise<OpRow> {
    await this.q(`insert into ${this.t("operations")} (agent_id, op_ref, deal_id, kind, state, signed_tx_bytes) values ($1,$2,$3,$4,'pending',$5)
      on conflict (agent_id, op_ref) do nothing`, [this.agentId, opRef, dealId, kind, this.seal("operations", opRef, payload)], tx);
    return (await this.getOp(opRef, tx))!;
  }
  async getOp(opRef: string, tx?: Queryable, forUpdate = false): Promise<OpRow | null> {
    const [r] = await this.q(`select * from ${this.t("operations")} where agent_id = $1 and op_ref = $2${forUpdate ? " for update" : ""}`, [this.agentId, opRef], tx);
    return r ? this.opRow(r) : null;
  }
  private opRow(r: Row): OpRow {
    return {
      opRef: String(r.op_ref), dealId: (r.deal_id as string) ?? null, kind: String(r.kind), state: r.state as OpState,
      payload: this.open("operations", String(r.op_ref), r.signed_tx_bytes), txHash: (r.tx_hash as string) ?? null,
      hspPaymentRequestId: (r.hsp_payment_request_id as string) ?? null, result: (r.result as Record<string, unknown>) ?? null, attempts: Number(r.attempts),
    };
  }
  /** Claims an op for one runner: a row lock plus a lease. Null if another runner holds the lease or the op is finished. */
  async claimOp(opRef: string, leaseSeconds = 120): Promise<OpRow | null> {
    return this.db.transaction(async (tx) => {
      const op = await this.getOp(opRef, tx, true);
      if (!op || op.state === "done" || op.state === "failed") return null;
      const [r] = await tx.query(`update ${this.t("operations")} set attempts = attempts + 1, lease_until = now() + ($3 || ' seconds')::interval, updated_at = now()
        where agent_id = $1 and op_ref = $2 and (lease_until is null or lease_until < now()) returning *`, [this.agentId, opRef, String(leaseSeconds)]);
      return r ? this.opRow(r) : null;
    });
  }
  async releaseOp(opRef: string): Promise<void> {
    await this.q(`update ${this.t("operations")} set lease_until = null where agent_id = $1 and op_ref = $2`, [this.agentId, opRef]);
  }
  async updateOp(opRef: string, patch: { state?: OpState; txHash?: string; hspPaymentRequestId?: string; result?: unknown }): Promise<void> {
    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [this.agentId, opRef];
    const add = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
    if (patch.state) add("state", patch.state);
    if (patch.txHash) add("tx_hash", patch.txHash);
    if (patch.hspPaymentRequestId) add("hsp_payment_request_id", patch.hspPaymentRequestId);
    if (patch.result !== undefined) add("result", JSON.stringify(patch.result));
    if (patch.state === "done" || patch.state === "failed") sets.push("lease_until = null");
    await this.q(`update ${this.t("operations")} set ${sets.join(", ")} where agent_id = $1 and op_ref = $2`, params);
  }
  async listOps(states: OpState[] = ["pending", "submitted"]): Promise<OpRow[]> {
    const rows = await this.q(`select * from ${this.t("operations")} where agent_id = $1 and state = any($2) order by created_at`, [this.agentId, states]);
    return rows.map((r) => this.opRow(r));
  }

  // ---- notes ----
  async insertNote<O>(n: { commitment: string; kind: "own" | "payment"; status: NoteStatus; opening?: O; dealId?: string; tagIndex?: number; leafIndex?: number }, tx?: Queryable): Promise<void> {
    await this.q(`insert into ${this.t("notes")} (agent_id, commitment, kind, status, opening_encrypted, deal_id, tag_index, leaf_index) values ($1,$2,$3,$4,$5,$6,$7,$8)
      on conflict (agent_id, commitment) do nothing`,
    [this.agentId, n.commitment, n.kind, n.status, n.opening ? this.seal("notes", n.commitment, n.opening) : null, n.dealId ?? null, n.tagIndex ?? null, n.leafIndex ?? null], tx);
  }
  private noteRow<O>(r: Row): NoteRow<O> {
    return {
      commitment: String(r.commitment), kind: r.kind as "own" | "payment", leafIndex: r.leaf_index == null ? null : Number(r.leaf_index),
      opening: this.open<O>("notes", String(r.commitment), r.opening_encrypted), spentNullifier: (r.spent_nullifier as string) ?? null,
      status: r.status as NoteStatus, reservedBy: (r.reserved_by as string) ?? null, dealId: (r.deal_id as string) ?? null,
      tagIndex: r.tag_index == null ? null : Number(r.tag_index),
    };
  }
  async getNote<O = Record<string, unknown>>(commitment: string, tx?: Queryable): Promise<NoteRow<O> | null> {
    const [r] = await this.q(`select * from ${this.t("notes")} where agent_id = $1 and commitment = $2`, [this.agentId, commitment], tx);
    return r ? this.noteRow<O>(r) : null;
  }
  async listNotes<O = Record<string, unknown>>(statuses: NoteStatus[]): Promise<NoteRow<O>[]> {
    const rows = await this.q(`select * from ${this.t("notes")} where agent_id = $1 and status = any($2) order by created_at`, [this.agentId, statuses]);
    return rows.map((r) => this.noteRow<O>(r));
  }
  async updateNote(commitment: string, patch: { status?: NoteStatus; leafIndex?: number; spentNullifier?: string; reservedBy?: string | null; opening?: unknown }, tx?: Queryable): Promise<void> {
    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [this.agentId, commitment];
    const add = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
    if (patch.status) add("status", patch.status);
    if (patch.leafIndex !== undefined) add("leaf_index", patch.leafIndex);
    if (patch.spentNullifier) add("spent_nullifier", patch.spentNullifier);
    if (patch.reservedBy !== undefined) add("reserved_by", patch.reservedBy);
    if (patch.opening !== undefined) add("opening_encrypted", this.seal("notes", commitment, patch.opening));
    await this.q(`update ${this.t("notes")} set ${sets.join(", ")} where agent_id = $1 and commitment = $2`, params, tx);
  }
  /** Atomically reserves a spendable note for one operation. False if it is not spendable (already reserved). */
  async reserveNote(commitment: string, opRef: string): Promise<boolean> {
    const rows = await this.q(`update ${this.t("notes")} set status = 'reserved', reserved_by = $3, updated_at = now()
      where agent_id = $1 and commitment = $2 and (status = 'spendable' or (status = 'reserved' and reserved_by = $3)) returning commitment`, [this.agentId, commitment, opRef]);
    return rows.length === 1;
  }

  // ---- tree_leaves (public cache, shared across agents) ----
  async insertLeaf(l: LeafRow, tx?: Queryable): Promise<void> {
    await this.q(`insert into ${this.t("tree_leaves")} (pool, leaf_index, commitment, root, block_number, block_hash) values ($1,$2,$3,$4,$5,$6)
      on conflict (pool, leaf_index) do nothing`, [l.pool.toLowerCase(), l.leafIndex, l.commitment, l.root, l.blockNumber.toString(), l.blockHash], tx);
  }
  async listLeaves(pool: string): Promise<LeafRow[]> {
    const rows = await this.q(`select pool, leaf_index, commitment, root, block_number::text as bn, block_hash from ${this.t("tree_leaves")} where pool = $1 order by leaf_index`, [pool.toLowerCase()]);
    return rows.map((r) => ({ pool: String(r.pool), leafIndex: Number(r.leaf_index), commitment: String(r.commitment), root: String(r.root), blockNumber: BigInt(String(r.bn)), blockHash: String(r.block_hash) }));
  }
  async findLeaf(pool: string, commitment: string): Promise<LeafRow | null> {
    const rows = await this.q(`select leaf_index from ${this.t("tree_leaves")} where pool = $1 and commitment = $2`, [pool.toLowerCase(), commitment]);
    if (!rows.length) return null;
    return (await this.listLeaves(pool)).find((l) => l.leafIndex === Number(rows[0].leaf_index)) ?? null;
  }
  async deleteLeavesFrom(pool: string, fromIndex: number): Promise<number> {
    const rows = await this.q(`delete from ${this.t("tree_leaves")} where pool = $1 and leaf_index >= $2 returning leaf_index`, [pool.toLowerCase(), fromIndex]);
    return rows.length;
  }

  // ---- disclosures ----
  async insertDisclosure(dealId: string, auditor: string, packageHash: string): Promise<void> {
    await this.q(`insert into ${this.t("disclosures")} (agent_id, deal_id, auditor, package_hash) values ($1,$2,$3,$4) on conflict do nothing`,
      [this.agentId, dealId, auditor, packageHash]);
  }

  // ---- spend tags (seller side, tags only) ----
  async insertTags(tags: { index: number; tag: string }[]): Promise<number> {
    let n = 0;
    await this.db.transaction(async (tx) => {
      for (const t of tags) {
        const r = await tx.query(`insert into ${this.t("spend_tags")} (agent_id, tag_index, tag, status) values ($1,$2,$3,'unused') on conflict do nothing returning tag_index`,
          [this.agentId, t.index, t.tag]);
        n += r.length;
      }
    });
    return n;
  }
  /** Assigns the next unused tag to a deal (idempotent per deal). */
  async assignTag(dealId: string): Promise<{ index: number; tag: string } | null> {
    return this.db.transaction(async (tx) => {
      const [had] = await tx.query(`select tag_index, tag from ${this.t("spend_tags")} where agent_id = $1 and deal_id = $2`, [this.agentId, dealId]);
      if (had) return { index: Number(had.tag_index), tag: String(had.tag) };
      const [r] = await tx.query(`select tag_index, tag from ${this.t("spend_tags")} where agent_id = $1 and status = 'unused' order by tag_index limit 1 for update`, [this.agentId]);
      if (!r) return null;
      await tx.query(`update ${this.t("spend_tags")} set status = 'assigned', deal_id = $3 where agent_id = $1 and tag_index = $2`, [this.agentId, r.tag_index, dealId]);
      return { index: Number(r.tag_index), tag: String(r.tag) };
    });
  }
  async releaseTag(dealId: string): Promise<void> {
    await this.q(`update ${this.t("spend_tags")} set status = 'unused', deal_id = null where agent_id = $1 and deal_id = $2`, [this.agentId, dealId]);
    await this.q(`delete from ${this.t("notes")} where agent_id = $1 and deal_id = $2 and status = 'expected'`, [this.agentId, dealId]);
  }
  async countUnusedTags(): Promise<number> {
    const [r] = await this.q(`select count(*)::int as n from ${this.t("spend_tags")} where agent_id = $1 and status = 'unused'`, [this.agentId]);
    return Number(r.n);
  }
  async maxTagIndex(): Promise<number> {
    const [r] = await this.q(`select coalesce(max(tag_index), -1)::int as n from ${this.t("spend_tags")} where agent_id = $1`, [this.agentId]);
    return Number(r.n);
  }

  // ---- spend secrets (owner's local database only) ----
  async insertSecret(sellerHandle: string, index: number, secret: bigint): Promise<void> {
    if (this.schema !== "local") throw new Error("spend secrets live only in the owner's local database");
    await this.q(`insert into ${this.t("spend_secrets")} (agent_id, seller_handle, tag_index, secret_encrypted) values ($1,$2,$3,$4) on conflict do nothing`,
      [this.agentId, sellerHandle, index, this.seal("spend_secrets", `${sellerHandle}|${index}`, { secret })]);
  }
  async getSecret(sellerHandle: string, index: number): Promise<bigint | null> {
    if (this.schema !== "local") throw new Error("spend secrets live only in the owner's local database");
    const [r] = await this.q(`select secret_encrypted from ${this.t("spend_secrets")} where agent_id = $1 and seller_handle = $2 and tag_index = $3`, [this.agentId, sellerHandle, index]);
    return r ? (this.open<{ secret: bigint }>("spend_secrets", `${sellerHandle}|${index}`, r.secret_encrypted)!.secret) : null;
  }
  async maxSecretIndex(sellerHandle: string): Promise<number> {
    const [r] = await this.q(`select coalesce(max(tag_index), -1)::int as n from ${this.t("spend_secrets")} where agent_id = $1 and seller_handle = $2`, [this.agentId, sellerHandle]);
    return Number(r.n);
  }

  // ---- HSP payments (buyer side evidence) ----
  async upsertHspPayment(p: { flowId: string; opRef: string; paymentRequestId?: string; payTo: string; amount: bigint; tokenTotalRaw?: string; status: string; txHash?: string; attributionVerified?: boolean }): Promise<void> {
    await this.q(`insert into ${this.t("hsp_payments")} (agent_id, flow_id, op_ref, payment_request_id, pay_to, amount, token_total_raw, status, status_trail, tx_hash, attribution_verified)
      values ($1,$2,$3,$4,$5,$6,$7,$8,jsonb_build_array($8::text),$9,$10)
      on conflict (agent_id, flow_id) do update set payment_request_id = coalesce(excluded.payment_request_id, ${this.t("hsp_payments")}.payment_request_id),
        token_total_raw = coalesce(excluded.token_total_raw, ${this.t("hsp_payments")}.token_total_raw),
        status_trail = case when ${this.t("hsp_payments")}.status = excluded.status then ${this.t("hsp_payments")}.status_trail else ${this.t("hsp_payments")}.status_trail || jsonb_build_array(excluded.status) end,
        status = excluded.status, tx_hash = coalesce(excluded.tx_hash, ${this.t("hsp_payments")}.tx_hash),
        attribution_verified = coalesce(excluded.attribution_verified, ${this.t("hsp_payments")}.attribution_verified), updated_at = now()`,
    [this.agentId, p.flowId, p.opRef, p.paymentRequestId ?? null, p.payTo, p.amount.toString(), p.tokenTotalRaw ?? null, p.status, p.txHash ?? null, p.attributionVerified ?? null]);
  }
  async listHspPayments(): Promise<Row[]> {
    return this.q(`select * from ${this.t("hsp_payments")} where agent_id = $1 order by updated_at`, [this.agentId]);
  }

  // ---- replay protection ----
  /** True the first time a nonce is seen (until it expires). */
  async useNonce(nonce: string, expiresAt: Date): Promise<boolean> {
    await this.q(`delete from ${this.t("used_nonces")} where agent_id = $1 and expires_at < now()`, [this.agentId]);
    const r = await this.q(`insert into ${this.t("used_nonces")} (agent_id, nonce, expires_at) values ($1,$2,$3) on conflict do nothing returning nonce`,
      [this.agentId, nonce, expiresAt.toISOString()]);
    return r.length === 1;
  }

  // ---- a2a async replies ----
  async putReply(token: string, dealId: string, envelope: unknown | null, error?: string): Promise<void> {
    await this.q(`insert into ${this.t("a2a_replies")} (agent_id, token, deal_id, envelope, error) values ($1,$2,$3,$4,$5)
      on conflict (agent_id, token) do update set envelope = excluded.envelope, error = excluded.error`,
    [this.agentId, token, dealId, envelope ? JSON.stringify(envelope) : null, error ?? null]);
  }
  async latestReplyToken(dealId: string): Promise<string | null> {
    const [r] = await this.q(`select token from ${this.t("a2a_replies")} where agent_id = $1 and deal_id = $2 order by created_at desc limit 1`, [this.agentId, dealId]);
    return r ? String(r.token) : null;
  }
  /** After a reorg drops leaves from `fromIndex`, notes that pointed at them are no longer spendable. */
  async resetNotesFromLeaf(fromIndex: number): Promise<number> {
    const rows = await this.q(`update ${this.t("notes")} set status = case when kind = 'own' then 'pending-insert' else 'expected' end, leaf_index = null, updated_at = now()
      where leaf_index >= $1 and status in ('spendable', 'received') returning commitment`, [fromIndex]);
    return rows.length;
  }
  async deleteNote(commitment: string): Promise<void> {
    await this.q(`delete from ${this.t("notes")} where agent_id = $1 and commitment = $2 and status = 'pending-insert'`, [this.agentId, commitment]);
  }
  async getReply(token: string): Promise<{ dealId: string; envelope: unknown | null; error: string | null } | null> {
    const [r] = await this.q(`select * from ${this.t("a2a_replies")} where agent_id = $1 and token = $2`, [this.agentId, token]);
    return r ? { dealId: String(r.deal_id), envelope: r.envelope ?? null, error: (r.error as string) ?? null } : null;
  }
}
