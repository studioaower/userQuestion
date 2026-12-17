# MindIE-Motor 纯 HBM KV 亲和拓扑扩容旗舰版（`configs/pack3_v3_dp4tp4_max_opt/`）

## 适用目标
**不增加任何硬件卡数**（仍是 4 机 32 卡 800I A2），针对 DeepSeek MLA 架构「KV Cache 在 TP 组内全量复制、仅跨 DP 独立分片」的物理特性，将 Prefill 从 `DP=2, TP=8` 重构为 **`DP=4, TP=4`**，使集群独立 Prefill HBM 缓存池数量翻倍（2 份 → 4 份），配合纯 HBM KV 亲和最大化 AgentX 多轮高并发收益。

## 核心改动清单（相对 MindIE-Motor 纯 HBM KV 亲和综合最优版）
1. **Prefill 拓扑切分**：`data_parallel_size: 2 → 4`、`tensor_parallel_size: 8 → 4`（同为 16 卡 EP16，但独立 MLA HBM KV 池容量近似翻倍！）。
2. **同步更新 P/D 双端 `MooncakeHybridConnector` 拓扑声明**：Prefill 与 Decode 的 `kv_connector_extra_config.prefill` 均同步修改为 `{"dp_size": 4, "tp_size": 4}`（务必两端一致，否则跨节点传输握手失败）。
3. **激进释放 HBM 给 KV Cache**：Prefill `gpu_memory_utilization: 0.96`、`max-num-batched-tokens: 4096`、`max-num-seqs: 32`。
4. **亲和调度参数**：`kv_affinity.load_weight: 0.3`、`hit_rate_threshold: 0.05`（在 DP=4 场景下，不开启亲和时多轮随机命中率会跌向 `1/4`，开启亲和后跨 DP 抖动骤降、收益倍增）。
5. **可选镜像升级建议**：若环境允许升级至 `vllm-ascend >= 0.34.0`（支持 `swa_bounded_replay` 混合注意力安全回放），可进一步提升长上下文与复杂路由稳定性。
