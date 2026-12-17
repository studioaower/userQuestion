# MindIE-Motor 纯 HBM KV 亲和综合最优版（`configs/pack3_v2_affinity_tuned/`）

## 适用目标
保持客户 4 机 32 卡 `1P(DP2×TP8) + 1D(DP8×TP2)` 原拓扑不变，通过**降低 `load_weight` 提高粘性 + 扩大单卡 HBM 可用 KV 容量**，显著放大 AgentX 多轮场景下的 HBM 命中率与 TTFT 收益。

## 核心改动清单（相对 MindIE-Motor 纯 HBM KV 亲和稳健起步版）
1. `kv_affinity.load_weight`: `1.0 → 0.3`（在多轮 Agent 场景中减少因瞬时负载波动导致的跨 DP 改派；若并发不均衡可回调至 `0.5`）。
2. Prefill `gpu_memory_utilization`: `0.90 → 0.95`，同时收敛 `max-num-batched-tokens: 8192`、`max-num-seqs: 64`，释放更多 HBM 给 Prefix Cache 降低 LRU 淘汰率。
3. 开启 `TASK_QUEUE_ENABLE: 1`。
