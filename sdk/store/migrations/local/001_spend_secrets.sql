-- Owner's local database only (D-29). Never applied to the relayer or sellers schemas.
create table if not exists __S__.spend_secrets (
  agent_id text not null,
  seller_handle text not null,
  tag_index integer not null,
  secret_encrypted bytea not null,
  primary key (agent_id, seller_handle, tag_index)
);
