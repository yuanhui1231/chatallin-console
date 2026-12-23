"""Gateway provider DNS. Local fixtures only, without provider credentials or Internet."""
import ipaddress
from pathlib import Path

import httpx
import pytest

pytestmark = pytest.mark.no_auto_user


@pytest.fixture
def endpoints(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "examples/deerflow-extension-model-routing"))
    monkeypatch.setenv("CHATALLIN_ROUTING_DNS", "synthetic-alidns")
    from deerflow_extension_model_routing import public_endpoints
    return public_endpoints


@pytest.mark.parametrize("path", ["/v1/models", "/v1/responses", "/v1/chat/completions", "/v1/messages"])
def test_proxy_dns_is_hostname_only_and_keeps_tls_identity(endpoints, monkeypatch, path):
    from deerflow_extension_web_preview import dns

    calls = []
    monkeypatch.setattr(dns, "resolve_host_addresses", lambda _: [ipaddress.ip_address("198.18.0.12"), ipaddress.ip_address("2001:2::11")])
    monkeypatch.setattr(dns, "_resolve_alidns", lambda host: calls.append(host) or [ipaddress.ip_address("8.8.8.8")])
    request = httpx.Request("GET" if path.endswith("/models") else "POST", f"https://provider.example:8443{path}", headers={"Authorization": "offline-test"})
    pinned = endpoints._pin(request)
    assert calls == ["provider.example"]
    assert pinned.url.host == "8.8.8.8" and pinned.url.path == path
    assert pinned.headers["host"] == "provider.example:8443"
    assert pinned.extensions["sni_hostname"] == "provider.example"
    assert pinned.headers["authorization"] == "offline-test"


@pytest.mark.parametrize("addresses", [[], ["10.1.1.1"], ["127.0.0.1"], ["198.18.0.9", "192.168.0.1"], ["::1", "2001:2::42"]])
def test_no_external_dns_for_private_or_mixed_results(endpoints, monkeypatch, addresses):
    from deerflow_extension_web_preview import dns

    monkeypatch.setattr(dns, "resolve_host_addresses", lambda _: list(map(ipaddress.ip_address, addresses)))
    monkeypatch.setattr(dns, "_resolve_alidns", lambda _: pytest.fail("unexpected external DNS"))
    with pytest.raises(endpoints.EndpointNotPublic):
        endpoints._pin(httpx.Request("GET", "https://provider.example/v1/models"))


@pytest.mark.parametrize("fallback", [[], ["127.0.0.1"], ["8.8.8.8", "169.254.169.254"], ["198.18.0.9"], ["::1"], None])
def test_failed_or_unsafe_dns_never_pins(endpoints, monkeypatch, fallback):
    from deerflow_extension_web_preview import dns

    def lookup(host):
        if fallback is None:
            raise httpx.ConnectTimeout("offline")
        return list(map(ipaddress.ip_address, fallback))

    monkeypatch.setattr(dns, "resolve_host_addresses", lambda _: [ipaddress.ip_address("198.18.0.12")])
    monkeypatch.setattr(dns, "_resolve_alidns", lookup)
    with pytest.raises(endpoints.EndpointNotPublic):
        endpoints._pin(httpx.Request("GET", "https://provider.example/v1/models"))


def test_public_dns_is_unchanged_and_fallback_is_opt_in(endpoints, monkeypatch):
    from deerflow.community import url_safety
    from deerflow_extension_web_preview import dns

    monkeypatch.setattr(dns, "resolve_host_addresses", lambda _: [ipaddress.ip_address("8.8.8.8")])
    monkeypatch.setattr(dns, "_resolve_alidns", lambda _: pytest.fail("unexpected external DNS"))
    request = httpx.Request("GET", "https://provider.example/v1/models")
    assert endpoints._pin(request).url.host == "8.8.8.8"
    monkeypatch.delenv("CHATALLIN_ROUTING_DNS")
    monkeypatch.setattr(url_safety, "resolve_host_addresses", lambda _: [ipaddress.ip_address("198.18.0.12")])
    with pytest.raises(endpoints.EndpointNotPublic):
        endpoints._pin(request)
