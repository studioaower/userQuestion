# MindIE-Motor × vLLM-Ascend 4 机 32 卡实测交付与配置知识库

全新纯净交付页（推荐直接查看与分享）：**https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html**

站点总导航：**https://studioaower.github.io/userQuestion/**

## 一、4 机 32 卡昇腾 800I A2 (910B3) 1:1 复刻实测进度

- **硬件与模型**：4 台 Atlas 800I A2（32×910B3 64GB，200G HCCN RoCE v2），`2P (DP2×TP8, EP) + 2D (DP8×TP2, EP)`，`Eco-Tech/DeepSeek-V4.1-Flash-1017-w8a8`（152 文件 / 727.81 GiB SHA-256 全校验），`vllm-ascend:v0.30.0` + `libjemalloc2`，`MindIE-Motor` (`d9183c8f`, RBG v0.8.0)。
- **压测工具与公开数据集**：`AISBench/benchmark (master, 3.1.0) --mode agentx_raw` + `agentx-harness==1.0.13` + `semianalysisai/cc-traces-weka-062126-256k`（393 条真实 Coding 多轮对话，无损拆分为 393 个单文件 `.json`，`--concurrency 32`、`--benchmark-duration 900.0`）。

| 实验组 | 正式方案名称 | 总吞吐 (tok/s) | 请求数 / 报错率 | TTFT Avg / P90 | ITL Avg | E2EL Avg | Prefill HBM / MemCache 命中 |
|---|---|---|---|---|---|---|---|
| **Exp 1** | **原生 Docker 直拉 + Standalone MemCache** | `74,764` | `908` / `0.00%` | `3,690 / 6,158 ms` | `46.14 ms` | `25,962 ms` | `15.04% / 86.51%` |
| **Exp 2** | **MindIE-Motor + MemCache 池化** (`configs/motor_memcache/`) | **`82,906` (+10.9%)** | **`970` (+6.8%)** / `0.00%` | `3,842 / 5,836 ms (-5.2%)` | **`37.91 ms` (-17.8%)** | **`23,765 ms` (-8.5%)** | **`15.75% / 86.65%`** |
| **Exp 3** | **MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和** (`configs/motor_memcache_kv_affinity/`) | ⏳ 实测中 | ⏳ 实测中 | ⏳ 实测中 | ⏳ 实测中 | ⏳ 实测中 | ⏳ 实测中 |

## 二、[`configs/`](./configs/) 两套严格单变量正式配置（面向 4 机 32 卡 800I A2）

详细差异审计参见 [`configs/README.md`](./configs/README.md) 或在线一键复制页：**https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html#sec-configs**

1. **[`configs/motor_memcache/`](./configs/motor_memcache/)** — **MindIE-Motor + MemCache 池化**（`load_balance`、`num_workers=4`、`MOTOR_ENABLE_IPC_HOST=1`、P/D 双端 `LD_PRELOAD=libjemalloc.so.2`、`inprocess dram.size=12GB`、`device_rdma`、`log_level=error`）
2. **[`configs/motor_memcache_kv_affinity/`](./configs/motor_memcache_kv_affinity/)** — **MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和**（在套 1 基础上严格单变量新增 4 项 KV 亲和配置：`prefill_scheduler_type="kv_cache_affinity"`、`kv_affinity`、`kv-events-config`、`kv_conductor_config`，其余全部参数与文件 100% 字节一致）

## 三、在线页面目录

- **[dsv41-kv-affinity.html](https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html)** — **全新独立交付页（推荐）**：仅含 4 机 32 卡 1:1 复刻实测、参数对齐、两套配置一键复制与 AgentX 256K 启动命令
- **[motor-deploy.html](https://studioaower.github.io/userQuestion/motor-deploy.html)** — 基础必修篇：MindIE-Motor Docker/K8s 部署全链路字典
- **[aom-metrics.html](https://studioaower.github.io/userQuestion/aom-metrics.html)** — 案例 02：ModelArts AOM 自定义监控重复 HELP 排查指南
