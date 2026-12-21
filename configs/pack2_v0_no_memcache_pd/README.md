# MindIE-Motor 纯 PD 分离对照版（关闭 MemCache，二分定位专用）

## 适用目的
用于快速区分性能劣化（尤其是 `TTFT P99 = 70s+` 尾延迟悬崖）是来自 **Motor 接入 MemCache（32 进程 `inprocess` + `kv_store` MetaService）**，还是来自 **Motor 网关 / K8s 容器基础环境**：
- 相比 `pack2_v1_baseline_align`，仅做 3 处删减：移除 `kv_cache_store_config`，并将 Prefill / Decode 的 `kv_transfer_config` 从 `MultiConnector` 改回单 `MooncakeHybridConnector`（部署时不拉起 `kv_store` Pod，无需 `mmc-local-inprocess.conf`）。
- 判定方式：
  1. 若关闭 MemCache 后 `P99` 立刻从 `70s+` 跌回 `~10s` → 实锤瓶颈在 Motor MemCache 接入层；
  2. 若关闭后 `P99` 仍飙升 → 排除 MemCache，聚焦容器/网关/宿主机侧；
  3. 比较绝对均值时，须与「同样关闭 MemCache 的 Docker 直拉纯 PD」1:1 对比（不可拿无 MemCache 均值直接对比带 37% L2 命中的直拉 `2.9s`）。

## 启动前 2 项核验
1. `LD_PRELOAD`：先在容器内执行 `find /usr -name "libjemalloc*"` 确认 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2` 存在；若镜像未内置或路径不同，请改为实际路径或删掉该行。
2. `dshm_size: "512Gi"`：用于对齐直拉 `docker_start.sh --shm-size=512g`（Motor RBG 模板默认 `256Gi`）；若较早版本的部署脚本暂不识别该字段，请按提示移除并在 RBG YAML 中调整 `dshm`。
