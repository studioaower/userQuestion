# A3 单机 4 卡（1P3D）复现 A↔B 并发互搬 Bug（`!1622 #2`）最小配置包

本目录收录已在 `Ascend/MindIE-Motor@163d57c5` 上通过 `python3 deploy.py --config_dir ... --dry-run --skip-check` 完整核验的纯 JSON 配置（100% 合法，无注释，可直接下载使用）：

- `user_config.json`：`deploy_mode: "multi_deployment"`（零额外 CRD 依赖），`job_id: "motor-ab-repro"`，`hardware_type: "800I_A3"`，`1P3D`（共 4 张 A3 卡，`Qwen3-8B` `TP=1`），开启 `enable_kv_migration: true` 与 `local_service_mode: "standalone"` + `enable_kv_drain_on_scale_in: true`。
- `env.json`：A3 引擎标准运行期环境变量（`CANN_INSTALL_PATH`、`MOTOR_LOG_ROOT_PATH`、`HCCL_BUFFSIZE=200` 等）。

## 上机使用只需改 2 处

1. 将 `user_config.json` 中的 `motor_deploy_config.image_name` 替换为本机 A3 镜像名；
2. 将 `weight_mount_path` 与 Prefill/Decode 中的 `model` 替换为本机权重路径（若用 `Qwen3-32B` `TP=2`，同步把 `p_pod_npu_num`、`d_pod_npu_num` 与两处 `tensor_parallel_size` 改为 `2`，`served_model_name` 改为 `"qwen3-32b"`，共占 8 卡）；
3. 别忘了在 `MindIE-Motor@163d57c5` 仓库内把 `examples/deployer/startup/roles/kv_store_backends/memcache/mmc-local-standalone.conf` 中的 `ock.mmc.local_service.dram.size` 从默认的 `0GB` 改为 `16GB`！

详细 10 步从零实操与截图核对指南见：`motor-deploy.html#ch-0`。
