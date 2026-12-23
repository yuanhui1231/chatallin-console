"""Run in backend/tests of a v15 gateway with the response options patch."""

import pytest
from app.gateway.auth import cloud_agent as grants
from test_gateway_inference_routing import _issue
from test_gateway_inference_routing import offline as offline
from test_gateway_model_routing import (
    isolated_deer_flow_home as isolated_deer_flow_home,
)
from test_gateway_model_routing import routed_gateway as routed_gateway

pytestmark = pytest.mark.no_auto_user
FORMAT = {
    "type": "json_schema",
    "strict": True,
    "name": "codex_output_schema",
    "schema": {
        "type": "object",
        "properties": {"ok": {"type": "boolean"}},
        "required": ["ok"],
        "additionalProperties": False,
    },
}
TOOL = {
    "type": "function",
    "name": "list_files",
    "parameters": {"type": "object", "properties": {}},
}


@pytest.mark.parametrize("routed_gateway", ["profiles"], indirect=True)
def test_native_options(routed_gateway):
    f = routed_gateway
    model = f.store.create_logical_model(
        "Structured", inference_profile="builtin-responses", published=True
    )
    name = "routing:" + model
    caps = {
        "streaming",
        "tools",
        "parallel_tools",
        "json_schema",
        "json_mode",
        "structured_streaming",
    }
    f.store.create_binding(f.primary.id, model, "gpt-6.3-astra", capabilities=caps)
    headers = {"X-CSRF-Token": f.csrf}
    row = next(
        m
        for m in f.client.get("/api/desktop/v1/models").json()["models"]
        if m["id"] == name
    )
    assert row["supports_parallel_tools"]
    assert (
        row["streaming_response_formats"]
        == row["response_formats"]
        == ["json_object", "json_schema"]
    )
    work = _issue(f.client, f.csrf, name)

    def send(fmt, stream, parallel, private=False):
        body = {
            "model": name,
            "input": "Reply with JSON.",
            "stream": stream,
            "tools": [TOOL],
            "parallel_tool_calls": parallel,
            "text": {"format": fmt},
        }
        return f.client.post(
            grants.RESPONSES_PATH if private else "/api/desktop/v1/responses",
            headers=work if private else headers,
            json=body,
        )

    for fmt, stream, parallel, private in [
        (FORMAT, True, False, True),
        (FORMAT, True, True, False),
        ({"type": "json_object"}, False, False, False),
        ({"type": "json_object"}, True, True, False),
    ]:
        response = send(fmt, stream, parallel, private)
        assert response.status_code == 200, response.text[:430]
        if stream:
            assert "response.completed" in response.text, response.text[:430]
        body = f.calls[-1][-1]
        assert body["text"]["format"] == fmt
        assert body["parallel_tool_calls"] is parallel
    before = len(f.calls)
    for bad in [
        dict(FORMAT, schema={"$ref": "https://example.org/schema"}),
        dict(FORMAT, strict=1),
        dict(FORMAT, extra="bad"),
        dict(FORMAT, description="a" * 66000),
        {"type": "other"},
    ]:
        assert send(bad, True, False).status_code == 400
    assert send(FORMAT, True, 1).status_code == 400
    assert len(f.calls) == before


@pytest.mark.parametrize("routed_gateway", ["profiles"], indirect=True)
def test_no_split_contract(routed_gateway):
    f = routed_gateway
    model = f.store.create_logical_model(
        "Split", inference_profile="builtin-responses", published=True
    )
    name = "routing:" + model
    for key, flag in [
        (f.primary, "json_schema"),
        (f.secondary, "structured_streaming"),
    ]:
        f.store.create_binding(
            key.id, model, "gpt-6.3-astra", capabilities={"streaming", "tools", flag}
        )
    body = {
        "model": name,
        "input": "Return JSON",
        "stream": True,
        "tools": [TOOL],
        "parallel_tool_calls": True,
        "text": {"format": FORMAT},
    }
    path = "/api/desktop/v1/responses"
    headers = {"X-CSRF-Token": f.csrf}
    assert f.client.post(path, headers=headers, json=body).status_code == 400
    assert not f.calls
    body["stream"] = False
    assert f.client.post(path, headers=headers, json=body).status_code == 200
    assert f.calls[-1][-1]["parallel_tool_calls"] is False
    assert f.calls[-1][-1]["text"]["format"] == FORMAT
