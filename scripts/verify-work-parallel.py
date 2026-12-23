"""Offline verification on the v15 Gateway with its actual Chat adapters."""

import pytest
from app.gateway.auth import cloud_agent as grants
from test_gateway_inference_routing import _issue, offline as offline
from test_gateway_model_routing import (
    isolated_deer_flow_home as isolated_deer_flow_home,
    routed_gateway as routed_gateway,
)
from test_routing_outputs import FORMAT, TOOL

pytestmark = pytest.mark.no_auto_user
PATH = "/api/desktop/v1/responses"
FULL = {
    "tools",
    "streaming",
    "parallel_tools",
    "json_mode",
    "json_schema",
    "structured_streaming",
}


@pytest.mark.parametrize("routed_gateway", ["profiles"], indirect=True)
@pytest.mark.parametrize("profile", ["portable", None, "builtin-responses"])
def test_work_desktop_options(routed_gateway, profile):
    f = routed_gateway
    from test_routing_profiles import API

    f.client.post(
        "/api/v1/auth/initialize",
        json={
            "email": "offline-admin@example.com",
            "password": "Strong-offline-password-123",
        },
    ).raise_for_status()
    csrf = f.client.cookies["csrf_token"]
    upstream = "unknown-next-model-901"
    model = {
        "name": "New unlisted model",
        "multiplier": "1",
        "first_binding": {
            "key_id": f.primary.id,
            "upstream_model_id": upstream,
            "display_name": upstream,
            "capabilities": sorted(FULL),
        },
    }
    if profile:
        model["inference_profile"] = profile
    logical = (
        f.client.post(API + "/models", headers={"X-CSRF-Token": csrf}, json=model)
        .raise_for_status()
        .json()["id"]
    )
    catalog = f.client.get(API + "/catalog").raise_for_status().json()
    saved = next(b for b in catalog["bindings"] if b["logical_model_id"] == logical)
    assert set(saved["capabilities"]) == FULL
    assert not f.calls
    name = "routing:" + logical
    row = next(
        m
        for m in f.client.get("/api/desktop/v1/models").json()["models"]
        if m["id"] == name
    )
    assert row["supports_parallel_tools"] and row["streaming_response_formats"] == [
        "json_object",
        "json_schema",
    ]
    private = _issue(f.client, csrf, name)
    for work, parallel, fmt, stream in [
        (True, True, FORMAT, True),
        (False, True, None, True),
        (True, False, {"type": "json_object"}, False),
        (True, None, None, True),
        (False, False, FORMAT, True),
    ]:
        body = dict(model=name, input="Return JSON", stream=stream, tools=[TOOL])
        if parallel is not None:
            body["parallel_tool_calls"] = parallel
        if fmt:
            body["text"] = {"format": fmt}
        before = len(f.calls)
        res = f.client.post(
            grants.RESPONSES_PATH if work else PATH,
            headers=private if work else {"X-CSRF-Token": csrf},
            json=body,
        )
        assert res.status_code == 200, res.text[:400]
        assert len(f.calls) == before + 1, res.text[-420:]
        if stream:
            assert "response.completed" in res.text, res.text[-420:]
        wire = f.calls[-1][-1]
        assert wire["model"] == upstream
        assert wire.get("parallel_tool_calls") is (
            parallel if parallel is not None else work
        )
        if profile == "builtin-responses":
            assert wire.get("text", {}).get("format") == fmt
        else:
            expected = (
                {
                    "type": "json_schema",
                    "json_schema": {k: v for k, v in fmt.items() if k != "type"},
                }
                if fmt == FORMAT
                else fmt
            )
            assert wire.get("response_format") == expected
            assert "text" not in wire


@pytest.mark.parametrize("routed_gateway", ["profiles"], indirect=True)
@pytest.mark.parametrize("profile", ["portable", None])
def test_work_one_target(routed_gateway, profile):
    f = routed_gateway
    logical = f.store.create_logical_model(
        "Split", inference_profile=profile, published=True
    )
    for key, flag in [
        (f.primary, "json_schema"),
        (f.secondary, "structured_streaming"),
    ]:
        f.store.create_binding(
            key.id,
            logical,
            "deepseek-v4.1-flash",
            capabilities={"streaming", "tools", flag},
        )
    name = "routing:" + logical
    headers = _issue(f.client, f.csrf, name)
    body = dict(
        model=name,
        input="Return JSON",
        tools=[TOOL],
        parallel_tool_calls=True,
        stream=True,
        text={"format": FORMAT},
    )
    assert (
        f.client.post(grants.RESPONSES_PATH, headers=headers, json=body).status_code
        == 400
    )
    assert not f.calls
    del body["text"]
    res = f.client.post(grants.RESPONSES_PATH, headers=headers, json=body)
    assert "response.completed" in res.text
    assert f.calls[-1][-1]["parallel_tool_calls"] is False
    assert "response_format" not in f.calls[-1][-1]
