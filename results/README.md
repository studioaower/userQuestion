# 4 机 32 卡昇腾 800I A2 (910B3) 实测产物与脱敏日志归档（三组已全部闭环）

在线可视化实测评估与配置一键复制页：**https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html**

全链路可复现命令汇总：[`results/commands.md`](./commands.md)

## 三组冷启动实测汇总表（`AISBench --mode agentx_raw`, `cc-traces-weka-062126-256k`, `c=32`, `900s`）

| 指标 | Exp 1 · 原生 Docker 直拉 + Standalone MemCache | Exp 2 · MindIE-Motor + MemCache 池化 | Exp 3 · MindIE-Motor + MemCache + 纯 HBM KV 亲和 |
|---|---|---|---|
| **产物目录** | [`exp1_direct_memcache/`](./exp1_direct_memcache/) | [`exp2_motor_memcache/`](./exp2_motor_memcache/) | [`exp3_motor_memcache_kv_affinity/`](./exp3_motor_memcache_kv_affinity/) |
| **完成请求 / 报错率** | `908` req / `0.00%` | `970` req (**`+6.8%`**) / `0.00%` | `969` req (**`+6.7%`**) / `0.00%` |
| **总吞吐 (tok/s)** | `74,764` | `82,906` (**`+10.9%`**) | **`83,152`** (**`+11.2%`** vs Exp 1) |
| **TTFT Avg / P50** | `3,689.7 / 3,173.8 ms` | `3,842.5 / 3,303.0 ms` | **`3,561.4 / 2,958.7 ms`** (**`-7.3% / -10.4%`** vs Exp 2，**`-3.5% / -6.8%`** vs Exp 1) |
| **TTFT P90 / P95 / Max** | `6,158.3 / 7,278.7 / 19,628.4 ms` | `5,836.0 / 8,221.9 / 18,383.5 ms` | **`5,587.1 / 7,328.8 / 17,575.4 ms`** (**`-4.3% / -10.9% / -4.4%`** vs Exp 2) |
| **ITL Avg / P50 / P99** | `46.14 / 46.16 / 72.06 ms` | **`37.91 / 37.17`** / `66.83 ms` | `38.55 / 38.09` / **`62.65 ms`** (**`-16.4%`** Avg vs Exp 1) |
| **E2EL Avg / P50 / P99** | `25,962 / 14,136 / 206,182 ms` | `23,765 / 12,659 / 193,397 ms` | **`23,689 / 12,500 / 174,830 ms`** (**`-8.8% / -11.6% / -15.2%`** vs Exp 1) |
| **Prefill 本地 HBM 命中** | `15.04%` (`16.74M / 111.29M`) | `15.75%` (`18.56M / 117.86M`) | **`24.29%`** (**`+8.54 pp` / 相对 `+54.2%`**，`28.65M / 117.97M`) |
| **Prefill 外部 MemCache 命中** | `86.51%`（400 GiB Standalone） | `86.65%`（384 GiB InProcess） | `86.09%`（综合覆盖 **`89.47%`**，减少 1,000 万次跨机查池） |

每个实验目录均保留完整脱敏 `ais_bench` 产物（`agentx_summary.csv`、`agentx_summary.json`、`profile_export_console.txt`、`agentx_summary.log`、`agentx_stdout.log`、`manifest.json`、`execution_plan.redacted.json`、`aiperf.log`）、`metrics_t0/t1/delta`、`metaservice_metrics_t0/t1_summary.txt` 以及全部组件脱敏日志 `logs/`。
