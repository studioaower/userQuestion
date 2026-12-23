# MindIE-Motor × vLLM-Ascend 4 机 32 卡实测交付与配置知识库

全新纯净交付页（与 `motor-deploy.html` 同款暖羊皮纸风格，推荐直接查看与分享）：**https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html**

站点总导航：**https://studioaower.github.io/userQuestion/**

## 一、4 机 32 卡昇腾 800I A2 (910B3) 1:1 复刻三组冷启动实测结果（已完成）

- **硬件与模型**：4 台 Atlas 800I A2（32×910B3 64GB，200G HCCN RoCE v2），`2P (DP2×TP8, EP) + 2D (DP8×TP2, EP)`，`Eco-Tech/DeepSeek-V4.1-Flash-1017-w8a8`（152 文件 / 727.81 GiB SHA-256 全校验），`vllm-ascend:v0.30.0` + `libjemalloc2`，`MindIE-Motor` (`d9183c8f`, RBG v0.8.0)。
- **压测工具与公开数据集**：`AISBench/benchmark (master, 3.1.0) --mode agentx_raw` + `agentx-harness==1.0.13` + `semianalysisai/cc-traces-weka-062126-256k`（393 条真实 Coding 多轮对话，无损拆分为 393 个单文件 `.json`，`--concurrency 32`、`--benchmark-duration 900.0`）。

| 实验组 | 正式方案名称 | 总吞吐 (tok/s) | 请求数 / 报错率 | TTFT Avg / P50 / P90 / P95 | ITL Avg | E2EL Avg / P50 | Prefill HBM / MemCache 命中 |
|---|---|---|---|---|---|---|---|
| **Exp 1** | **原生 Docker 直拉 + Standalone MemCache** | `74,764` | `908` / `0.00%` | `3,690 / 3,174 / 6,158 / 7,279 ms` | `46.14 ms` | `25,962 / 14,136 ms` | `15.04% / 86.51%` |
| **Exp 2** | **MindIE-Motor + MemCache 池化** ([`configs/motor_memcache/`](./configs/motor_memcache/)) | `82,906` (**+10.9%**) | `970` (**+6.8%**) / `0.00%` | `3,842 / 3,303 / 5,836 / 8,222 ms` | **`37.91 ms`** (**-17.8%**) | `23,765 / 12,659 ms` (**-8.5%**) | `15.75% / 86.65%` |
| **Exp 3** | **MindIE-Motor + MemCache + 纯 HBM KV 亲和** ([`configs/motor_memcache_kv_affinity/`](./configs/motor_memcache_kv_affinity/)) | **`83,152`** (**+11.2%**) | `969` (**+6.7%**) / `0.00%` | **`3,561 / 2,959 / 5,587 / 7,329 ms`** (**-7.3% / -10.4% / -4.3% / -10.9%** vs Exp 2) | `38.55 ms` (**-16.4%** vs Exp 1) | **`23,689 / 12,500 ms`** (**-8.8% / -11.6%**) | **`24.29%` (+8.54 pp!)** / `86.09%` |

- **全量原始 `ais_bench` 产物、离线脚本与脱敏日志**：[`results/`](./results/) · [`results/commands.md`](./results/commands.md) · [`scripts/`](./scripts/)（无外网离线打包 + 一键压测与全量日志自动落盘脚本）

## 二、[`configs/`](./configs/) 正式配置交付包（面向 4 机 32 卡 800I A2）

- **全新官方 `3.2.0` 镜像四套配置（推荐 · 内置 `MF_HYBM_ENABLE_4K_PAGE=1`，2×2 覆盖实验二/三 × 无/有 `jemalloc`）**：在线折叠一键复制与 `WaitQpReady` / `halMemAlloc ret:6` 根因复盘见 **[第十章](https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html#ch-9)**：
  - [`configs/v320_exp2_no_jemalloc/`](./configs/v320_exp2_no_jemalloc/)（实验二 · 无 `jemalloc` · 官方 `3.2.0` 零改造推荐）
  - [`configs/v320_exp2_with_jemalloc/`](./configs/v320_exp2_with_jemalloc/)（实验二 · 带 `jemalloc` 对照）
  - [`configs/v320_exp3_kv_affinity_no_jemalloc/`](./configs/v320_exp3_kv_affinity_no_jemalloc/)（实验三 · 纯 HBM KV 亲和 · 无 `jemalloc` · 官方 `3.2.0` 零改造推荐）
  - [`configs/v320_exp3_kv_affinity_with_jemalloc/`](./configs/v320_exp3_kv_affinity_with_jemalloc/)（实验三 · 纯 HBM KV 亲和 · 带 `jemalloc` 对照）

- **初版实测两套基线配置**（详细差异审计参见 [`configs/README.md`](./configs/README.md) 或在线页面 **[第六章](https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html#ch-5)**）：

1. **[`configs/motor_memcache/`](./configs/motor_memcache/)** — **MindIE-Motor + MemCache 池化**（`load_balance`、`num_workers=4`、`MOTOR_ENABLE_IPC_HOST=1`、P/D 双端 `LD_PRELOAD=libjemalloc.so.2`、`inprocess dram.size=12GB`、`device_rdma`、`log_level=error`）
2. **[`configs/motor_memcache_kv_affinity/`](./configs/motor_memcache_kv_affinity/)** — **MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和**（在套 1 基础上严格单变量新增 4 项 KV 亲和配置：`prefill_scheduler_type="kv_cache_affinity"`、`kv_affinity`、`kv-events-config`、`kv_conductor_config`，其余全部参数与文件 100% 字节一致）

## 三、在线页面目录

- **[dsv41-kv-affinity.html](https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html)** — **全新独立交付页（推荐）**：4 机 32 卡三组最终实测、全 12 分位展开、模型与工具对齐、启动命令、两套配置一键复制与 `results/` 产物索引
- **[motor-deploy.html](https://studioaower.github.io/userQuestion/motor-deploy.html)** — 基础必修篇：MindIE-Motor Docker/K8s 部署全链路字典
- **[aom-metrics.html](https://studioaower.github.io/userQuestion/aom-metrics.html)** — 案例 02：ModelArts AOM 自定义监控重复 HELP 排查指南
