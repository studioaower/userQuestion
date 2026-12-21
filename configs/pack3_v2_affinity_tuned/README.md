# MindIE-Motor 纯 HBM KV 亲和综合最优版（`configs/pack3_v2_affinity_tuned/`）

## 适用目标
保持客户 4 机 32 卡 `1P(DP2×TP8) + 1D(DP8×TP2)` 原拓扑不变，通过**降低 `load_weight` 提高粘性 + 扩大单卡 HBM 可用 KV 容量**，显著放大 AgentX 多轮场景下的 HBM 命中率与 TTFT 收益。

## 核心改动清单（相对 MindIE-Motor 纯 HBM KV 亲和稳健起步版）
1. `kv_affinity.load_weight`: `1.0 → 0.3`（在多轮 Agent 场景中减少因瞬时负载波动导致的跨 DP 改派；若并发不均衡可回调至 `0.5`）。
2. Prefill `gpu_memory_utilization`: `0.90 → 0.95`，同时收敛 `max-num-batched-tokens: 8192`、`max-num-seqs: 64`，释放更多 HBM 给 Prefix Cache 降低 LRU 淘汰率。
3. 开启 `TASK_QUEUE_ENABLE: 1`。

## 2026-12-21 对齐加固说明
- `env.json`：已补齐直拉脚本中的 `LD_PRELOAD=/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`（部署前请先在容器内 `find /usr -name "libjemalloc*"` 核验路径，若镜像未内置请改为实际路径或移除该行），并移除易覆盖 K8s Pod/Service 网段的占位 `no_proxy`（仅在集群启用 `http_proxy` 时按需填写并包含 Pod CIDR 与 `.svc,.cluster.local`）。
- `user_config.json`：新增 `motor_deploy_config.dshm_size = "512Gi"` 对齐直拉 `--shm-size=512g`（老版本部署器若不识别请移除）；KV 亲和方案已默认移除 `re_register_interval_sec: 30`（仅建议在已合入 PR `#2146` 分段锁优化的 `v3.3.0+` 上启用，避免老版本每 30s 触发写锁阻塞）。
- `mmc-local-inprocess.conf`：保留 K8s 官方模板的 `mindie-motor-kvs-master`、`backend_id = <POD_IP>` 与 `dram.best_effort.enabled = true`，仅校准 `dram.size = 12GB` 与 `log_level = error`。
