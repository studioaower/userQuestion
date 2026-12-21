# MindIE-Motor 纯池化进阶调优最优版（`configs/pack2_v2_tuned/`）

## 适用目标
在不改动 DP/TP 并行拓扑、不开 KV 亲和的前提下，通过释放 Prefill 显存上限与收敛激进批处理预留，进一步提升纯池化场景的 HBM 常驻容量与长尾稳定性。

## 核心改动清单（相对 MindIE-Motor 纯池化零劣化对齐版）
1. Prefill `gpu_memory_utilization`: `0.90 → 0.95`（单卡额外释放约 3.2 GiB HBM 给 KV Cache）。
2. Prefill `max-num-batched-tokens`: `16384 → 8192`、`max-num-seqs`: `256 → 64`（降低启动期激活值与通信 Buffer 预留，进一步减少 HBM 挤占）。
3. Prefill & Decode 环境变量开启 `TASK_QUEUE_ENABLE: 1`，降低昇腾任务下发调度开销。

## 2026-12-21 对齐加固说明
- `env.json`：已补齐直拉脚本中的 `LD_PRELOAD=/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`（部署前请先在容器内 `find /usr -name "libjemalloc*"` 核验路径，若镜像未内置请改为实际路径或移除该行），并移除易覆盖 K8s Pod/Service 网段的占位 `no_proxy`（仅在集群启用 `http_proxy` 时按需填写并包含 Pod CIDR 与 `.svc,.cluster.local`）。
- `user_config.json`：新增 `motor_deploy_config.dshm_size = "512Gi"` 对齐直拉 `--shm-size=512g`（老版本部署器若不识别请移除）；KV 亲和方案已默认移除 `re_register_interval_sec: 30`（仅建议在已合入 PR `#2146` 分段锁优化的 `v3.3.0+` 上启用，避免老版本每 30s 触发写锁阻塞）。
- `mmc-local-inprocess.conf`：保留 K8s 官方模板的 `mindie-motor-kvs-master`、`backend_id = <POD_IP>` 与 `dram.best_effort.enabled = true`，仅校准 `dram.size = 12GB` 与 `log_level = error`。
