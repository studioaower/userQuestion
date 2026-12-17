# MindIE-Motor × vLLM-Ascend 实战排障、真机实测与配置交付知识库

在线访问地址（GitHub Pages）：**https://studioaower.github.io/userQuestion/**

## 一、在线技术手册导航

- **[index.html](https://studioaower.github.io/userQuestion/)** — **案例总导航门户首页**（支持深浅色暖羊皮纸主题同步切换，旧版 `#ch-1..#ch-10` 锚点自动跳转兼容）
- **[motor-deploy.html](https://studioaower.github.io/userQuestion/motor-deploy.html)** — **基础必修篇：MindIE-Motor 部署全链路、文件作用字典与 Docker/K8s 从零入门实战教程**（共 8 章，涵盖 Docker 与 K8s 核心概念映射与纯 HTML/CSS 解剖图、16 条全组件网络端口通信矩阵、`examples/deployer/` 全目录逐文件职责与无静态 `hccl.json` 动态 Rendezvous 组网解析、`user_config.json` & `env.json` 全区块字典与 7 大配置踩坑红线、端到端 5 阶段启动时序、交互式 5 形态部署命令速选工作台、单容器 / 多机 Docker / 生产 K8s 三路线分步 SOP 及 10 大部署高频故障速查表）
- **[kv-affinity.html](https://studioaower.github.io/userQuestion/kv-affinity.html)** — **案例 01：开启纯 HBM KV 亲和（叠加 MemCache 池化）无收益深度剖析、蓝区 8×910B3 真机实测与五套正式配置交付**（共 10 章：含两级缓存与亲和原理、14 行调度账本精算、交互式 `load_weight` 评分计算器、现场抓日志 SOP、2026 开源模型单 Token 显存速查表、直拉迁移零劣化逐行对齐清单、**现网 4 组 `AISBench` 压测对比破案、蓝区 8×昇腾 910B3 三代方案冷启动真机实测总表、五套折叠态一键复制正式交付配置，以及 `AgentX` 256K / `AISBench` 离线下载与 `/metrics` 增量命中率采样教程**）
  - 直达第 9 章真机实测与五套交付配置：**https://studioaower.github.io/userQuestion/kv-affinity.html#ch-9**
  - 直达第 10 章 `AgentX` / `AISBench` 压测教程：**https://studioaower.github.io/userQuestion/kv-affinity.html#ch-10**
- **[aom-metrics.html](https://studioaower.github.io/userQuestion/aom-metrics.html)** — **案例 02：ModelArts AOM 自定义监控第 460 行 `second HELP line` 解析失败与 Motor `3.1.0 / 3.2.0 / 3.2.1` 跨版本源码排查指南**（共 7 章，含 `modelarts-metric-collector` 三路采集器与 Prometheus 规范前置上下文、群截图 OCR 1:1 还原、PD 分离五视图源码审计、跨版本 Commit 核查矩阵、免升镜像 `awk` 同名族流式归并管道、在线交互式 `expfmt` 格式校验器，以及 Bug 定性、源码 PR 修复补丁与 GitCode Issue 提单模板）

---

## 二、蓝区 8×昇腾 910B3 + 192 GiB MemCache 三代核心方案实测摘要

*测试环境：8×昇腾 910B3（64 GiB）+ 3 节点 192 GiB MemCache，`DeepSeek-V4.1-Flash-1017-w4a8`，`AgentX` 多轮高复用负载（48 并发会话 × 4 轮 = 192 请求，2.24M 输入 Token），全冷启动 `--epoch` 零串味隔离（100% 成功）。*

| 方案正式名称 | 集群 HBM KV 容量 | AgentX HBM 命中率 | MemCache 跨 DP 抖动 | TTFT P50（Δ vs 基线） | Warm TTFT P50（Δ vs 基线） | AgentX 总吞吐 |
|---|---|---|---|---|---|---|
| **原生直拉池化基线** | `1.04M` (`1.00×`) | `57.29%` | `35.95%` (`343.8K`) | `1,699.1 ms` (基线) | `1,671.6 ms` (基线) | `22,992.5 tok/s` |
| **MindIE-Motor 纯池化零劣化对齐版** | `1.04M` (`1.00×`) | `51.69%` | `42.90%` (`464.0K`) | `1,634.4 ms` (`-3.8%`) | `1,493.9 ms` (`-10.6%`) | `22,595.5 tok/s` |
| **MindIE-Motor 纯池化进阶调优最优版** | **`1.98M` (`1.91×`)** | `50.51%` | `44.19%` (`489.6K`) | `1,467.6 ms` (`-13.6%`) | `1,381.1 ms` (`-17.4%`) | `23,543.0 tok/s` |
| **MindIE-Motor 纯 HBM KV 亲和综合最优版（主力推荐）** | **`1.98M` (`1.91×`)** | **`72.80%`** | **`0.00%` (`0`)** | **`1,315.8 ms` (`-22.6%`)** | **`1,222.1 ms` (`-26.9%`)** | **`23,717.1 tok/s` (最高)** |
| **MindIE-Motor 纯 HBM KV 亲和拓扑扩容旗舰版** | **`3.17M` (`3.06×`)** | **`72.80%`** (`+45.95 pct` vs 同拓扑无亲和) | **`0.00%` (`0`)** | **`1,244.2 ms` (`-26.8%`, 最低)** | **`1,209.7 ms` (`-27.6%`, 最低)** | `23,593.8 tok/s` |

---

## 三、[`configs/`](./configs/) 五套已验证脱敏配置交付方案索引（面向 4 机 32 卡 800I A2）

详细说明参见 [`configs/README.md`](./configs/README.md)：

1. **[`configs/pack2_v1_baseline_align/`](./configs/pack2_v1_baseline_align/)** — **MindIE-Motor 纯池化零劣化对齐版**（校准 `InProcess` 8 段 DRAM 乘数 `dram.size=12GB` + `num_workers=4` + 关闭孤儿 `kv-events`，消除 `TTFT P99 = 71.3s` 尾延迟尖刺）
2. **[`configs/pack2_v2_tuned/`](./configs/pack2_v2_tuned/)** — **MindIE-Motor 纯池化进阶调优最优版**（`gpu_memory_utilization=0.95` + 批处理收敛 + `TASK_QUEUE_ENABLE=1`，释放 `1.91×` HBM 容量）
3. **[`configs/pack3_v1_affinity_starter/`](./configs/pack3_v1_affinity_starter/)** — **MindIE-Motor 纯 HBM KV 亲和稳健起步版**（保持 `DP2×TP8, 0.90` 零拓扑改动，启用 `kv_cache_affinity` `load_weight=1.0, hit_rate_threshold=0.05, re_register_interval_sec=30`）
4. **[`configs/pack3_v2_affinity_tuned/`](./configs/pack3_v2_affinity_tuned/)** — **MindIE-Motor 纯 HBM KV 亲和综合最优版（主力推荐）**（`load_weight=0.3` 甜点权重 + `0.95` HBM 扩容，兼顾单轮回放 `TTFT -7.8%` 与多轮 `AgentX` 全场最高吞吐）
5. **[`configs/pack3_v3_dp4tp4_max_opt/`](./configs/pack3_v3_dp4tp4_max_opt/)** — **MindIE-Motor 纯 HBM KV 亲和拓扑扩容旗舰版**（不加硬件卡将 Prefill 重构为 `DP4×TP4` 并同步对齐 P/D 双端 Mooncake 拓扑，获得 `3.06×` 独立 HBM 容量与最低多轮首字延迟）
