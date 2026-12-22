# 4 机 32 卡昇腾 800I A2 (910B3) 离线打包、部署与一键全量落盘复现命令

> 针对**完全无外网（Air-Gapped）**客户环境设计：全部配套脚本已直接放在仓库 [`scripts/`](../scripts/) 目录中，按顺序执行即可实现零外网安装、一键运行 900s AgentX 256K 压测，并自动将完整 `ais_bench` 产物、Prefill/MetaService `/metrics` 增量、ZMQ/`kv-conductor` 探针与全量 Pod 日志打包成单个 `.tar.gz` 便于后续排查。

## 1. 阶段 A（在同 CPU 架构的有网准备机执行）：一键构建离线大包

```bash
# 下载仓库中的 scripts/ 目录后执行（准备机与离线压测机需同架构，如均为 aarch64 或 x86_64）
bash scripts/build_offline_bundle.sh
# 产物（约 1 GB）：
#   ./offline_build_<ARCH>/dsv41_agentx_offline_bundle_<ARCH>.tar.gz
#   ./offline_build_<ARCH>/dsv41_agentx_offline_bundle_<ARCH>.tar.gz.sha256
# 包内已自包含：独立可移植 Python 3.12 + AISBench 源码与全部预编译 wheel + agentx-harness==1.0.13 全部预编译 wheel
#             + 已校验 SHA-256 且已无损拆好的 393 个 JSON 轨迹 + libjemalloc2 离线 .deb + 采集脚本
```

## 2. 阶段 B（拷贝至无外网离线压测机执行）：零外网一键安装与自检

```bash
bash install_offline_bundle.sh /path/to/dsv41_agentx_offline_bundle_<ARCH>.tar.gz ~/exp_bench_offline
# 提示：若直接在 vllm-ascend:v0.30.0 容器内压测，也可显式指定 PY312=/usr/local/python3.12.16/bin/python3 复用容器自带 Python 3.12
```

如离线 `vllm-ascend` / `mindie-motor` 镜像缺少 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`，可用离线包内 `debs_jemalloc/libjemalloc2_*.deb` 纯离线构建一层薄镜像：

```dockerfile
FROM <YOUR_MOTOR_IMAGE>
COPY libjemalloc2_*.deb /tmp/
RUN dpkg -i /tmp/libjemalloc2_*.deb && rm -f /tmp/libjemalloc2_*.deb && ls -lh /usr/lib/aarch64-linux-gnu/libjemalloc.so.2
```

## 3. 每组实验前冷启动清理与 Motor RBG 部署

```bash
# 1) 在全部 4 台业务节点执行冷启动清理（确认 0/32 卡占用、可用内存 >= 800 GiB）
sync && echo 3 > /proc/sys/vm/drop_caches
free -h && npu-smi info

# 2) 部署 MindIE-Motor（切换 configs/motor_memcache 或 configs/motor_memcache_kv_affinity）
export CONFIG_DIR="/path/to/configs/motor_memcache_kv_affinity"
cp "$CONFIG_DIR/mmc-local-inprocess.conf" \
   examples/deployer/startup/roles/kv_store_backends/memcache/mmc-local-inprocess.conf
python3 examples/deployer/deploy.py --config_dir "$CONFIG_DIR" --skip-check --nostep
```

## 4. 一键运行 900s 压测并自动打包全部排查日志与结果（`scripts/run_exp_and_collect.sh`）

```bash
# A. 运行 MindIE-Motor（套 1 或套 2，自动采集 K8s 全 Pod 日志、ZMQ、kv-conductor /workers、/metrics 增量与 AISBench 产物）
EXP_NAME="exp3_motor_kv_affinity" \
DEPLOY_MODE="motor" \
K8S_NS="mindie-motor" \
TARGET_URL="http://<NODE_IP>:31015" \
P0_METRICS_URL="http://<P0_POD_IP>:10000" \
P1_METRICS_URL="http://<P1_POD_IP>:10000" \
METASERVICE_URL="http://<KV_STORE_POD_IP>:50090/metrics" \
MODEL_DIR="/data01/huawei_tmp/DeepSeek-V4.1-Flash-1017-w8a8" \
CONFIG_DIR="/path/to/configs/motor_memcache_kv_affinity" \
  bash ~/exp_bench_offline/dsv41_agentx_offline_bundle_*/scripts/run_exp_and_collect.sh

# B. 运行原生 Docker 直拉基线
EXP_NAME="exp1_direct_memcache" \
DEPLOY_MODE="direct" \
TARGET_URL="http://<P0_IP>:18020" \
P0_METRICS_URL="http://<P0_IP>:7100" \
P1_METRICS_URL="http://<P1_IP>:7100" \
METASERVICE_URL="http://<P0_IP>:7000/metrics" \
DIRECT_LOG_DIR="/data01/dsv41_flash_test_p2d2-v1" \
MODEL_DIR="/data01/huawei_tmp/DeepSeek-V4.1-Flash-1017-w8a8" \
  bash ~/exp_bench_offline/dsv41_agentx_offline_bundle_*/scripts/run_exp_and_collect.sh
```

执行完成后会在当前目录自动生成单个排查证据包 **`exp_evidence_<EXP_NAME>_<TIMESTAMP>.tar.gz`**，内含 `aisbench_out/`、`aisbench_console.log`、`metrics_delta.txt`、`p0/p1_metrics_t0/t1.txt`、`metaservice_metrics_t0/t1.txt`、`preflight/`（ZMQ + `kv-conductor /workers` + `smoke_test.json` + `rbg_spec.yaml`）、`k8s_logs/`（全部 7/8 Pod 全容器完整日志）、`configs_used/` 与 `host_check/`，直接回传该压缩包即可一次性完成排障定位。
