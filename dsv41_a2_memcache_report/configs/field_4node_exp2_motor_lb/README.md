# 客户 A 环境 4 机 · 实验二：MindIE-Motor `3.2.0` + MemCache 池化（`load_balance`，4 机混布，无有效 `jemalloc`）

- **来源与口径**：现场 `3.2.0` + RBG 未隔离形态（无 `*_node_selector`、`load_balance`、无 Render）；`env.json` 初期曾配 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2` 但官方 `3.2.0` 镜像不含该文件导致 `LD_PRELOAD` 未生效；`mmc-local-inprocess.conf` 经 MetaService `/metrics` 核验为 `device_rdma` + `12GB`
- **现场实测成绩（256K, `c=32`, 900s）**：`890` 请求、`0` 错 · 吞吐 **`73,050 tok/s`** · TTFT Avg `4,594 ms` / P50 `3,949 ms` / P99 `19,465 ms` · ITL `48.12 ms`（P99 `82.93 ms`）· Prefill HBM `14.44%` / MemCache `86.72%`

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
