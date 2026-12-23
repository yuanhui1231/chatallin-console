"""The pinned App Server, real Worker and real Gateway against a loopback provider."""

import asyncio
import json
import os
from pathlib import Path

import httpx
import pytest
from test_gateway_inference_routing import EXCHANGE
from test_gateway_inference_routing import offline as offline
from test_gateway_model_routing import _gateway_process, _register_user
from test_gateway_model_routing import (
    isolated_deer_flow_home as isolated_deer_flow_home,
)
from test_gateway_model_routing import routed_gateway as routed_gateway

from app.cloud_agent.engine import AppServer, EngineSettings
from app.cloud_agent.gateway import ModelBridge
from app.cloud_agent.gateway_grants import GatewayGrants
from app.cloud_agent.tools import WorkspaceTools
from app.gateway.auth import cloud_agent as grants

pytestmark = [
    pytest.mark.no_auto_user,
    pytest.mark.skipif(
        not os.getenv("CHATALLIN_TEST_CODEX"),
        reason="set CHATALLIN_TEST_CODEX to the pinned Codex CLI",
    ),
]


@pytest.mark.parametrize("routed_gateway", ["profiles"], indirect=True)
def test_work_parallel_reads(routed_gateway, tmp_path, isolated_deer_flow_home):
    f = routed_gateway
    logical = f.store.create_logical_model(
        "Work Parallel", inference_profile="portable", published=True
    )
    f.store.create_binding(
        f.primary.id,
        logical,
        "deepseek-v4.1-flash",
        capabilities={"streaming", "tools", "parallel_tools"},
    )
    alias = f"routing:{logical}"
    reads = []
    both = asyncio.Event()

    def answer(payload, first):
        if first:
            calls = [
                {
                    "index": i,
                    "type": "function",
                    "id": f"call_{i}",
                    "function": {
                        "name": "workspace_read",
                        "arguments": json.dumps({"path": name}),
                    },
                }
                for i, name in enumerate(["a.txt", "b.txt"])
            ]
            return {
                "index": 0,
                "delta": {"role": "assistant", "tool_calls": calls},
                "finish_reason": "tool_calls",
            }
        return {
            "index": 0,
            "delta": {"role": "assistant", "content": "Both files read."},
            "finish_reason": "stop",
        }

    f.work_reply = answer

    class Workspace:
        async def read_file(self, path):
            reads.append(path)
            if len(reads) == 2:
                both.set()
            # A serialized worker would time out before the second read starts.
            await asyncio.wait_for(both.wait(), 3)
            return ("offline-" + path).encode()

    async def borrow():
        return Workspace()

    async def run(origin, grant):
        done = asyncio.get_running_loop().create_future()

        async def event(method, params):
            if method == "turn/completed" and not done.done():
                done.set_result(params["turn"]["status"])

        async with httpx.AsyncClient(trust_env=False, timeout=20) as client:
            async with ModelBridge(
                client,
                origin,
                alias,
                grant=grant["grant"],
                grants=GatewayGrants(client, origin, EXCHANGE),
            ) as bridge:
                await bridge.verify_owner(grant["user_id"])
                settings = EngineSettings(
                    alias, bridge.url, capabilities=bridge.model_capabilities
                )
                async with await AppServer.launch(
                    Path(os.environ["CHATALLIN_TEST_CODEX"]),
                    tmp_path / "engine",
                    settings,
                    bridge.token,
                ) as engine:
                    thread = await engine.thread(existing=None, tools=True)
                    engine.tools = WorkspaceTools(thread, borrow)
                    engine.notification = event
                    await engine.turn(thread, "Read the fixture.")
                    return await asyncio.wait_for(done, timeout=45)

    with (
        _gateway_process(
            tmp_path / "gateway", f.config, home=isolated_deer_flow_home
        ) as origin,
        httpx.Client(base_url=origin, trust_env=False, timeout=20) as client,
    ):
        headers = {
            "X-CSRF-Token": _register_user(client),
            grants.SERVICE_HEADER: EXCHANGE,
        }
        grant = (
            client.post(grants.GRANT_PATH, headers=headers, json={"model": alias})
            .raise_for_status()
            .json()
        )
        state = asyncio.run(run(origin, grant))

    assert state == "completed" and len(f.calls) == 2
    assert f.calls[0][2]["parallel_tool_calls"] is True
    assert sorted(reads) == ["a.txt", "b.txt"]
    messages = f.calls[1][2]["messages"]
    assert {
        m["tool_call_id"]: m["content"] for m in messages if m["role"] == "tool"
    } == {"call_0": "offline-a.txt", "call_1": "offline-b.txt"}
