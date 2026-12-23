# 套 3：实验三 · MindIE-Motor + MemCache + 纯 HBM KV 亲和（无 jemalloc · 官方 3.2.0 零改造推荐版）

- **适用镜像**：`swr.cn-south-1.myhuaweicloud.com/ascendhub/mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`（无需手动安装 `libjemalloc2`，零节点文件改动）
- **与套 1 的严格单变量差异（仅 4 项）**：
  1. `prefill_scheduler_type`: `"load_balance"` → `"kv_cache_affinity"`
  2. 新增 `kv_affinity`: `{"mode": "unified", "load_weight": 0.3, "hit_rate_threshold": 0.05}`
  3. Prefill 新增 `kv-events-config`（ZMQ 基准端口 `5557` / `6557`）
  4. 新增顶层 `kv_conductor_config`: `{"block_size": 128, "http_server_port": 13333}`
- **关键修复**：Prefill 与 Decode 均配置 `"MF_HYBM_ENABLE_4K_PAGE": 1`，并显式包含 `"motor_kv_conductor_env": {}`，彻底解决碎片化节点下实验三启动时 Prefill `halMemAlloc ret:6` 与 Decode `WaitQpReady` 段错误。
