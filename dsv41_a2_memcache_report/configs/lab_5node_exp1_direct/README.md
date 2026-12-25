# 我方 5 机 · 实验一：原生 Docker 直拉 + Standalone MemCache（400 GiB）

- **硬件与拓扑**：4 台引擎机（910B3, HDK `26.1.1`）+ 第 5 台独立压测/Proxy 机；Prefill `DP2×TP8`、Decode `DP8×TP2`
- **镜像**：`vllm-ascend:v0.30.0`（镜像内自带 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`）
- **MemCache 架构**：**Standalone 模式**——每台引擎机起 1 个独立 `memcache_standalone.py`（读取 `mmc-local-standalone.conf`，`dram.size = 100GB`），4 机总池 **`400 GiB`**；8 个 vLLM Worker 读取 `mmc-local.conf`（`dram.size = 0GB`）
- **实测成绩（256K, `c=32`, 900s）**：`908` 请求、`0` 错 · 吞吐 `74,764 tok/s` · TTFT Avg `3,690 ms` / P50 `3,174 ms` / P99 `12,852 ms` · ITL `46.14 ms` · Prefill HBM `15.04%` / MemCache `86.51%`

## 文件清单
- [run_dp_template_prefill.sh](./run_dp_template_prefill.sh)：Prefill 启动环境变量与 `vllm serve` 全量参数
- [run_dp_template_decode.sh](./run_dp_template_decode.sh)：Decode 启动环境变量与 `vllm serve` 全量参数
- [mmc-local-standalone.conf](./mmc-local-standalone.conf)：Standalone 内存守护进程配置（`device_rdma`, `100GB`, `error`）
- [mmc-local.conf](./mmc-local.conf)：vLLM Worker 客户端配置（`0GB`）
- [meta.conf](./meta.conf)：MetaService 配置（内网 IP 已脱敏）
