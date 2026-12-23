"""Exercise the worker's per-turn workspace gate without a real workspace."""

import asyncio
from types import SimpleNamespace

import pytest
from app.cloud_agent.tools import WorkspaceTools

pytestmark = pytest.mark.asyncio


def router(session):
    async def borrow():
        return session

    tools = WorkspaceTools("turn", borrow)

    def submit(identity, name="workspace_read", **kw):
        return asyncio.create_task(
            tools(
                "item/tool/call",
                dict(
                    threadId="turn",
                    callId=identity,
                    tool=name,
                    arguments={"path": identity, **kw},
                ),
            )
        )

    return submit


async def test_read_write_order_and_idempotency():
    first = asyncio.Event()
    release = asyncio.Event()
    events = []

    async def read(path):
        events.append(path)
        first.set()
        await release.wait()
        return b"example"

    async def write(path, data):
        events.append(path)
        await asyncio.sleep(0.02)
        events.append("written")

    submit = router(SimpleNamespace(read_file=read, write_file=write))
    a = submit("a")
    await asyncio.wait_for(first.wait(), 2)
    duplicate = submit("a")
    b = submit("b", "workspace_write", text="hello")
    c = submit("c")
    await asyncio.sleep(0.02)
    assert events == ["a"]
    release.set()
    replies = await asyncio.wait_for(asyncio.gather(a, duplicate, b, c), 2)
    assert all(r["success"] for r in replies)
    assert events == ["a", "b", "written", "c"]
    assert not (await submit("a", path="other"))["success"]


async def test_limit_and_cancelled_writer():
    release = asyncio.Event()
    started = asyncio.Event()
    calls = []

    async def read(path):
        calls.append(path)
        if len(calls) == 4:
            started.set()
        await release.wait()
        return b"x"

    submit = router(SimpleNamespace(read_file=read))
    requests = [submit(str(i)) for i in range(5)]
    await asyncio.wait_for(started.wait(), 2)
    await asyncio.sleep(0.01)
    assert len(calls) == 4
    writer = submit("w", "workspace_write", text="no")
    await asyncio.sleep(0.01)
    writer.cancel()
    with pytest.raises(asyncio.CancelledError):
        await writer
    release.set()
    await asyncio.wait_for(asyncio.gather(*requests), 2)
    assert (await asyncio.wait_for(submit("last"), 1))["success"]
    assert calls == ["0", "1", "2", "3", "4", "last"]
