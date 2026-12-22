# MindIE-Motor × vLLM-Ascend 实战排障、1:1 真机实测与配置交付知识库

在线访问地址（GitHub Pages）：**https://studioaower.github.io/userQuestion/**

## 一、在线技术手册导航

- **[index.html](https://studioaower.github.io/userQuestion/)** — **案例总导航门户首页**（支持深浅色暖羊皮纸主题同步切换，旧版 `#ch-1..#ch-10` 锚点自动跳转兼容）
- **[motor-deploy.html](https://studioaower.github.io/userQuestion/motor-deploy.html)** — **基础必修篇：MindIE-Motor 部署全链路、文件作用字典与 Docker/K8s 从零入门实战教程**
- **[kv-affinity.html](https://studioaower.github.io/userQuestion/kv-affinity.html)** — **案例 01：4 机 32 卡昇腾 800I A2 (`DeepSeek-V4.1-Flash-1017-w8a8`) 纯 HBM KV 亲和深度剖析、1:1 复刻实验方案与两套严格单变量配置交付**
  - 直达第 9 章 1:1 复刻对齐表、三组实测进度与两套配置：**https://studioaower.github.io/userQuestion/kv-affinity.html#ch-9**
  - 直达第 10 章官方 `AISBench --mode agentx` + 公开 `256K` 轨迹集复现教程：**https://studioaower.github.io/userQuestion/kv-affinity.html#ch-10**
- **[aom-metrics.html](https://studioaower.github.io/userQuestion/aom-metrics.html)** — **案例 02：ModelArts AOM 自定义监控第 460 行 `second HELP line` 解析失败与跨版本源码排查指南**

---

## 二、4 机 32 卡昇腾 800I A2 (910B3) 1:1 复刻实测计划（进行中）

*当前正在 4 机 32 卡昇腾 800I A2 (910B3 64 GiB + 200G HCCN RoCE v2) + `Eco-Tech/DeepSeek-V4.1-Flash-1017-w8a8` + RBG v0.8.0 + `AISBench (master) --mode agentx` (`semianalysisai/cc-traces-weka-062126-256k`, `--batch-size 32`, `--agentx-duration 900`) 上执行三组严格冷启动对照实验（历史非 1:1 缩比数据已全量清理）：*

| 实验组 | 正式方案名称 | 配置目录 | 单变量关系 | 状态与产物目录 |
|---|---|---|---|---|
| **Exp 1** | **原生 Docker 直拉 + Standalone MemCache** | 1:1 客户原生脚本（含 `libjemalloc2`） | 零劣化基线 | ⏳ 待权重拉取完成后执行 → [`results/`](./results/) |
| **Exp 2** | **MindIE-Motor + MemCache 池化** | [`configs/motor_memcache/`](./configs/motor_memcache/) | 对标 Exp 1 零劣化；作为 Exp 3 基线 | ⏳ 待执行 → [`results/`](./results/) |
| **Exp 3** | **MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和** | [`configs/motor_memcache_kv_affinity/`](./configs/motor_memcache_kv_affinity/) | 相对 Exp 2 **仅 4 项 KV 亲和差异** | ⏳ 待执行 → [`results/`](./results/) |

---

## 三、[`configs/`](./configs/) 两套严格单变量配置索引（面向 4 机 32 卡 800I A2）

详细说明参见 [`configs/README.md`](./configs/README.md)：

1. **[`configs/motor_memcache/`](./configs/motor_memcache/)** — **MindIE-Motor + MemCache 池化**（`load_balance`、`num_workers=4`、`LD_PRELOAD=libjemalloc.so.2`、`MOTOR_ENABLE_IPC_HOST=1`、`inprocess dram.size=12GB`、`device_rdma`、`log_level=error`）
2. **[`configs/motor_memcache_kv_affinity/`](./configs/motor_memcache_kv_affinity/)** — **MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和**（在套 1 基础上严格单变量新增 `kv_cache_affinity` `load_weight=0.3 / hit_rate_threshold=0.05` + `kv-events-config` + `kv_conductor_config`，其余全部参数与文件 100% 字节一致）
