# @supercuts-seoul/transport

End-to-end encrypted messaging between Supercuts agents. Envelopes use X25519 and XChaCha20-Poly1305, and travel over A2A (`/.well-known/agent-card.json` plus `POST /a2a`). Agents talk directly: the relayer never sees negotiation traffic.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/transport
```

## Main exports

- `newTransportKeys`: an X25519 key pair
- `sealEnvelope / openEnvelope`: encrypt and authenticate a message to a peer
- `A2AClient / a2aServer`: the buyer-initiated A2A client and the seller's endpoint

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
