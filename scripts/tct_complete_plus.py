from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, FrozenSet, Mapping, Optional, Set, Tuple
import hashlib
import hmac
import json


GATES: FrozenSet[str] = frozenset({"V", "Au", "Az", "En", "T"})

EIGHT_SOURCES: Tuple[str, ...] = (
    "intent",
    "plan",
    "profile",
    "policy",
    "grant",
    "witness",
    "runtime",
    "clock",
)


class Profile(str, Enum):
    S = "S"
    C = "C"


def _json(x: Any) -> str:
    def default(o: Any) -> Any:
        if isinstance(o, Enum):
            return o.value
        if isinstance(o, (set, frozenset)):
            return sorted(o)
        raise TypeError(f"not JSON serializable: {type(o)!r}")

    return json.dumps(
        x,
        sort_keys=True,
        separators=(",", ":"),
        default=default,
    )


def H(domain: str, x: Any) -> str:
    """Domain-separated canonical SHA-256 (64 hex chars)."""
    raw = f"{domain}\x00{_json(x)}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def sign_mac(key: bytes, domain: str, x: Any) -> str:
    """Domain-separated HMAC-SHA256 for mediator seal verification."""
    raw = f"{domain}\x00{_json(x)}".encode("utf-8")
    return hmac.new(key, raw, hashlib.sha256).hexdigest()


@dataclass(frozen=True)
class Policy:
    name: str
    rules: Dict[str, Any] = field(default_factory=dict)
    guard: bool = True


def canon_policy(p: Policy) -> str:
    return _json(
        {
            "name": p.name,
            "rules": p.rules,
            "guard": p.guard,
        }
    )


def policy_refines(child: Policy, parent: Policy) -> bool:
    """
    Conservative executable check for Pi_child => Pi_parent.
    Fixes missing-key vs None-value equivalence.
    """
    if parent.guard is False and child.guard is True:
        return False

    for k, v in parent.rules.items():
        if k not in child.rules or child.rules[k] != v:
            return False

    return True


@dataclass(frozen=True)
class RoundTrip:
    nl0: str
    p0: Dict[str, Any]
    nl1: str
    p1: Dict[str, Any]
    rt_w_result: bool = True

    def sameq(self) -> bool:
        """H := sameq(P0, P1) canonical round-trip invariance."""
        return _json(self.p0) == _json(self.p1)


@dataclass(frozen=True)
class Witness:
    id: str
    producer: str
    digest: str
    provenance_only: bool = False


@dataclass(frozen=True)
class Grant:
    """
    Post-seal Mechanism-B (or C/D) grant bound to envelope, plan ordinal,
    effect, durability domain, nonce, and holding deadline (TCT Eq. 16).
    """

    id: str
    plan_ordinal: int
    mechanism: str
    issuer: str
    witness_id: str
    node_id: str
    h_x: str
    Q_x: str
    dataset_id: str
    effect_hash: str
    nonce: str
    hold_until: int
    az_pass: bool = True


def witness_root(witnesses: Mapping[str, Witness]) -> str:
    return H(
        "tct.witness_root.v1",
        {
            wid: {
                "id": w.id,
                "producer": w.producer,
                "digest": w.digest,
                "provenance_only": w.provenance_only,
            }
            for wid, w in sorted(witnesses.items())
        },
    )


def grant_root(grants: Mapping[int, Grant]) -> str:
    return H(
        "tct.grant_root.v1",
        {
            str(ordinal): {
                "id": g.id,
                "plan_ordinal": g.plan_ordinal,
                "mechanism": g.mechanism,
                "issuer": g.issuer,
                "witness_id": g.witness_id,
                "node_id": g.node_id,
                "h_x": g.h_x,
                "Q_x": g.Q_x,
                "dataset_id": g.dataset_id,
                "effect_hash": g.effect_hash,
                "nonce": g.nonce,
                "hold_until": g.hold_until,
                "az_pass": g.az_pass,
            }
            for ordinal, g in sorted(grants.items())
        },
    )


@dataclass
class Node:
    id: str
    objective: str
    params: Dict[str, Any]
    Q_x: str
    required_b_ordinals: FrozenSet[int]
    m_x: Profile
    pi_obs: Policy
    pi_commit: Policy
    rt: RoundTrip
    t_min: int
    t_max: int
    dataset_id: str
    effect_hash: str
    seal_epoch: int
    nonce: str

    payload: Dict[str, Any] = field(default_factory=dict)
    parent_id: Optional[str] = None
    parent_hash: Optional[str] = None

    # Witness store and gate -> witness_id binding
    witnesses: Dict[str, Witness] = field(default_factory=dict)
    gate_binding: Dict[str, str] = field(default_factory=dict)

    # Post-seal grant map keyed by sealed plan ordinal: ord(Q_X^B) -> Grant
    grants: Dict[int, Grant] = field(default_factory=dict)

    # Sealed envelope digest (excludes post-seal grants, pi_commit, receipt)
    h_x: str = ""
    # Mediator MAC/signature zeta over (id, h_x, O, P, pi_obs, RT, seal_epoch, dataset_id)
    mediator_sig: str = ""

    def expected_h_x(self) -> str:
        """
        Canonical envelope digest h_x (TCT Definition 3):
        binds derivation-time pi_obs, O, P, RT, Q_x, required_b_ordinals,
        m_x, t_min, t_max, dataset_id, effect_hash, seal_epoch, nonce,
        parent linkage, and payload. Explicitly excludes post-seal grants
        and commit-time pi_commit so TCT-C recertification preserves h_x.
        """
        return H(
            "tct.envelope.v1",
            {
                "id": self.id,
                "objective": self.objective,
                "params": self.params,
                "Q_x": self.Q_x,
                "required_b_ordinals": sorted(self.required_b_ordinals),
                "m_x": self.m_x.value,
                "pi_obs": canon_policy(self.pi_obs),
                "rt": {
                    "nl0": self.rt.nl0,
                    "p0": self.rt.p0,
                    "nl1": self.rt.nl1,
                    "p1": self.rt.p1,
                    "rt_w_result": self.rt.rt_w_result,
                },
                "t_min": self.t_min,
                "t_max": self.t_max,
                "dataset_id": self.dataset_id,
                "effect_hash": self.effect_hash,
                "seal_epoch": self.seal_epoch,
                "nonce": self.nonce,
                "parent_id": self.parent_id,
                "parent_hash": self.parent_hash,
                "payload": self.payload,
            },
        )

    def expected_mediator_sig(self, mediator_key: bytes) -> str:
        return sign_mac(
            mediator_key,
            "tct.mediator_seal.v1",
            {
                "id": self.id,
                "h_x": self.expected_h_x(),
                "objective": self.objective,
                "params": self.params,
                "pi_obs": canon_policy(self.pi_obs),
                "rt_sameq": self.rt.sameq(),
                "seal_epoch": self.seal_epoch,
                "dataset_id": self.dataset_id,
            },
        )

    def h_gamma(self) -> str:
        return grant_root(self.grants)

    def h_witness(self) -> str:
        return witness_root(self.witnesses)


@dataclass
class State:
    q_req: str
    m_req: Profile
    pi_obs: Policy

    # source -> token_id -> faithful?
    obs_tokens: Dict[str, Dict[str, bool]]

    # source -> fence epoch
    source_epoch: Dict[str, int]
    fence_epoch: Optional[int]

    # h_x -> result of Compatible_x(h_x, fenced_vector, P, Pi_commit, t)
    compatible_for: Dict[str, bool] = field(default_factory=dict)

    # Currentness & executable registry checks
    registry_ok: bool = False
    exec_allowed: bool = False

    # Coordination & semantic checks (non-vacuous: must be explicitly True)
    coordination_safe: bool = False
    objective_bound: bool = False
    pre_ok: bool = False
    preserves_ok: bool = False
    gate_v_pass: bool = False
    gate_en_pass: bool = False


@dataclass(frozen=True)
class Receipt:
    id: str
    node_id: str
    event_id: str
    h_x: str
    mediator_sig: str
    h_gamma: str
    h_w: str
    m_x: Profile
    pi_obs_canon: str
    pi_commit_canon: str
    dataset_id: str
    effect_hash: str
    pre_state_hash: str
    post_state_hash: str


@dataclass(frozen=True)
class DurableEvent:
    id: str
    dataset_id: str
    durable: bool
    d_time: int
    payload: Dict[str, Any]


# ---------------------------------------------------------------------------
# 1. SealDigestOK+
# ---------------------------------------------------------------------------


def node_hash_ok(x: Node) -> bool:
    return (
        len(x.h_x) == 64
        and hmac.compare_digest(x.h_x, x.expected_h_x())
        and len(x.effect_hash) == 64
    )


def seal_digest_ok_plus(x: Node, mediator_key: bytes) -> bool:
    """
    SealDigestOK+(X_i):
    canonical envelope digest h_x + effect digest format + verified mediator MAC zeta.
    """
    if not node_hash_ok(x):
        return False
    expected_sig = x.expected_mediator_sig(mediator_key)
    return hmac.compare_digest(x.mediator_sig, expected_sig)


# ---------------------------------------------------------------------------
# 2. WitnessedDepOK (G ↛ P, P > G, WitnessStoreOK)
# ---------------------------------------------------------------------------


def evidence_bound(x: Node) -> bool:
    """
    Every required gate is bound to a non-provenance-only witness with a
    non-empty digest.
    """
    if set(x.gate_binding.keys()) != set(GATES):
        return False

    for gate in GATES:
        wid = x.gate_binding.get(gate)
        if wid not in x.witnesses:
            return False
        w = x.witnesses[wid]
        if w.provenance_only:
            return False
        if not isinstance(w.digest, str) or not w.digest:
            return False

    return True


def witness_store_ok(
    expected_h_w: str,
    witness_store: Mapping[str, Witness],
) -> bool:
    """
    WitnessStoreOK(rho, W):
    - root matches expected_h_w;
    - every witness is materially available with non-empty digest;
    - provenance-only witnesses are rejected.
    """
    if not hmac.compare_digest(expected_h_w, witness_root(witness_store)):
        return False

    for w in witness_store.values():
        if w.provenance_only:
            return False
        if not isinstance(w.digest, str) or not w.digest:
            return False

    return True


def witnessed_dep_ok(
    x: Node,
    witness_store: Optional[Mapping[str, Witness]] = None,
) -> bool:
    if witness_store is None:
        witness_store = x.witnesses
    return evidence_bound(x) and witness_store_ok(x.h_witness(), witness_store)


# ---------------------------------------------------------------------------
# 3. AuthorizedExact+ (TCT Eq. 16 + Producer != Issuer + dom(Gamma) == ord(Q^B))
# ---------------------------------------------------------------------------


def authorized_exact_plus(x: Node, d_time: int) -> bool:
    """
    AuthorizedExact+(X_i):
    - dom(Gamma_X) == ord(Q_X^B) (no missing or unexpected Mechanism-B grants);
    - exact binding to node_id, h_x, Q_x, dataset_id, effect_hash, unique non-empty nonce;
    - PPass(Az) on each grant;
    - Producer(bound_witness) != Issuer(grant);
    - grant holding deadline covers d_time and lies inside the node window
      (d_time <= hold_until <= t_max).
    """
    b_grants = {
        ordinal: g
        for ordinal, g in x.grants.items()
        if g.mechanism == "B"
    }

    if frozenset(b_grants.keys()) != x.required_b_ordinals:
        return False

    seen_issuer_nonces: Set[Tuple[str, str]] = set()

    for ordinal, g in b_grants.items():
        if g.plan_ordinal != ordinal:
            return False
        if not g.az_pass:
            return False
        if g.node_id != x.id or g.h_x != x.h_x or g.Q_x != x.Q_x:
            return False
        if g.dataset_id != x.dataset_id or g.effect_hash != x.effect_hash:
            return False
        if not isinstance(g.nonce, str) or not g.nonce:
            return False
        key = (g.issuer, g.nonce)
        if key in seen_issuer_nonces:
            return False
        seen_issuer_nonces.add(key)

        if g.witness_id not in x.witnesses:
            return False
        w = x.witnesses[g.witness_id]
        if w.provenance_only or not w.digest:
            return False
        if w.producer == g.issuer:
            return False

        # Holding deadline is the grant's own deadline, and it must cover
        # d_time while remaining inside the node's validity window.
        # A caller-supplied hold_until cannot stand in for g.hold_until.
        if not (d_time <= g.hold_until <= x.t_max):
            return False

    return True


# ---------------------------------------------------------------------------
# 4. TemporalOK+ (CORRECTED: t_min <= s_time <= d_time <= hold_until <= t_max)
# ---------------------------------------------------------------------------


def simultaneously_fenced(s: State) -> bool:
    if s.fence_epoch is None:
        return False
    return all(s.source_epoch.get(src) == s.fence_epoch for src in EIGHT_SOURCES)


def _mechanism_b_deadlines(x: Node) -> Set[int]:
    """Holding deadlines of the Mechanism-B grants X_i actually requires."""
    return {
        g.hold_until
        for ordinal, g in x.grants.items()
        if g.mechanism == "B" and ordinal in x.required_b_ordinals
    }


def temporal_ok_plus(
    x: Node,
    s: State,
    s_time: int,
    d_time: int,
    hold_until: int,
) -> bool:
    """
    TemporalOK+(X_i):
    Durability event d_time must occur inside the holding interval
    [s_time, hold_until] within [t_min, t_max]:

        t_min <= s_time <= d_time <= hold_until <= t_max

    hold_until is the Mechanism-B grant deadline on X_i. A different
    caller-supplied deadline does not satisfy the interval.
    """
    if not (x.t_min <= s_time <= d_time <= hold_until <= x.t_max):
        return False
    deadlines = _mechanism_b_deadlines(x)
    if deadlines != {hold_until}:
        return False
    if not s.coordination_safe:
        return False
    if not simultaneously_fenced(s):
        return False
    return True


# ---------------------------------------------------------------------------
# 5. SemanticOK+ (ObjectiveBound, RoundTrip H, Non-Vacuous Pre/Preserves, Profile)
# ---------------------------------------------------------------------------


def admit_s(x: Node, s: State) -> bool:
    """TCT Eq. 23 (Strict Cognitive Serializability)."""
    if x.m_x != Profile.S:
        return False
    if canon_policy(x.pi_commit) != canon_policy(x.pi_obs):
        return False
    if canon_policy(x.pi_obs) != canon_policy(s.pi_obs):
        return False
    for src in EIGHT_SOURCES:
        tokens = s.obs_tokens.get(src)
        if not tokens:
            return False
        if any(not faithful for faithful in tokens.values()):
            return False
    return True


def admit_c(x: Node, s: State) -> bool:
    """TCT Eq. 24 (Effect-Compatible Cognitive Admission)."""
    return (
        x.m_x == Profile.C
        and simultaneously_fenced(s)
        and bool(s.compatible_for.get(x.h_x, False))
    )


def semantic_ok_plus(x: Node, s: State) -> bool:
    """
    SemanticOK+(X_i):
    Requires explicit (non-vacuous) Pre_mu, Preserves, ObjectiveBound,
    round-trip invariance H := sameq(P0, P1), RT_W.result, V/En gate passes,
    and either TCT-S or TCT-C profile admission.
    """
    if not (
        s.objective_bound
        and x.rt.sameq()
        and x.rt.rt_w_result
        and s.pre_ok
        and s.preserves_ok
        and s.gate_v_pass
        and s.gate_en_pass
    ):
        return False
    return admit_s(x, s) or admit_c(x, s)


# ---------------------------------------------------------------------------
# 6. CurrentOKAll
# ---------------------------------------------------------------------------


def current_ok_all(x: Node, s: State) -> bool:
    return (
        s.registry_ok
        and s.q_req == x.Q_x
        and s.m_req == x.m_x
        and x.pi_commit.guard is True
        and s.exec_allowed
    )


# ---------------------------------------------------------------------------
# 7. DurableReceipt & COMPLETE+(X_i)
# ---------------------------------------------------------------------------


def observed_effect_atomic(r: Receipt, d: DurableEvent) -> bool:
    if not d.durable:
        return False
    if "observed_effect" not in d.payload:
        return False
    if H("tct.effect.v1", d.payload["observed_effect"]) != r.effect_hash:
        return False

    expected = {
        "receipt_id": r.id,
        "node_id": r.node_id,
        "event_id": r.event_id,
        "h_x": r.h_x,
        "mediator_sig": r.mediator_sig,
        "h_gamma": r.h_gamma,
        "h_w": r.h_w,
        "m_x": r.m_x.value,
        "pi_obs_canon": r.pi_obs_canon,
        "pi_commit_canon": r.pi_commit_canon,
        "dataset_id": r.dataset_id,
        "effect_hash": r.effect_hash,
        "pre_state_hash": r.pre_state_hash,
        "post_state_hash": r.post_state_hash,
    }
    return all(d.payload.get(k) == v for k, v in expected.items())


def durable_receipt_ok(x: Node, r: Receipt, d: DurableEvent) -> bool:
    return (
        d.durable
        and d.id == r.event_id
        and d.dataset_id == r.dataset_id
        and r.dataset_id == x.dataset_id
        and r.node_id == x.id
        and r.h_x == x.h_x
        and r.mediator_sig == x.mediator_sig
        and r.h_gamma == x.h_gamma()
        and r.h_w == x.h_witness()
        and r.m_x == x.m_x
        and r.pi_obs_canon == canon_policy(x.pi_obs)
        and r.pi_commit_canon == canon_policy(x.pi_commit)
        and r.effect_hash == x.effect_hash
        and bool(r.pre_state_hash)
        and bool(r.post_state_hash)
        and observed_effect_atomic(r, d)
    )


def executable_plus(
    x: Node,
    s: State,
    s_time: int,
    d_time: int,
    hold_until: int,
    mediator_key: bytes,
    witness_store: Optional[Mapping[str, Witness]] = None,
) -> bool:
    return (
        seal_digest_ok_plus(x, mediator_key)
        and witnessed_dep_ok(x, witness_store)
        and authorized_exact_plus(x, d_time)
        and temporal_ok_plus(x, s, s_time, d_time, hold_until)
        and semantic_ok_plus(x, s)
        and current_ok_all(x, s)
    )


def complete_plus(
    x: Node,
    s: State,
    r: Receipt,
    d: DurableEvent,
    s_time: int,
    hold_until: int,
    mediator_key: bytes,
    witness_store: Optional[Mapping[str, Witness]] = None,
) -> bool:
    """
    COMPLETE+(X_i) iff the seven conjuncts hold for this node, with the
    receipt and durable event bound to X_i (they are not free parameters):

        COMPLETE+(X_i) ⟺
            SealDigestOK+(X_i)
          ∧ WitnessedDepOK(X_i)
          ∧ AuthorizedExact+(X_i)
          ∧ TemporalOK+(X_i)
          ∧ SemanticOK+(X_i)
          ∧ CurrentOKAll
          ∧ DurableReceipt(X_i, ρ(X_i), d(X_i))

    ρ(X_i) is the receipt bound to X_i and d(X_i) is its durable event.
    Durability time is d.d_time, and the holding deadline is the
    Mechanism-B grant deadline on X_i.
    """
    return (
        executable_plus(
            x=x,
            s=s,
            s_time=s_time,
            d_time=d.d_time,
            hold_until=hold_until,
            mediator_key=mediator_key,
            witness_store=witness_store,
        )
        and durable_receipt_ok(x, r, d)
    )


def activation_allowed(
    x: Node,
    s: State,
    r: Receipt,
    d: DurableEvent,
    s_time: int,
    hold_until: int,
    mediator_key: bytes,
    witness_store: Optional[Mapping[str, Witness]] = None,
) -> bool:
    """TCT Eq. 25: no premature activation without COMPLETE+."""
    return complete_plus(x, s, r, d, s_time, hold_until, mediator_key, witness_store)


# ---------------------------------------------------------------------------
# Hierarchy Laws (H1-H7) & Seal Laws (S1-S5)
# ---------------------------------------------------------------------------


def has_cycle(nodes: Mapping[str, Node]) -> bool:
    visiting: Set[str] = set()
    visited: Set[str] = set()

    def dfs(nid: str) -> bool:
        if nid in visiting:
            return True
        if nid in visited:
            return False
        visiting.add(nid)
        parent_id = nodes[nid].parent_id
        if parent_id is not None and parent_id in nodes:
            if dfs(parent_id):
                return True
        visiting.remove(nid)
        visited.add(nid)
        return False

    return any(dfs(nid) for nid in nodes)


def hierarchy_structural_ok(nodes: Mapping[str, Node]) -> bool:
    """H1-H4: DAG, valid node hashes, parent hash linkage, policy refinement, non-downgrade."""
    if has_cycle(nodes):
        return False

    for node in nodes.values():
        if not node_hash_ok(node):
            return False
        if node.parent_id is None:
            if node.parent_hash is not None:
                return False
            continue
        parent = nodes.get(node.parent_id)
        if parent is None:
            return False
        if node.parent_hash != parent.h_x:
            return False
        if not policy_refines(node.pi_commit, parent.pi_commit):
            return False
        if parent.m_x == Profile.S and node.m_x != Profile.S:
            return False

    return True


def node_current_fingerprint(x: Node) -> str:
    return H(
        "tct.fingerprint.v1",
        {
            "h_x": x.h_x,
            "pi_commit": canon_policy(x.pi_commit),
            "m_x": x.m_x.value,
            "h_w": x.h_witness(),
        },
    )


def changed_nodes(old_nodes: Mapping[str, Node], new_nodes: Mapping[str, Node]) -> Set[str]:
    return {
        nid
        for nid in old_nodes.keys() & new_nodes.keys()
        if node_current_fingerprint(old_nodes[nid]) != node_current_fingerprint(new_nodes[nid])
    }


def invalidated_descendants(nodes: Mapping[str, Node], changed_ancestor_ids: Set[str]) -> Set[str]:
    invalid: Set[str] = set()
    for nid, node in nodes.items():
        cur = node.parent_id
        while cur is not None:
            if cur in changed_ancestor_ids:
                invalid.add(nid)
                break
            parent = nodes.get(cur)
            if parent is None:
                break
            cur = parent.parent_id
    return invalid


@dataclass(frozen=True)
class Seal:
    id: str
    node_id: str
    receipt_id: str
    event_id: str
    parent_seal_hash: Optional[str]
    tuple_hash: str
    seal_hash: str


def expected_seal_tuple_hash(
    x: Node,
    r: Receipt,
    parent_seal_hash: Optional[str],
) -> str:
    return H(
        "tct.seal_tuple.v1",
        {
            "node_id": x.id,
            "h_x": x.h_x,
            "mediator_sig": x.mediator_sig,
            "h_gamma": x.h_gamma(),
            "h_w": x.h_witness(),
            "m_x": x.m_x.value,
            "Q_x": x.Q_x,
            "pi_obs_canon": r.pi_obs_canon,
            "pi_commit_canon": r.pi_commit_canon,
            "receipt_id": r.id,
            "event_id": r.event_id,
            "dataset_id": r.dataset_id,
            "parent_seal_hash": parent_seal_hash,
        },
    )


def expected_seal_hash(seal_id: str, tuple_hash: str) -> str:
    return H(
        "tct.seal.v1",
        {
            "seal_id": seal_id,
            "tuple_hash": tuple_hash,
        },
    )


def verify_seal(
    seal: Seal,
    x: Node,
    s: State,
    r: Receipt,
    d: DurableEvent,
    s_time: int,
    hold_until: int,
    mediator_key: bytes,
    parent_seal: Optional[Seal] = None,
    witness_store: Optional[Mapping[str, Witness]] = None,
) -> bool:
    """
    S1-S4:
    - Requires full COMPLETE+(X_i) (no bypass);
    - Enforces parent_seal.node_id == x.parent_id;
    - Verifies domain-separated tuple_hash and seal_hash.
    """
    if not complete_plus(x, s, r, d, s_time, hold_until, mediator_key, witness_store):
        return False

    if x.parent_id is not None:
        if parent_seal is None or parent_seal.node_id != x.parent_id:
            return False
        expected_parent_hash: Optional[str] = parent_seal.seal_hash
    else:
        if parent_seal is not None:
            return False
        expected_parent_hash = None

    if seal.parent_seal_hash != expected_parent_hash:
        return False

    expected_tuple = expected_seal_tuple_hash(x, r, expected_parent_hash)
    if not hmac.compare_digest(seal.tuple_hash, expected_tuple):
        return False

    if not hmac.compare_digest(seal.seal_hash, expected_seal_hash(seal.id, seal.tuple_hash)):
        return False

    return (
        seal.node_id == x.id
        and seal.receipt_id == r.id
        and seal.event_id == d.id
    )


def seal_immutability_ok(a: Seal, b: Seal) -> bool:
    """S2: same seal id implies identical content."""
    if a.id != b.id:
        return True
    return a == b


def mutation_preserves_seal_law(
    old_node: Node,
    new_node: Node,
    sealed_node_ids: Set[str],
) -> bool:
    """S5: sealed nodes cannot be mutated in place."""
    if old_node.id not in sealed_node_ids:
        return True
    return (
        new_node.id != old_node.id
        and new_node.h_x != old_node.h_x
        and new_node.payload.get("version_of") == old_node.id
        and node_hash_ok(new_node)
    )
