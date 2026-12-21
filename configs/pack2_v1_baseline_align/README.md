# MindIE-Motor 纯池化零劣化对齐版（`configs/pack2_v1_baseline_align/`）

## 适用目标
先完成「Motor 只开 MemCache 池化 vs Docker 直拉 vLLM-Ascend + MemCache」的性能基线 1:1 对齐（预期零劣化，消除 `TTFT P99 = 71.3s` 尾延迟尖刺）。

## 核心改动清单（相对客户原始 `user_config.json`）
1. **调度器纯池化对齐**：`prefill_scheduler_type` 设为 `load_balance`，删除 `kv-events-config` 与 `kv_conductor_config`，消除无消费者时的孤儿 ZMQ 广播开销。
2. **Coordinator 并发扩容**：显式配置 `inference_workers_config.num_workers = 4`，避免高并发请求在网关排队。
3. **`mmc-local-inprocess.conf` 容量防膨胀（最关键）**：`dram.size = 12GB`（8 卡节点实测注册 8 个 Segment，`12GB × 8 = 96GB ≈ 100GB`），`log_level = error`，`protocol = device_rdma`。
4. **宿主与环境变量对齐**：`env.json` 补齐 `no_proxy`；部署前建议在宿主机执行 `echo 3 > /proc/sys/vm/drop_caches && echo 1 > /proc/sys/vm/compact_memory`；若需启用 `LD_PRELOAD`，请先在容器内确认 `libjemalloc.so` 实际路径（不同 Ubuntu/CANN 镜像路径可能不同）。

## 2026-12-21 对齐加固说明
- `env.json`：已补齐直拉脚本中的 `LD_PRELOAD=/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`（部署前请先在容器内 `find /usr -name "libjemalloc*"` 核验路径，若镜像未内置请改为实际路径或移除该行），并移除易覆盖 K8s Pod/Service 网段的占位 `no_proxy`（仅在集群启用 `http_proxy` 时按需填写并包含 Pod CIDR 与 `.svc,.cluster.local`）。
- `user_config.json`：新增 `motor_deploy_config.dshm_size = "512Gi"` 对齐直拉 `--shm-size=512g`（老版本部署器若不识别请移除）；KV 亲和方案已默认移除 `re_register_interval_sec: 30`（仅建议在已合入 PR `#2146` 分段锁优化的 `v3.3.0+` 上启用，避免老版本每 30s 触发写锁阻塞）。
- `mmc-local-inprocess.conf`：保留 K8s 官方模板的 `mindie-motor-kvs-master`、`backend_id = <POD_IP>` 与 `dram.best_effort.enabled = true`，仅校准 `dram.size = 12GB` 与 `log_level = error`。
