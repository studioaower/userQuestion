# 套 1：实验二 · MindIE-Motor + MemCache 池化（无 jemalloc · 官方 3.2.0 零改造推荐版）

- **适用镜像**：`swr.cn-south-1.myhuaweicloud.com/ascendhub/mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`（无需手动安装 `libjemalloc2`，零节点文件改动）
- **调度策略**：`prefill_scheduler_type = "load_balance"`，`decode_scheduler_type = "load_balance"`，`num_workers = 4`
- **关键修复**：Prefill 与 Decode 均配置 `"MF_HYBM_ENABLE_4K_PAGE": 1`，彻底避免宿主机 Page Cache 碎片化导致 `halMemAlloc ret:6` 及其连带引发的 Decode `RdmaTransportManager::WaitQpReady()` 析构竞态段错误；同时移除 `LD_PRELOAD` 对齐 MindIE-Motor `!1132` 与 vLLM-Ascend `#18553`。
- **部署前建议**：先彻底清理旧 RBG（避免旧 MetaService 残留半死 rank），并在 4 台业务节点执行 `echo 3 > /proc/sys/vm/drop_caches` 优先命中 2 MiB 大页。
