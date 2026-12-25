# 客户 A 环境其他支撑接手后 · Decode 启动失败日志观察还原

- **透明度声明**：本目录 3 份 `*.observed.*` 文件仅保留从 2,162 行现场 Decode Pod 失败日志中直接观察到的字段，**不包含推断或修复指令**；因涉及现场原始日志未公开全文，第三方暂无法直接复核原始行号。
- **关键观察事实**：
  1. 故障发生在 **Decode Pod**（`kv_role=kv_consumer`, `DP=8, TP=2`, 单机 8 Worker），L582–L600 打印 Engram 向主机注册 `206 GiB`；
  2. L1081–L1090 显示 `protocol = device_rdma`、`dram.size = 50GB`（`best_effort = true`，单机 8 Worker 申请上限 `400 GiB`），且 `ConfigStore`、`smem_init`、`hybm_init`、`OpenDevice` 均成功；
  3. L609（权重加载前快照）显示 `Available RAM: 661.41 GiB`，随后在 `08:25:01` 与 `08:25:04` 分两波出现 4 个 Worker 退出（日志打印 `exit code: None`，0 条 ERROR/Segfault，现场反馈 core dump 为空）；
  4. 同时观察到 `ulimit -n = 1024`（L28–L34）与 `HCCL_INTRA_ROCE_ENABLE=(unset)`（L941–L943）。
- **关于退出原因的完整多假设故障树与单变量定位命令**（cgroup OOM / 宿主机 OOM / 父进程级联清理 / 驱动锁页 / NUMA 局部高阶页 / fd 耗尽等）：见主报告 [第七章](../../README.md#七客户-a-环境其他支撑接手后memcache-初始化失败日志复盘与多假设故障树)。

## 文件清单
- [mmc-local-inprocess.observed.conf](./mmc-local-inprocess.observed.conf)
- [decode_args.observed.json](./decode_args.observed.json)
- [env.observed.json](./env.observed.json)
