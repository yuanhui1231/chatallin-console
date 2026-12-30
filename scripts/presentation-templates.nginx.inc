# Include in the console's server block. Define chatallin_agent_worker as
# the same private upstream used by the workbench. Forward the caller's
# catalog header unchanged. Gateway validates the session and administrator.
location ^~ /api/codex-agent/v1/library/presentation-templates {
    if ($uri !~ "^/api/codex-agent/v1/library/presentation-templates(/|$)") { return 404; }
    proxy_pass http://chatallin_agent_worker/v1/library/presentation-templates;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header Connection "";
    proxy_set_header X-ChatAllIn-Cloud-Agent-Key "";
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_cache off;
    proxy_next_upstream off;
    proxy_redirect off;
    proxy_hide_header Cache-Control;
    add_header Cache-Control "no-store" always;

    # Match Work's multipart envelope for two decks plus cover and headers.
    client_max_body_size 1033m;
}
