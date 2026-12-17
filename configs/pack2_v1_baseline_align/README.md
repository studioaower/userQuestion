# MindIE-Motor 纯池化零劣化对齐版（`configs/pack2_v1_baseline_align/`）

## 适用目标
先完成「Motor 只开 MemCache 池化 vs Docker 直拉 vLLM-Ascend + MemCache」的性能基线 1:1 对齐（预期零劣化，消除 `TTFT P99 = 71.3s` 尾延迟尖刺）。

## 核心改动清单（相对客户原始 `user_config.json`）
1. **调度器纯池化对齐**：`prefill_scheduler_type` 设为 `load_balance`，删除 `kv-events-config` 与 `kv_conductor_config`，消除无消费者时的孤儿 ZMQ 广播开销。
2. **Coordinator 并发扩容**：显式配置 `inference_workers_config.num_workers = 4`，避免高并发请求在网关排队。
3. **`mmc-local-inprocess.conf` 容量防膨胀（最关键）**：`dram.size = 12GB`（8 卡节点实测注册 8 个 Segment，`12GB × 8 = 96GB ≈ 100GB`），`log_level = error`，`protocol = device_rdma`。
4. **宿主与环境变量对齐**：`env.json` 补齐 `no_proxy`；部署前建议在宿主机执行 `echo 3 > /proc/sys/vm/drop_caches && echo 1 > /proc/sys/vm/compact_memory`；若需启用 `LD_PRELOAD`，请先在容器内确认 `libjemalloc.so` 实际路径（不同 Ubuntu/CANN 镜像路径可能不同）。
