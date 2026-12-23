# MindIE-Motor DeepSeek-V4.1-Flash (800I A2 4机32卡) 严格单变量配置交付包

本目录面向 **4 机 32 卡昇腾 800I A2 (910B3 64 GiB) + RBG (`deploy_mode: "rbg"`) + MemCache 池化 + `Eco-Tech/DeepSeek-V4.1-Flash-1017-w8a8`** 场景，**仅保留两套严格单变量对照配置**（历史多档位实验目录已彻底清理）：

> **修改前务必先备份原始配置**：`cp -a /path/to/config /path/to/config.bak.$(date +%Y%m%d_%H%M%S)`

## 新增：官方 `3.2.0` 镜像四套全新配置（2×2 严格单变量：实验二/三 × 无/有 `jemalloc`，内置 `MF_HYBM_ENABLE_4K_PAGE=1`）

针对官方 `swr.cn-south-1.myhuaweicloud.com/ascendhub/mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12` 镜像（默认不含 `libjemalloc.so.2`），以下 4 套全新配置均在 Prefill & Decode `env.json` 内置 `"MF_HYBM_ENABLE_4K_PAGE": 1` 与 `"motor_kv_conductor_env": {}`，彻底解决宿主机 Page Cache 碎片化导致 Prefill `halMemAlloc ret:6` 及其连带触发的 Decode `RdmaTransportManager::WaitQpReady()` 段错误（在线一键复制见 **[第十章](https://studioaower.github.io/userQuestion/dsv41-kv-affinity.html#ch-9)**）：

| 套号与目录 | 实验场景 | `jemalloc` (`LD_PRELOAD`) | `MF_HYBM_ENABLE_4K_PAGE` | 推荐用途（已通过 4 机 32 卡 `3.2.0` 实测） |
|---|---|---|---|---|
| **套 1 · [`v320_exp2_no_jemalloc/`](./v320_exp2_no_jemalloc/)** | 实验二：Motor + MemCache 池化（`load_balance` + 4 机控制面隔离） | 无（零手动装库） | `1`（P/D 双端） | **生产首选（3.2.0）**：4 机实测 TTFT `3,695 ms` / P99 `9,108 ms` / 吞吐 `81,865 tok/s` / 0 报错 |
| **套 2 · [`v320_exp2_with_jemalloc/`](./v320_exp2_with_jemalloc/)** | 实验二：Motor + MemCache 池化（`load_balance` + 4 机控制面隔离） | `/root/.cache/libjemalloc.so.2` | `1`（P/D 双端） | 实验二带 `jemalloc` 对照组（4 机宿主机 `/root/.cache/libjemalloc.so.2` 就位） |
| **套 3 · [`v320_exp3_kv_affinity_no_jemalloc/`](./v320_exp3_kv_affinity_no_jemalloc/)** | 实验三：Motor + MemCache + 纯 HBM KV 亲和（Python Render + 防排队 + 4 机隔离） | 无（零手动装库） | `1`（P/D 双端） | **`3.2.0` 实验三稳定版**：4 机实测 `944 reqs` 0 报错（TTFT `3,983 ms`；`3.2.0` 下 Rust Render 因 `null` 采样参数会报 400，需 `>=3.3.0` 才能启用 Rust Render） |
| **套 4 · [`v320_exp3_kv_affinity_with_jemalloc/`](./v320_exp3_kv_affinity_with_jemalloc/)** | 实验三：Motor + MemCache + 纯 HBM KV 亲和（Python Render + 防排队 + 4 机隔离） | `/root/.cache/libjemalloc.so.2` | `1`（P/D 双端） | 实验三带 `jemalloc` 对照组（4 机宿主机 `/root/.cache/libjemalloc.so.2` 就位） |

> 历史基线两套配置仍原样保留如下（兼容既有章节链接）：

## 两套正式配置目录索引

| 配置目录 | 正式方案名称 | 调度策略 | Prefill / Decode 引擎参数 | `env.json` & `mmc-local-inprocess.conf` | 核心用途 |
|---|---|---|---|---|---|
| [`motor_memcache/`](./motor_memcache/) | **MindIE-Motor + MemCache 池化** | `prefill: load_balance`、`decode: load_balance`、`num_workers: 4` | `P: DP2×TP8, gpu_mem=0.9, batched=16384, seqs=256`<br>`D: DP8×TP2, gpu_mem=0.9, batched=400, seqs=64` | `MOTOR_ENABLE_IPC_HOST=1` + `LD_PRELOAD=libjemalloc.so.2`<br>`device_rdma` + `dram.size=12GB` (`96GB/机`) + `log_level=error` | 与原生 Docker 直拉做零劣化对齐验证，并作为套 2 的严格单变量基线 |
| [`motor_memcache_kv_affinity/`](./motor_memcache_kv_affinity/) | **MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和** | `prefill: kv_cache_affinity`（`mode: unified`, `load_weight: 0.3`, `hit_rate_threshold: 0.05`）、`decode: load_balance`、`num_workers: 4` | **与套 1 完全一致**（仅 Prefill 新增 `kv-events-config` 与顶层 `kv_conductor_config`） | **与套 1 字节级 100% 完全一致** | 严格单变量验证开启纯 HBM KV 亲和的真实收益 |

## 严格单变量 Diff 核验（仅以下 4 项变化）

1. `motor_coordinator_config.scheduler_config.prefill_scheduler_type`：`"load_balance"` → `"kv_cache_affinity"`
2. `motor_coordinator_config.scheduler_config.kv_affinity`：新增 `{"mode": "unified", "load_weight": 0.3, "hit_rate_threshold": 0.05}`
3. `motor_engine_prefill_config.engine_config.kv-events-config`：新增 `{"publisher": "zmq", "enable_kv_cache_events": true, "endpoint": "tcp://*:5557", "replay_endpoint": "tcp://*:6557", "topic": "kv-events"}`
4. `kv_conductor_config`：新增 `{"block_size": 128, "http_server_port": 13333}`

> 另注：本目录下 [`a3_ab_mutual_drain_1p3d/`](./a3_ab_mutual_drain_1p3d/) 与 [`a5_single8_docker_quickstart/`](./a5_single8_docker_quickstart/) 归属于基础必修部署手册（`motor-deploy.html`），与本案例无关。

## 部署前必查 4 项红线
1. **`inprocess` 8 倍内存乘数**：800I A2 上 Motor 源码强制 `inprocess` 模式，每台 8 卡节点会注册 8 个独立 DRAM Segment。`mmc-local-inprocess.conf` 必须配 `dram.size = 12GB`（`12GB × 8 = 96GB/机`），严禁照搬直拉 Standalone 的 `100GB`。
2. **`libjemalloc2` 双边对齐**：直拉与 Motor 容器内均需安装 `libjemalloc2`，确保 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2` 真实存在（官方底座镜像默认仅带 CANN 目录下 `libjemalloc.so`，需在镜像中 `apt-get install -y libjemalloc2`）。
3. **ZMQ `kv-events` 基准端口防双重偏移**：所有 DP Rank 统一写基准端口 `tcp://*:5557`（`replay_endpoint: tcp://*:6557`），`vllm serve` 会自动叠加 `+ dp_rank`。
4. **RBG 命名空间前置准备**：`deploy_mode: "rbg"` 要求目标命名空间已存在且无旧版非 RBG 同名资源冲突，部署前先执行 `kubectl create namespace mindie-motor`。
