"""Offline upstream capability probes, through the authenticated admin API."""

import base64
import json
import zlib

import pytest
from test_gateway_inference_routing import offline as offline
from test_gateway_model_routing import (
    isolated_deer_flow_home as isolated_deer_flow_home,
)
from test_gateway_model_routing import (
    routed_gateway as routed_gateway,
)
from test_native_routing import (
    _admin,
    _fixture,
    _key,
    _tools_wire,
)
from test_native_routing import (
    upstream as upstream,
)

pytestmark = pytest.mark.no_auto_user
API = "/api/model-routing"


@pytest.mark.parametrize("routed_gateway", ["profiles"], indirect=True)
def test_capabilities(routed_gateway):
    f = routed_gateway
    path = API + "/keys/" + f.primary.id + "/capabilities"
    f.client.post(
        "/api/v1/auth/initialize",
        json={
            "email": "offline-admin@example.com",
            "password": "Strong-offline-password-123",
        },
    ).raise_for_status()
    headers = {"X-CSRF-Token": f.client.cookies["csrf_token"]}
    catalog = f.client.get(API + "/catalog").json()
    assert catalog["capability_probes"]
    key = next(k for k in catalog["keys"] if k["id"] == f.primary.id)
    base = dict(revision=key["revision"], upstream_model_id="unknown-model")

    def run(check, **kwargs):
        response = f.client.post(
            path, headers=headers, json={**base, "check": check, **kwargs}
        )
        assert response.status_code == 200, response.text
        assert response.headers["cache-control"] == "no-store"
        return response.json()

    assert f.client.post(path, json={**base, "check": "tools"}).status_code == 403
    for extra in [
        dict(check="other"),
        dict(check="tools", messages=[]),
        dict(check="web_search"),
    ]:
        assert (
            f.client.post(path, headers=headers, json={**base, **extra}).status_code
            == 422
        )
    assert run("history") == {"results": {}}
    assert not f.calls
    assert run("streaming")["passed"] == ["streaming"]
    assert run("streaming", inference_profile="portable")["passed"] == ["streaming"]
    assert run("json_mode")["passed"] == []
    assert run("streaming", inference_profile="builtin-responses")["passed"] == []
    assert f.calls[-1][0].endswith("/responses")

    def answer(payload, _):
        if "tools" in payload:
            calls = [
                {
                    "index": i,
                    "id": str(i),
                    "type": "function",
                    "function": {"name": n, "arguments": json.dumps({"n": v})},
                }
                for i, (n, v) in enumerate([("read_a", 13), ("read_b", 29)])
            ]
            return {
                "index": 0,
                "delta": {"tool_calls": calls},
                "finish_reason": "tool_calls",
            }
        fields = payload["response_format"]["json_schema"]["schema"]["properties"]
        text = json.dumps({k: v["enum"][0] for k, v in fields.items()})
        return {"index": 0, "delta": {"content": text}, "finish_reason": "stop"}

    f.work_reply = answer
    assert run("tools")["passed"] == ["tools", "parallel_tools"]
    assert run("json_schema")["passed"] == ["json_schema"]
    before = len(f.calls)
    history = run("history")["results"]
    assert set(history) == {"streaming", "tools", "json_mode", "json_schema"}
    assert run("history", upstream_model_id="other") == {"results": {}}
    assert len(f.calls) == before
    assert all(set(entry) == {"passed", "at", "code"} for entry in history.values())

    def vision(payload, _):
        uri = payload["messages"][0]["content"][1]["image_url"]["url"]
        png = base64.b64decode(uri.split(",")[1])
        assert png[37:41] == b"IDAT"
        raw = zlib.decompress(png[41:-16])
        colors = {
            "000000": "black",
            "ffffff": "white",
            "ff0000": "red",
            "00ff00": "green",
            "0000ff": "blue",
            "ffff00": "yellow",
        }
        labels = [
            colors[raw[offset : offset + 3].hex()] for offset in range(1, 961, 240)
        ]
        return {
            "index": 0,
            "delta": {"content": " ".join(labels)},
            "finish_reason": "stop",
        }

    f.work_reply = vision
    assert run("image")["passed"] == ["image"]
    del f.work_reply
    f.mode = "done_without_reason"
    assert not run("streaming")["passed"]
    f.mode = "normal"
    assert run("streaming", run_id="1" * 32)["passed"] == ["streaming"]
    run("json_mode", run_id="2" * 32)
    assert set(run("history")["results"]) == {"streaming"}
    assert (
        f.client.post(
            path,
            headers=headers,
            json={**base, "check": "streaming", "revision": 99999},
        ).status_code
        == 409
    )
    f.client.post(
        API + "/keys/" + f.primary.id + "/rotate",
        headers=headers,
        json={"revision": base["revision"], "secret": "fake-rotated-secret-123456"},
    ).raise_for_status()
    assert run("history", revision=base["revision"] + 1) == {"results": {}}


@pytest.mark.parametrize("routed_gateway", ["custom_providers"], indirect=True)
@pytest.mark.parametrize("kind", ["anthropic", "gemini", "openai-compatible"])
def test_relay(routed_gateway, upstream, kind):
    f = routed_gateway
    headers = _admin(f)
    key = _key(f, headers, kind)
    path = API + "/keys/" + key["id"] + "/capabilities"

    def run(check, **kw):
        return (
            f.client.post(
                path,
                headers=headers,
                json=dict(revision=1, upstream_model_id="sample", check=check, **kw),
            )
            .raise_for_status()
            .json()
        )

    if kind == "openai-compatible":

        def stream(*events):
            return (
                200,
                "text/event-stream",
                "".join("data: " + json.dumps(e) + "\n\n" for e in events).encode(),
            )

        options = dict(inference_profile="builtin-responses")

        def done(output):
            return {
                "type": "response.completed",
                "response": {"status": "completed", "output": output},
            }

        def delta(text):
            return {"type": "response.output_text.delta", "delta": text}

        tools = [
            dict(
                type="function_call", call_id=k, name=k, arguments=json.dumps({"n": v})
            )
            for k, v in [("read_a", 13), ("read_b", 29)]
        ]
        upstream.queue.extend(
            [
                stream(delta("OK"), done([])),
                stream(done(tools)),
                stream(delta('{"color":'), delta('"blue"}'), done([])),
                stream(delta("BLUE"), done([])),
                stream(delta("OK")),
                stream(done([dict(type="web_search_call", status="completed")])),
            ]
        )
        assert run("streaming", **options)["passed"] == ["streaming"]
        assert run("tools", **options)["passed"] == ["tools", "parallel_tools"]
        assert run("json_mode", **options)["passed"] == [
            "json_mode",
            "structured_streaming",
        ]
        assert run("json_mode", **options)["passed"] == []
        assert run("streaming", **options)["passed"] == []
        assert run("web_search", **options)["passed"] == ["web_search"]
        assert all(
            request[1].endswith("/responses") and request[3]["store"] is False
            for request in upstream.requests
        )
    else:
        upstream.queue.extend(
            [_fixture(kind, True), _tools_wire(kind, "read_a", {"n": 13})]
        )
        assert run("streaming")["passed"] == ["streaming"]
        assert run("single")["passed"] == ["tools"]
    upstream.queue.append((429, "application/json", b'{"error":"do not leak"}'))
    assert run("streaming")["code"] == "limited"
    assert len(upstream.requests) == (7 if kind == "openai-compatible" else 3)
