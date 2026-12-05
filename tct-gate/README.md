# tct-gate

Domain assistant for **Taming Cognitive Transactions (TCT)** from *When AI Agents Commit: Cognitive Serializability Across Data, Evidence, Policy, and Authority* (He & Yu, OpenKedge).

Helps design and review agentic mutation contracts: TCT-S vs TCT-C, dependency coverage, mechanisms A–D, admission simulation, and anomaly classification.

## Tools

| Tool | Purpose |
| --- | --- |
| `compare_profiles` | TCT-S vs TCT-C guarantees |
| `classify_anomaly` | Cross-state anomaly class + fence hint |
| `check_dep_covered` | Structural `DepCovered(J_obs, Q_X)` |
| `recommend_mechanism` | Mechanism A/B/C/D (or reject) |
| `simulate_admission` | Admit_S / Admit_C from scenario flags |
| `explain_complete_plus` | COMPLETE⁺ / StrongSealComplete law |
| `simulate_complete_plus` | COMPLETE⁺ scenario (not weak SealOK alone) |
| `list_core_histories` | RQ1 Table 1 core histories |
| `compare_related_work` | TCT vs EMILIA / Proof-or-Stop / PoE / GATE / Sophia / VALP / Architects of Intent / Algebraic Governed Execution / ASI Lean |

## Develop

```bash
npx @grok/agent-sdk@0.7.7 validate --dir .
npm run proof   # credential-free tool-output gates (no model spend)
npx @grok/agent-sdk@0.7.7 eval --dir . --list --json
npx @grok/agent-sdk@0.7.7 eval --dir . --tag smoke --json   # needs Cursor credential
npx @grok/agent-sdk@0.7.7 tool call compare_profiles --dir . --input '{}' --json
npx @grok/agent-sdk@0.7.7 dev --dir .
```

Evals gate on **tool output proof** (admit/REJECT, DepCovered `ok:false`, mechanism `B`, anomaly kind, profile ids, related-work lens, COMPLETE⁺ ReceiptOK / SealDigestOK⁺), not just that a tool was called.

## Reference verifier (Python)

`python/tct_complete_plus.py` is the executable COMPLETE⁺ law: domain-separated digests, mediator MAC, witnessed gates, mechanism-B grants, the corrected holding interval, TCT-S / TCT-C admission, durable receipts, hierarchy refinement, and seals. The TypeScript tools are a boolean design-review simulator aligned to that law. TemporalOK⁺ is \(t_{min} \le s_{time} \le d_{time} \le\) hold_until \(\le t_{max}\). A holding deadline that ends before durability fails.

```bash
cd python && python3 -m unittest test_tct_complete_plus -v
```

This is an educational / design-review assistant, not a production PostgreSQL admission gate.
