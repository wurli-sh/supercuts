-- Shared tables. __S__ is replaced by the schema name (relayer | sellers | local). Forward-only.
create table if not exists __S__.agents (
  agent_id text primary key,
  role text not null,
  handle text,
  wallet text,
  created_at timestamptz not null default now()
);
create table if not exists __S__.transcripts (
  agent_id text not null,
  deal_id text not null,
  seq integer not null,
  direction text not null check (direction in ('in', 'out')),
  envelope jsonb not null,
  body_encrypted bytea not null,
  hash text not null,
  prev_hash text not null,
  created_at timestamptz not null default now(),
  primary key (agent_id, deal_id, seq)
);
create table if not exists __S__.deals (
  agent_id text not null,
  deal_id text not null,
  role text not null,
  state text not null,
  mode text,
  counterparty text not null,
  terms_encrypted bytea,
  commitment text,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (agent_id, deal_id)
);
create table if not exists __S__.operations (
  agent_id text not null,
  op_ref text not null,
  deal_id text,
  kind text not null,
  state text not null check (state in ('pending', 'submitted', 'done', 'failed')),
  signed_tx_bytes bytea,
  tx_hash text,
  hsp_payment_request_id text,
  result jsonb,
  attempts integer not null default 0,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (agent_id, op_ref)
);
create table if not exists __S__.notes (
  agent_id text not null,
  commitment text not null,
  kind text not null check (kind in ('own', 'payment')),
  leaf_index integer,
  opening_encrypted bytea,
  spent_nullifier text,
  status text not null check (status in ('pending-insert', 'spendable', 'reserved', 'spent', 'expected', 'received', 'withdrawing')),
  reserved_by text,
  deal_id text,
  tag_index integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (agent_id, commitment)
);
create table if not exists __S__.tree_leaves (
  agent_id text not null default 'public',
  pool text not null,
  leaf_index integer not null,
  commitment text not null,
  root text not null,
  block_number bigint not null,
  block_hash text not null,
  primary key (pool, leaf_index)
);
create table if not exists __S__.disclosures (
  agent_id text not null,
  deal_id text not null,
  auditor text not null,
  package_hash text not null,
  created_at timestamptz not null default now(),
  primary key (agent_id, deal_id, auditor)
);
create table if not exists __S__.spend_tags (
  agent_id text not null,
  tag_index integer not null,
  tag text not null,
  status text not null check (status in ('unused', 'assigned')),
  deal_id text,
  primary key (agent_id, tag_index)
);
create table if not exists __S__.hsp_orders (
  agent_id text not null,
  payment_request_id text not null,
  flow_id text not null,
  vault text,
  amount text not null,
  status text not null,
  created_at timestamptz not null default now(),
  primary key (agent_id, flow_id)
);
create table if not exists __S__.hsp_payments (
  agent_id text not null,
  flow_id text not null,
  op_ref text not null,
  payment_request_id text,
  pay_to text not null,
  amount text not null,
  token_total_raw text,
  status text not null,
  status_trail jsonb not null default '[]',
  tx_hash text,
  attribution_verified boolean,
  updated_at timestamptz not null default now(),
  primary key (agent_id, flow_id)
);
create table if not exists __S__.used_nonces (
  agent_id text not null,
  nonce text not null,
  expires_at timestamptz not null,
  primary key (agent_id, nonce)
);
create table if not exists __S__.a2a_replies (
  agent_id text not null,
  token text not null,
  deal_id text not null,
  envelope jsonb,
  error text,
  created_at timestamptz not null default now(),
  primary key (agent_id, token)
);
