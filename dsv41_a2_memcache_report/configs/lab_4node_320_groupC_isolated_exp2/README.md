# 我方 4 机 `3.2.0` · Group C（实验二 · 4 机控制面隔离 + `load_balance`，无 `jemalloc`）

- **实验目的**：验证官方 `3.2.0` 镜像在严格 4 机下通过 5 个 `*_node_selector`（其中 3 个为控制面） 将控制面隔离到 Decode 机（Prefill 独占 2 机）后的纯 MemCache 池化基线
- **实测成绩（256K, `c=32`, 900s）**：`958` 请求、`0` 错 · 吞吐 **`81,865 tok/s`** · TTFT Avg **`3,695 ms`** / P50 **`3,473 ms`** / P99 **`9,108 ms`** · ITL `39.86 ms` · Prefill HBM `14.45%` / MemCache `86.63%`
- **结论**：官方 `3.2.0` 镜像下 **4 机最优稳态方案**

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
