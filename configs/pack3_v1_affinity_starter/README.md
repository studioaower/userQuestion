# MindIE-Motor 纯 HBM KV 亲和稳健起步版（`configs/pack3_v1_affinity_starter/`）

## 适用目标
在**完全不改动引擎 DP/TP 拓扑和显存参数**的最低风险前提下，正确开启**纯 HBM (L1) KV 亲和**（叠加数据面 MemCache 池化），适配 AgentX / 多轮高复用场景验证。

## 核心改动清单（相对 MindIE-Motor 纯池化零劣化对齐版）
1. `prefill_scheduler_type: "kv_cache_affinity"` + 显式配置 `kv_affinity: {"mode": "unified", "load_weight": 1.0, "hit_rate_threshold": 0.05}`（默认均衡权重，防止热点倾斜，同时过滤极低命中噪音）。
2. Prefill `kv-events-config` 补全 `replay_endpoint: "tcp://*:6557"`，确保断线重连后能重放 HBM 块索引。
3. `kv_conductor_config` 增加 `re_register_interval_sec: 30`（防止 Worker 重启后长期失联导致亲和静默退化为 `load_balance`）。
4. 保持 `mmc-local-inprocess.conf` 对齐（`dram.size = 12GB`, `log_level = error`, `protocol = device_rdma`）。
