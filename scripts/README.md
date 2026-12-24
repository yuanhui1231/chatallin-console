# 管理台部署与路由回归

`deploy-local.mjs` 支持[首次发布和后续更新](../README.md#从-git-部署)。管理台不分发 Gateway 进程、私有配置或数据库。

此目录中 `routing-v15-*.patch` 和 `verify-*.py` 是早期独立 v15 实例的历史材料。新版本的实现和测试由 Web 项目的 Gateway 和 Worker 共同维护。部署时不要把这些旧文件覆盖到新版本。

| 功能 | Web 仓库中位于 `backend/tests/` 的回归 |
| --- | --- |
| 扩展安装和 DNS | `test_routing_installation.py`、`test_routing_synthetic_dns.py` |
| 模型与绑定 | `test_routing_effort.py`、`test_routing_outputs.py`、`test_capability_probe.py` |
| Work | `test_work_parallel.py`、`test_work_execution.py`、`test_work_read_gate.py` |
| 用户与报表 | `test_admin_users_router.py`、`test_console_router.py`、`test_billing_journal.py` |
| 计量与扣费 | `test_routing_billing.py`、`test_billing_chat_work.py`、`test_restore_usage_samples.py` |
