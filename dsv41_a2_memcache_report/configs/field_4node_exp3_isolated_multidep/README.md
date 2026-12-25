# 客户 A 环境 4 机 · 最终隔离优化版（`3.2.0` 原版 Deployer + `multi_deployment` + 6 个 `*_node_selector`（其中 4 个为控制面） + `PyRender` + `jemalloc`）

- **来源**：现场按整改清单修改后的最终 `user_config.json` 原件，配套同版 `env.json`（含 `/root/.cache/libjemalloc.so.2`）与 `mmc-local-inprocess.conf`（`device_rdma` + `12GB`）
- **本地验证**：已在我方严格纯 4 机 `3.2.0` 环境 100% 拉起并通过 900s 压测验收（见 [`lab_4node_320_multidep_jemalloc_exp3/`](../lab_4node_320_multidep_jemalloc_exp3/)）

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
