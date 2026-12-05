import unittest

from scripts.tct_complete_plus import (
    EIGHT_SOURCES,
    DurableEvent,
    Grant,
    H,
    Node,
    Policy,
    Profile,
    Receipt,
    RoundTrip,
    Seal,
    State,
    Witness,
    activation_allowed,
    canon_policy,
    complete_plus,
    expected_seal_hash,
    expected_seal_tuple_hash,
    hierarchy_structural_ok,
    policy_refines,
    verify_seal,
)

MEDIATOR_KEY = b"test-mediator-secret-key"


def make_valid_bundle(
    node_id: str = "node-1",
    profile: Profile = Profile.S,
    pi_obs: Policy | None = None,
    pi_commit: Policy | None = None,
    parent: Node | None = None,
    dataset_id: str = "db-primary-wal",
    s_time: int = 100,
    d_time: int = 110,
    hold_until: int = 120,
):
    pi_obs = pi_obs or Policy(name="p-v1", rules={"max_spend": 100}, guard=True)
    pi_commit = pi_commit or pi_obs
    effect = {"op": "create_order", "qty": 60}
    effect_hash = H("tct.effect.v1", effect)

    witnesses = {
        "wV": Witness("wV", "validator-svc", "dig-v"),
        "wAu": Witness("wAu", "authn-svc", "dig-au"),
        "wAz": Witness("wAz", "evidence-svc", "dig-az"),
        "wEn": Witness("wEn", "policy-svc", "dig-en"),
        "wT": Witness("wT", "clock-svc", "dig-t"),
    }
    gate_binding = {"V": "wV", "Au": "wAu", "Az": "wAz", "En": "wEn", "T": "wT"}

    rt = RoundTrip(
        nl0="Order 60 units",
        p0={"qty": 60, "item": "sku-1"},
        nl1="Order 60 units of sku-1",
        p1={"item": "sku-1", "qty": 60},
        rt_w_result=True,
    )

    node = Node(
        id=node_id,
        objective="procure-inventory",
        params={"qty": 60, "item": "sku-1"},
        Q_x="plan-hash-1",
        required_b_ordinals=frozenset({0}),
        m_x=profile,
        pi_obs=pi_obs,
        pi_commit=pi_commit,
        rt=rt,
        t_min=90,
        t_max=150,
        dataset_id=dataset_id,
        effect_hash=effect_hash,
        seal_epoch=1,
        nonce=f"nonce-{node_id}",
        parent_id=parent.id if parent else None,
        parent_hash=parent.h_x if parent else None,
        witnesses=witnesses,
        gate_binding=gate_binding,
    )
    node.h_x = node.expected_h_x()
    node.mediator_sig = node.expected_mediator_sig(MEDIATOR_KEY)

    # Post-seal Mechanism-B grant (issuer != witness.producer)
    node.grants[0] = Grant(
        id="grant-0",
        plan_ordinal=0,
        mechanism="B",
        issuer="authority-issuer-svc",
        witness_id="wAz",
        node_id=node.id,
        h_x=node.h_x,
        Q_x=node.Q_x,
        dataset_id=dataset_id,
        effect_hash=effect_hash,
        nonce=f"g-nonce-{node_id}-0",
        hold_until=hold_until,
        az_pass=True,
    )

    state = State(
        q_req=node.Q_x,
        m_req=profile,
        pi_obs=pi_obs,
        obs_tokens={src: {"tok-1": True} for src in EIGHT_SOURCES},
        source_epoch={src: 7 for src in EIGHT_SOURCES},
        fence_epoch=7,
        compatible_for={node.h_x: True},
        registry_ok=True,
        exec_allowed=True,
        coordination_safe=True,
        objective_bound=True,
        pre_ok=True,
        preserves_ok=True,
        gate_v_pass=True,
        gate_en_pass=True,
    )

    receipt = Receipt(
        id=f"rcpt-{node_id}",
        node_id=node.id,
        event_id=f"evt-{node_id}",
        h_x=node.h_x,
        mediator_sig=node.mediator_sig,
        h_gamma=node.h_gamma(),
        h_w=node.h_witness(),
        m_x=profile,
        pi_obs_canon=canon_policy(pi_obs),
        pi_commit_canon=canon_policy(pi_commit),
        dataset_id=dataset_id,
        effect_hash=effect_hash,
        pre_state_hash="pre-state-abc",
        post_state_hash="post-state-def",
    )

    event = DurableEvent(
        id=receipt.event_id,
        dataset_id=dataset_id,
        durable=True,
        d_time=d_time,
        payload={
            "observed_effect": effect,
            "receipt_id": receipt.id,
            "node_id": receipt.node_id,
            "event_id": receipt.event_id,
            "h_x": receipt.h_x,
            "mediator_sig": receipt.mediator_sig,
            "h_gamma": receipt.h_gamma,
            "h_w": receipt.h_w,
            "m_x": receipt.m_x.value,
            "pi_obs_canon": receipt.pi_obs_canon,
            "pi_commit_canon": receipt.pi_commit_canon,
            "dataset_id": receipt.dataset_id,
            "effect_hash": receipt.effect_hash,
            "pre_state_hash": receipt.pre_state_hash,
            "post_state_hash": receipt.post_state_hash,
        },
    )

    return node, state, receipt, event, s_time, hold_until


def make_seal(node: Node, receipt: Receipt, parent_seal: Seal | None = None) -> Seal:
    parent_hash = parent_seal.seal_hash if parent_seal else None
    t_hash = expected_seal_tuple_hash(node, receipt, parent_hash)
    s_id = f"seal-{node.id}"
    return Seal(
        id=s_id,
        node_id=node.id,
        receipt_id=receipt.id,
        event_id=receipt.event_id,
        parent_seal_hash=parent_hash,
        tuple_hash=t_hash,
        seal_hash=expected_seal_hash(s_id, t_hash),
    )


class TestCompletePlusFalsification(unittest.TestCase):
    def test_valid_tct_s_and_seal(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle(profile=Profile.S)
        self.assertTrue(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))
        self.assertTrue(activation_allowed(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))
        seal = make_seal(node, receipt)
        self.assertTrue(verify_seal(seal, node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_valid_tct_c_after_policy_drift_preserves_h_x(self):
        pi_obs = Policy(name="p-v1", rules={"cap": 100}, guard=True)
        pi_commit = Policy(name="p-v2", rules={"cap": 120}, guard=True)
        node, state, receipt, event, s_time, hold_until = make_valid_bundle(
            profile=Profile.C, pi_obs=pi_obs, pi_commit=pi_commit
        )
        # h_x remains valid under TCT-C even though pi_commit != pi_obs
        self.assertTrue(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_reversed_holding_interval_toctou_gap(self):
        # Regression test for Part B's reversed inequality: hold_until < d_time MUST fail
        node, state, receipt, event, s_time, _ = make_valid_bundle(
            s_time=100, d_time=115, hold_until=110
        )
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, 110, MEDIATOR_KEY))

    def test_rejects_caller_hold_until_that_is_not_the_grant_deadline(self):
        # Grant deadline sits outside t_max. An in-window caller hold_until
        # must not launder TemporalOK+ / AuthorizedExact+.
        node, state, receipt, event, s_time, _ = make_valid_bundle(
            s_time=100, d_time=110, hold_until=120
        )
        old = node.grants[0]
        node.grants[0] = Grant(**{**old.__dict__, "hold_until": node.t_max + 1})
        self.assertFalse(
            complete_plus(node, state, receipt, event, s_time, 120, MEDIATOR_KEY)
        )

    def test_rejects_forged_h_x_in_complete(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle()
        node.h_x = "0" * 64
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_forged_mediator_signature(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle()
        node.mediator_sig = "f" * 64
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_provenance_only_witness_in_complete(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle()
        node.witnesses["wV"] = Witness("wV", "validator-svc", "dig-v", provenance_only=True)
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_missing_mechanism_b_grant_vacuous_pass(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle()
        node.grants.clear()
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_grant_replayed_from_other_envelope_or_db(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle()
        old = node.grants[0]
        node.grants[0] = Grant(
            **{**old.__dict__, "dataset_id": "db-other-replica"}
        )
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_producer_equals_issuer_separation_violation(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle()
        old = node.grants[0]
        node.grants[0] = Grant(
            **{**old.__dict__, "issuer": "evidence-svc"}  # same as wAz.producer
        )
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_roundtrip_divergence(self):
        node, state, receipt, event, s_time, hold_until = make_valid_bundle()
        node.rt = RoundTrip(nl0="a", p0={"qty": 60}, nl1="b", p1={"qty": 61}, rt_w_result=True)
        node.h_x = node.expected_h_x()
        node.mediator_sig = node.expected_mediator_sig(MEDIATOR_KEY)
        self.assertFalse(complete_plus(node, state, receipt, event, s_time, hold_until, MEDIATOR_KEY))

    def test_rejects_unrelated_parent_seal(self):
        p_node, p_state, p_rcpt, p_evt, p_s, p_h = make_valid_bundle(node_id="parent-1")
        other_node, _, other_rcpt, _, _, _ = make_valid_bundle(node_id="unrelated-99")
        other_seal = make_seal(other_node, other_rcpt)

        c_node, c_state, c_rcpt, c_evt, c_s, c_h = make_valid_bundle(
            node_id="child-1", parent=p_node
        )
        self.assertTrue(hierarchy_structural_ok({p_node.id: p_node, c_node.id: c_node}))
        bad_child_seal = make_seal(c_node, c_rcpt, parent_seal=other_seal)
        self.assertFalse(
            verify_seal(
                bad_child_seal, c_node, c_state, c_rcpt, c_evt, c_s, c_h, MEDIATOR_KEY,
                parent_seal=other_seal,
            )
        )

        # Valid parent seal succeeds
        good_parent_seal = make_seal(p_node, p_rcpt)
        good_child_seal = make_seal(c_node, c_rcpt, parent_seal=good_parent_seal)
        self.assertTrue(
            verify_seal(
                good_child_seal, c_node, c_state, c_rcpt, c_evt, c_s, c_h, MEDIATOR_KEY,
                parent_seal=good_parent_seal,
            )
        )

    def test_policy_refines_none_rule_not_bypassed_by_missing_key(self):
        parent = Policy(name="p", rules={"opt": None}, guard=True)
        child_missing = Policy(name="c", rules={}, guard=True)
        child_present = Policy(name="c", rules={"opt": None}, guard=True)
        self.assertFalse(policy_refines(child_missing, parent))
        self.assertTrue(policy_refines(child_present, parent))


if __name__ == "__main__":
    unittest.main(verbosity=2)
