# 客户 A 环境 4 机 · 实验三：MindIE-Motor `3.2.0` + MemCache + KV 亲和（4 机混布，关 Render，`lw=0.3`，无 `jemalloc`）

- **来源**：`user_config.json` 与 `env.json` 均为现场集群导出原件；`mmc-local-inprocess.conf` 为同批次核验的 `device_rdma` + `12GB`
- **现场实测成绩（256K, `c=32`, 900s）**：`879` 请求、`0` 错 · 吞吐 `72,758 tok/s` · TTFT Avg `5,018 ms` / P50 `4,364 ms` / P99 `21,645 ms` · ITL **`45.59 ms`**（P99 `63.03 ms`）· Prefill HBM **`20.65%`**（P0 `17.4%` / P1 `24.0%`）/ MemCache `85.76%`（P0 `86.1%` / P1 `85.4%`）

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
