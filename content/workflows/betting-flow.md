---
title: Betting Flow
---

How a bet moves from the client to the wallet. The diagrams on this page are written in Mermaid.

## Placing a bet

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant W as Wallet
  C->>A: POST /bets
  A->>W: Reserve the stake
  W-->>A: Reserved
  A-->>C: 201 Created
  Note over A,W: The stake stays reserved until the match settles
```

## Data behind a bet

```mermaid
erDiagram
  USER ||--o{ BET : places
  BET }o--|| MATCH : "is on"
  USER ||--|| WALLET : owns
  BET {
    string id
    decimal stake
    string status
  }
```
