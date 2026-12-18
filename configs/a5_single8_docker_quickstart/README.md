# 1 台 8 卡 A5（Ascend950）单机一键 Docker 入门配置包

本目录收录面向 **1 台 8 卡 A5 单机（无需安装 Kubernetes）** 的纯 JSON 配置文件，已通过官方 `MindIE-Motor` 主仓最新 `master` 分支的配置校验与 `docker_deploy.py --show-commands` 演练验证：

- `user_config.json`：单容器一键模式（`single_container`），默认仅占用 2 张卡（`0` 号与 `1` 号卡，1 个负责首字预填充 + 1 个负责逐字生成），其余 6 张卡不动；各组件端口已错开（推理 `1025`、管理 `1026`、控制器 `2026`）。
- `env.json`：A5 单机运行所需的基础环境变量。

## 使用前只需改 4 处（详见 `motor-deploy.html#ch-0` 第 3 步）

1. `image_name`：改成你机器上查到的 MindIE-Motor 镜像名；
2. `weight_mount_path`：改成宿主机存放模型权重的上层目录；
3. 两处 `model`：改成具体的模型文件夹路径（如 `/data/weights/Qwen3-8B`）；
4. 两处 `served_model_name`：改成你给模型起的调用名字（默认 `qwen3-8b`）。

若机器上只有 32B 级别的模型（单卡显存不够），把配置里的单卡数从 `1` 改为 `2`、两处 `tensor_parallel_size` 从 `1` 改为 `2`，启动时把 `--devices 0,1` 改为 `--devices 0,1,2,3` 即可。
