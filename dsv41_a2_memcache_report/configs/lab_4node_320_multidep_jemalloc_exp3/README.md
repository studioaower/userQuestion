# 我方纯 4 机 `3.2.0` · MultiDep + `jemalloc`（镜像原版 Deployer + `multi_deployment` + 无 4K 页兜底）

- **实验目的**：100% 复刻现场最新部署方式——从 `3.2.0` 镜像原样拷出 Deployer（`multi_deployment`）、严格纯 4 机（连压测容器也跑在 Decode 机上）、挂载 `/root/.cache/libjemalloc.so.2`（Ubuntu `5.2.1`, 4 引擎进程实测 `jemalloc_maps=4`）、清页缓存释放连续 2MB 大页且**不加 `MF_HYBM_ENABLE_4K_PAGE=1`**
- **实测成绩（256K, `c=32`, 900s）**：`938` 请求、`0` 错 · 吞吐 `79,376 tok/s` · TTFT Avg `4,994 ms` / P50 `3,836 ms` / P99 `19,657 ms` · ITL `40.77 ms`（**P50 `38.27 ms`**，比无 `jemalloc` 的 Group B 快 `-4.7%`）· Prefill HBM `16.64%` / MemCache `86.55%`
- **尾延迟原因**：压测容器与控制面+Decode 共享同一物理机 CPU + Python Render 触发 `143/1,308` 次 `Already borrowed` 突发波峰（4 秒内连抛 18 次）

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
