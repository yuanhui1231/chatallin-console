"""Copy into backend/tests/test_routing_effort.py in the v15 Gateway checkout."""

import asyncio
import os

import httpx
import pytest
from app.gateway.auth import cloud_agent as grants
from test_gateway_inference_routing import _issue
from test_gateway_inference_routing import offline as offline
from test_gateway_model_routing import _gateway_process, _register_user
from test_gateway_model_routing import (
    isolated_deer_flow_home as isolated_deer_flow_home,
)
from test_gateway_model_routing import routed_gateway as routed_gateway
from test_routing_profiles import API

pytestmark = pytest.mark.no_auto_user


@pytest.mark.parametrize("routed_gateway", ["profiles"], indirect=True)
def test_editable_effort(routed_gateway):
    f = routed_gateway
    f.client.post(
        "/api/v1/auth/initialize",
        json={
            "email": "offline-admin@example.com",
            "password": "Strong-offline-password-123",
        },
    ).raise_for_status()
    headers = {"X-CSRF-Token": f.client.cookies["csrf_token"]}

    def catalog():
        return f.client.get(f"{API}/catalog").raise_for_status().json()

    def patch(path, **payload):
        return f.client.patch(f"{API}/{path}", headers=headers, json=payload)

    initial = {
        "key_id": f.primary.id,
        "upstream_model_id": "gpt-6-luna",
        "display_name": "First",
        "capabilities": ["streaming", "image", "tools"],
    }
    model = (
        f.client.post(
            API + "/models",
            headers=headers,
            json={
                "name": "Luna",
                "inference_profile": "builtin-responses",
                "first_binding": initial,
                "default_effort": "high",
            },
        )
        .raise_for_status()
        .json()["id"]
    )
    public = "routing:" + model

    def reasoning():
        return next(
            m["reasoning"]
            for m in f.client.get("/api/desktop/v1/models").json()["models"]
            if m["id"] == public
        )

    def infer(effort=None, work=False):
        body = {"model": public, "input": "test", "stream": True}
        if effort:
            body["reasoning"] = {"effort": effort}
        token = _issue(f.client, headers["X-CSRF-Token"], public) if work else headers
        post = f.client.post(
            grants.RESPONSES_PATH if work else "/api/desktop/v1/responses",
            headers=token,
            json=body,
        )
        assert post.status_code == 200 and "response.completed" in post.text, post.text[
            :440
        ]
        return f.calls[-1][-1]["reasoning"]["effort"]

    assert reasoning()["effort"]["default"] == "high"
    assert infer() == "high"
    assert infer("max", work=True) == "max"
    assert infer("none") == "none"
    binding = next(b for b in catalog()["bindings"] if b["logical_model_id"] == model)
    path = "bindings/" + binding["id"]
    update = dict(
        revision=1,
        logical_model_id=model,
        model_revision=1,
        upstream_model_id="gpt-6.3-astra",
    )
    assert patch(path, **update, default_effort="none").status_code == 422
    assert patch(path, **update, default_effort="xhigh").status_code == 200
    assert reasoning()["effort"]["default"] == "xhigh"
    assert "none" not in reasoning()["effort"]["values"]
    assert patch("models/" + model, revision=1, default_effort="low").status_code == 409
    assert patch("models/" + model, revision=2, default_effort="low").status_code == 200
    assert infer() == "low"
    assert (
        patch("models/" + model, revision=3, default_effort="auto").status_code == 200
    )
    assert reasoning()["effort"]["default"] == "medium"
    second = {
        **initial,
        "logical_model_id": model,
        "key_id": f.secondary.id,
        "upstream_model_id": "gpt-5.5",
        "model_revision": 4,
    }
    assert (
        f.client.post(
            API + "/bindings", headers=headers, json={**second, "default_effort": "max"}
        ).status_code
        == 422
    )
    f.client.post(
        API + "/bindings", headers=headers, json={**second, "default_effort": "high"}
    ).raise_for_status()
    assert reasoning()["effort"]["values"] == ["low", "medium", "high", "xhigh"]
    assert reasoning()["effort"]["default"] == "high"
    assert (
        patch(
            "models/" + f.profile_ids["portable"], revision=1, default_effort="max"
        ).status_code
        == 200
    )
    assert (
        next(
            m
            for m in f.client.get("/api/desktop/v1/models").json()["models"]
            if m["id"] == "portable"
        )["reasoning"]["effort"]["default"]
        == "max"
    )


@pytest.mark.skipif(
    not os.getenv("CHATALLIN_TEST_CODEX"), reason="needs local managed worker"
)
@pytest.mark.parametrize("routed_gateway", ["migration"], indirect=True)
def test_reasoning_in_work(routed_gateway, tmp_path, isolated_deer_flow_home):
    from test_cloud_agent_model_routing import _submit, _work_client

    f = routed_gateway
    f.config["models"] = []
    f.mode = "usage_then_done"
    f.store.update_logical_model(f.logical, 1, enabled=False)
    model = f.store.create_logical_model(
        "Luna", inference_profile="builtin-responses", published=True
    )
    f.store.create_binding(
        f.primary.id, model, "gpt-6-luna", capabilities={"streaming", "tools", "image"}
    )
    name = "routing:" + model

    async def run(origin, cookies, csrf):
        async with _work_client(
            tmp_path, name, origin, cookies, csrf, namespace=True
        ) as api:
            _, state, _, _ = await _submit(api, name, effort="max")
            assert state == "completed"
            assert f.calls[-1][-1]["reasoning"]["effort"] == "max"

    with (
        _gateway_process(
            tmp_path / "gateway", f.config, home=isolated_deer_flow_home
        ) as origin,
        httpx.Client(base_url=origin, trust_env=False, timeout=20) as client,
    ):
        csrf = _register_user(client)
        asyncio.run(run(origin, client.cookies, csrf))
