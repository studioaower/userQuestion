# 客户侧其他支撑接手后 · Decode 启动失败日志还原配置（`dram.size = 50GB` → 静默死亡 / OOM `SIGKILL` 头号嫌疑）

- **口径声明**：不臆造任何未在日志出现的配置项，全部参数均从 2,162 行客户侧其他支撑 Decode Pod 失败日志逐行还原。
- **核心发现**：
  1. 故障发生在 **Decode Pod**（`kv_role='kv_consumer'`, `DP=8, TP=2`, 单机 8 Worker），且 Decode 同样锁了 **`206 GiB` Engram 主机内存**（L582–L600）；
  2. `protocol = device_rdma` 配置正确，`ConfigStore (:50089)`、`smem_init`、`hybm_init`、`OpenDevice` **全部成功**；
  3. 卡死点在 `AllocDramMem(50GB)`：`50GB × 8 Worker = 400 GiB/机`，而该机在加载 727.68 GiB 权重前 **`Available RAM` 仅剩 `661.41 GiB`**（L609），随后 4 个 Worker 在 `08:25:01` 与 `08:25:04` 分两波**零 `ERROR`、零 traceback、零 Segfault 静默死亡（`exit code: None`）**，且 core dump 为空——与 Linux / cgroup **OOM Killer (`SIGKILL`)** 高度吻合；
  4. 同时暴露两个独立配置隐患：`ulimit -n = 1024`（L28–L34）与 `HCCL_INTRA_ROCE_ENABLE=(unset)`（L941–L943, `roce_mode=false`）。

## 文件清单
- [mmc-local-inprocess.observed.conf](./mmc-local-inprocess.observed.conf)
- [decode_args.observed.json](./decode_args.observed.json)
- [env.observed.json](./env.observed.json)
