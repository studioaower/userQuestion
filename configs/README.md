# MindIE-Motor DeepSeek-V4.1-Flash (800I A2 4机32卡) 已验证配置交付包

本目录收录面向 **4 机 32 卡昇腾 800I A2 (910B3 64 GiB) + RBG + MemCache 池化** 场景的全部 6 套脱敏配置方案（含 1 套纯 PD 无 MemCache 二分排查包 + 5 套 MemCache/KV 亲和交付包）（均已通过 JSON 语法校验与脱敏扫描，仅包含已发布纯 HBM L1 KV 亲和与数据面 MemCache 参数，无未发布 L2 亲和字段）。

> **修改前务必先备份原始配置**：`cp -a /path/to/config /path/to/config.bak.$(date +%Y%m%d_%H%M%S)`

## 核心方案收益总览（原生直拉池化基线 vs MindIE-Motor 纯池化最优 vs MindIE-Motor 纯 HBM KV 亲和最优）

*测试环境：蓝区 8×昇腾 910B3（64 GiB）+ 3 节点 192 GiB MemCache 池，`DeepSeek-V4.1-Flash-1017-w4a8`，AgentX 多轮高复用负载（48 并发会话 × 4 轮 = 192 请求，2.24M 输入 Token），全冷启动 `--epoch` 隔离。*

| 方案正式名称 | 集群 HBM KV 容量 | AgentX HBM 命中率 | MemCache 跨 DP 抖动 | TTFT P50（Δ vs 基线） | Warm TTFT 均值（Δ vs 基线） | Warm TTFT P50（Δ vs 基线） | TPOT P99 / ITL Max | AgentX 总吞吐 |
|---|---|---|---|---|---|---|---|---|
| **原生直拉池化基线**<br>(`vLLM-Ascend` 直拉 + `Standalone MemCache` + 代理负载均衡) | `1.04M` tokens (`1.00×`) | `57.29%` | `35.95%` (`343.8K` tok) | `1,699.1 ms` (基线) | `1,601.7 ms` (基线) | `1,671.6 ms` (基线) | `704.6 / 1,306.7 ms` | `22,992.5 tok/s` |
| **MindIE-Motor 纯池化零劣化对齐版**<br>(`load_balance` + `InProcess` 容量对齐 + `error` 日志) | `1.04M` tokens (`1.00×`) | `51.69%` | `42.90%` (`464.0K` tok) | `1,634.4 ms` (`-3.8%`) | `1,554.5 ms` (`-2.9%`) | `1,493.9 ms` (`-10.6%`) | `694.8 / 863.4 ms` (`-33.9%` Max) | `22,595.5 tok/s` |
| **MindIE-Motor 纯池化进阶调优最优版**<br>(`load_balance` + `gpu_mem=0.95` + 批处理收敛) | **`1.98M` tokens (`1.91×`)** | `50.51%` | `44.19%` (`489.6K` tok) | `1,467.6 ms` (`-13.6%`) | `1,366.5 ms` (`-14.7%`) | `1,381.1 ms` (`-17.4%`) | **`556.5 (-21.0%) / 707.7 ms (-45.8%)`** | `23,543.0 tok/s` (`+2.4%`) |
| **MindIE-Motor 纯 HBM KV 亲和综合最优版**<br>(`kv_cache_affinity` `load_weight=0.3` + `gpu_mem=0.95`，不改拓扑) | **`1.98M` tokens (`1.91×`)** | **`72.80%`** (`+22.3 pct` vs 纯池化) | **`0.00%` (`0` tok)** | **`1,315.8 ms` (`-22.6%`)** | **`1,265.2 ms` (`-21.0%`)** | **`1,222.1 ms` (`-26.9%`)** | **`554.3 (-21.3%) / 589.4 ms (-54.9%)`** | **`23,717.1 tok/s` (`+3.2%`, 最高)** |
| **MindIE-Motor 纯 HBM KV 亲和拓扑扩容旗舰版**<br>(`DP4×TP2` / 客户 `DP4×TP4` + `gpu_mem=0.96` + `load_weight=0.3`) | **`3.17M` tokens (`3.06×`)** | **`72.80%`** (`+45.95 pct` vs 同拓扑不开亲和 `26.85%`) | **`0.00%` (`0` tok)** | **`1,244.2 ms` (`-26.8%`, 最低)** | **`1,218.5 ms` (`-23.9%`, 最低)** | **`1,209.7 ms` (`-27.6%`, 最低)** | `626.9 / 930.2 ms` | `23,593.8 tok/s` (`+2.6%`) |

## 六套交付与排查配置目录索引

| 配置目录 | 正式方案名称 | 调度策略 | Prefill 拓扑与显存 | `mmc-local-inprocess.conf` | 适用场景 |
|---|---|---|---|---|---|
| [`pack2_v0_no_memcache_pd/`](./pack2_v0_no_memcache_pd/) | **MindIE-Motor 纯 PD 分离对照版（无 MemCache）** | `load_balance` (`num_workers=4`, 单 `MooncakeHybridConnector`) | `DP2×TP8`, `gpu_mem=0.90`, `dshm=512Gi` | 无需（关闭 `kv_store`） | 二分定位：一刀切开“劣化在 MemCache 还是在 Motor 网关/容器” |
| [`pack2_v1_baseline_align/`](./pack2_v1_baseline_align/) | **MindIE-Motor 纯池化零劣化对齐版** | `load_balance` (`num_workers=4`, 关闭 `kv-events`/`kv-conductor`) | `DP2×TP8`, `gpu_mem=0.90`, `batched=16384` | `dram.size=12GB` (`12GB×8=96GB/机`), `log_level=error`, `device_rdma` | 阶段一验收：严格 1:1 对齐直拉基线、消除 P99 尾延迟尖刺 |
| [`pack2_v2_tuned/`](./pack2_v2_tuned/) | **MindIE-Motor 纯池化进阶调优最优版** | `load_balance` (`num_workers=4`) | `DP2×TP8`, `gpu_mem=0.95`, `batched=8192`, `seqs=64`, `TASK_QUEUE_ENABLE=1` | 同上 | 不开亲和、不改拓扑下的纯池化最高性能档位 |
| [`pack3_v1_affinity_starter/`](./pack3_v1_affinity_starter/) | **MindIE-Motor 纯 HBM KV 亲和稳健起步版** | `kv_cache_affinity` (`load_weight=1.0`, `hit_rate_threshold=0.05`) | 保持 `DP2×TP8`, `gpu_mem=0.90` | 同上 | 零拓扑改动，温和开启纯 HBM KV 亲和并避免热点倾斜 |
| [`pack3_v2_affinity_tuned/`](./pack3_v2_affinity_tuned/) | **MindIE-Motor 纯 HBM KV 亲和综合最优版（推荐）** | `kv_cache_affinity` (`load_weight=0.3`, `hit_rate_threshold=0.05`) | `DP2×TP8`, `gpu_mem=0.95`, `batched=8192`, `seqs=64`, `TASK_QUEUE_ENABLE=1` | 同上 | 兼顾单轮低延迟（单轮回放 TTFT `-7.8%`）与 AgentX 多轮高吞吐（全场最高） |
| [`pack3_v3_dp4tp4_max_opt/`](./pack3_v3_dp4tp4_max_opt/) | **MindIE-Motor 纯 HBM KV 亲和拓扑扩容旗舰版** | `kv_cache_affinity` (`load_weight=0.3`, `hit_rate_threshold=0.05`) | **`DP4×TP4`**（P/D 双端同步更新 Mooncake 拓扑）, `gpu_mem=0.96`, `batched=4096`, `seqs=32` | 同上 | 重度多轮 AgentX 高并发场景（3.06× 集群 HBM 容量、TTFT P50 最低） |

## 实测踩坑预警（上生产前必查 3 项）
1. **`inprocess` 8 倍内存乘数**：800I A2 上 Motor 强制 `inprocess` 模式，8 卡节点会向 MetaService 注册 **8 个独立 DRAM Segment**。`dram.size` 必须按 `单机目标容量 ÷ 8` 填写（如 `12GB` ≈ `96GB/机`），绝不可照搬直拉 standalone 的 `100GB`（否则单机暴涨至 `800GB`）。
2. **ZMQ `kv-events` 基准端口防双重偏移**：`vllm serve` 会自动将 `kv-events-config.endpoint` 加上 `+ data_parallel_rank`。所有 DP Rank 必须统一配置同一个基准端口（如 `tcp://*:5557`），切勿手动给 DP1 填 `5558`（否则实际绑到 `5559`，导致 `kv-conductor` 漏订 DP1、流量严重倾斜）。
3. **`LD_PRELOAD` 路径核验**：`env.json` 已补齐直拉脚本中的 `LD_PRELOAD=/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`（对齐 `engram cpu_offload` 与高并发内存分配）。注意部分 `mindie-motor` 官方镜像默认未内置该文件（蓝区实测 `3.3.0b1` 镜像无此路径），部署前务必先在容器内执行 `find /usr -name "libjemalloc*"` 确认路径；若不存在请安装 `libjemalloc2`、改为实际路径或删去该行。
4. **`no_proxy` 与 `re_register_interval_sec` 避坑**：`env.json` 已移除易覆盖 K8s Pod/Service 网段的占位 `no_proxy`（仅集群确有 `http_proxy` 时按需添加并覆盖 Pod CIDR 与 `.svc,.cluster.local`）；KV 亲和包已默认移除 `re_register_interval_sec: 30`（未含 PR `#2146` 分段锁的老版本上开 30s 周期重注册会导致写锁查询抖动，仅在 `v3.3.0+` 按需开启）。
5. **排查 `kv_store` MetaService 服务端瓶颈**：若单开 MemCache 仍出现 `P99` 尖刺，建议先用 `kubectl top pod` 与 `kv_store` 日志检查 MetaService（默认 `memcache_meta_service.py` 硬编码 `log_level="info"` 双写且 RBG 模板限制 `8核/4Gi`）。
