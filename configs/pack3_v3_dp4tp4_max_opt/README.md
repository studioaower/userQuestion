# MindIE-Motor 纯 HBM KV 亲和拓扑扩容旗舰版（`configs/pack3_v3_dp4tp4_max_opt/`）

## 适用目标
**不增加任何硬件卡数**（仍是 4 机 32 卡 800I A2），针对 DeepSeek MLA 架构「KV Cache 在 TP 组内全量复制、仅跨 DP 独立分片」的物理特性，将 Prefill 从 `DP=2, TP=8` 重构为 **`DP=4, TP=4`**，使集群独立 Prefill HBM 缓存池数量翻倍（2 份 → 4 份），配合纯 HBM KV 亲和最大化 AgentX 多轮高并发收益。

## 核心改动清单（相对 MindIE-Motor 纯 HBM KV 亲和综合最优版）
1. **Prefill 拓扑切分**：`data_parallel_size: 2 → 4`、`tensor_parallel_size: 8 → 4`（同为 16 卡 EP16，但独立 MLA HBM KV 池容量近似翻倍！）。
2. **同步更新 P/D 双端 `MooncakeHybridConnector` 拓扑声明**：Prefill 与 Decode 的 `kv_connector_extra_config.prefill` 均同步修改为 `{"dp_size": 4, "tp_size": 4}`（务必两端一致，否则跨节点传输握手失败）。
3. **激进释放 HBM 给 KV Cache**：Prefill `gpu_memory_utilization: 0.96`、`max-num-batched-tokens: 4096`、`max-num-seqs: 32`。
4. **亲和调度参数**：`kv_affinity.load_weight: 0.3`、`hit_rate_threshold: 0.05`（在 DP=4 场景下，不开启亲和时多轮随机命中率会跌向 `1/4`，开启亲和后跨 DP 抖动骤降、收益倍增）。
5. **可选镜像升级建议**：若环境允许升级至 `vllm-ascend >= 0.34.0`（支持 `swa_bounded_replay` 混合注意力安全回放），可进一步提升长上下文与复杂路由稳定性。

## 2026-12-21 对齐加固说明
- `env.json`：已补齐直拉脚本中的 `LD_PRELOAD=/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`（部署前请先在容器内 `find /usr -name "libjemalloc*"` 核验路径，若镜像未内置请改为实际路径或移除该行），并移除易覆盖 K8s Pod/Service 网段的占位 `no_proxy`（仅在集群启用 `http_proxy` 时按需填写并包含 Pod CIDR 与 `.svc,.cluster.local`）。
- `user_config.json`：新增 `motor_deploy_config.dshm_size = "512Gi"` 对齐直拉 `--shm-size=512g`（老版本部署器若不识别请移除）；KV 亲和方案已默认移除 `re_register_interval_sec: 30`（仅建议在已合入 PR `#2146` 分段锁优化的 `v3.3.0+` 上启用，避免老版本每 30s 触发写锁阻塞）。
- `mmc-local-inprocess.conf`：保留 K8s 官方模板的 `mindie-motor-kvs-master`、`backend_id = <POD_IP>` 与 `dram.best_effort.enabled = true`，仅校准 `dram.size = 12GB` 与 `log_level = error`。
