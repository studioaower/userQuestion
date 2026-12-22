# 4 机 32 卡昇腾 800I A2 (910B3) 实测产物与脱敏日志归档

在线可视化实测报告与配置一键复制页：**https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html**

## 已归档实测目录

- **[`exp1_direct_memcache/`](./exp1_direct_memcache/)** — **原生 Docker 直拉 + Standalone MemCache**（✅ 已完成：`908` 请求 / `0.00%` 报错，总吞吐 `74,764 tok/s`，TTFT Avg `3,690 ms` / P50 `3,174 ms` / P90 `6,158 ms`，ITL `46.14 ms`，Prefill HBM `15.04%` / MemCache `86.51%`）
  - 含完整 `agentx_summary.csv`、`agentx_summary.json`、`profile_export_console.txt`、`agentx_summary.log`、`agentx_stdout.log`、`manifest.json`、`execution_plan.redacted.json`、`metrics_delta.txt`、`metaservice_metrics_t0/t1_summary.txt` 及脱敏 `logs/`。
- **[`exp2_motor_memcache/`](./exp2_motor_memcache/)** — **MindIE-Motor + MemCache 池化**（✅ 已完成：`970` 请求 / `0.00%` 报错，总吞吐 `82,906 tok/s` **`+10.9%`**，ITL `37.91 ms` **`-17.8%`**，TTST `50.68 ms` **`-33.4%`**，E2EL `23,765 ms` **`-8.5%`**，Prefill HBM `15.75%` / MemCache `86.65%`）
  - 含同规格全部 `ais_bench` 产物与 7 个 K8s Pod（Controller / Coordinator / KV-Store / P0 / P1 / D0 / D1）脱敏日志摘要。
- `exp3_motor_memcache_kv_affinity/` — **MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和**（⏳ 4 机 32 卡 900s 实测进行中，完成后立即同步上传完整产物与 `kv-conductor` / Coordinator 路由日志）。
