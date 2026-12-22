# 4 机 32 卡昇腾 800I A2 (910B3) 三组全链路可复现执行命令

> 所有命令均在 4 机 32 卡 Atlas 800I A2 (910B3 64GB + 200G HCCN RoCE v2) + `Eco-Tech/DeepSeek-V4.1-Flash-1017-w8a8`（152 文件 / 727.81 GiB SHA-256 全校验）上零报错实测跑通。所有内网 IP 与内部路径已统一替换为标准占位符。

## 1. 压测机双虚拟环境安装与公开 256K 数据集准备

```bash
set -euo pipefail
mkdir -p ~/exp_bench && cd ~/exp_bench

# 1) 安装 AISBench/benchmark (master, ais_bench_benchmark==3.1.0)
python3 -m venv ~/exp_bench/venv-aisbench
~/exp_bench/venv-aisbench/bin/pip install -U pip
git clone --depth 1 https://github.com/AISBench/benchmark.git ~/exp_bench/benchmark
~/exp_bench/venv-aisbench/bin/pip install -e ~/exp_bench/benchmark --no-build-isolation

# 2) 使用 uv 创建独立 Python 3.12 环境安装 agentx-harness==1.0.13
curl -LsSf https://astral.sh/uv/install.sh | sh
uv venv --python 3.12 ~/exp_bench/venv-agentx
uv pip install --python ~/exp_bench/venv-agentx/bin/python "agentx-harness==1.0.13"
~/exp_bench/venv-agentx/bin/agentx --version   # 预期输出 1.0.13

# 3) 下载锁定 revision 的 semianalysisai/cc-traces-weka-062126-256k 并校验 SHA-256
mkdir -p /data01/bench/data/cc-traces-weka-062126-256k /data01/bench/data/cc-traces-weka-062126-256k-json
export HF_ENDPOINT="https://hf-mirror.com"
curl -L --fail --retry 5 \
  "$HF_ENDPOINT/datasets/semianalysisai/cc-traces-weka-062126-256k/resolve/8fecd2fc56694469f758f0afbbb6335ad3043740/traces.jsonl" \
  -o /data01/bench/data/cc-traces-weka-062126-256k/traces.jsonl
echo "e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef  /data01/bench/data/cc-traces-weka-062126-256k/traces.jsonl" | sha256sum -c -

# 4) 无损拆分为 393 个单文件 json（避免 pyarrow 解析 47.8MB 单行 JSONL 报 CAPACITY 溢出）
python3 -c '
import pathlib
src = pathlib.Path("/data01/bench/data/cc-traces-weka-062126-256k/traces.jsonl")
dst = pathlib.Path("/data01/bench/data/cc-traces-weka-062126-256k-json")
for i, line in enumerate(src.open("r", encoding="utf-8")):
    if line.strip():
        (dst / f"trace_{i:04d}.json").write_text(line, encoding="utf-8")
'
```

## 2. 每组实验前冷启动清理（全部 4 台业务节点执行）

```bash
sync && echo 3 > /proc/sys/vm/drop_caches
free -h && npu-smi info   # 确认 0/32 卡占用、可用内存 >= 800 GiB
```

## 3. Exp 1：原生 Docker 直拉 + Standalone MemCache（4 机 32 卡）

```bash
# 在 P0 / P1 / D0 / D1 上基于 vllm-ascend:v0.30.0（含 libjemalloc2）启动容器后：
# 1) P0 容器内启动 MemCache MetaService
bash run_metaservice.sh

# 2) P0 / P1 / D0 / D1 容器内启动 Standalone LocalService（每机 100 GiB，共 400 GiB）
bash run_local_standalone.sh

# 3) P0 / P1 (DP2xTP8) 与 D0 / D1 (DP8xTP2) 容器内启动 vLLM 推理服务
bash server.sh

# 4) P0 容器内启动 load_balance_proxy_server_example.py（端口 18020）
bash proxy.sh
```

## 4. Exp 2：MindIE-Motor + MemCache 池化（`configs/motor_memcache/`）

```bash
cp configs/motor_memcache/mmc-local-inprocess.conf \
   examples/deployer/startup/roles/kv_store_backends/memcache/mmc-local-inprocess.conf

python3 examples/deployer/deploy.py \
  --config_dir configs/motor_memcache \
  --skip-check --nostep
```

## 5. Exp 3：MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和（`configs/motor_memcache_kv_affinity/`，严格单变量）

```bash
cp configs/motor_memcache_kv_affinity/mmc-local-inprocess.conf \
   examples/deployer/startup/roles/kv_store_backends/memcache/mmc-local-inprocess.conf

python3 examples/deployer/deploy.py \
  --config_dir configs/motor_memcache_kv_affinity \
  --skip-check --nostep

# 发压前必检：ZMQ 5557/5558/6557/6558 + kv-conductor /workers 双 DP 注册
NS="mindie-motor"
for POD in $(kubectl -n "$NS" get pods -o name | grep prefill); do
  kubectl -n "$NS" exec "$POD" -- netstat -tlnp 2>/dev/null | grep -E "555|655|10000" || true
done
COND_POD=$(kubectl -n "$NS" get pods -o name | grep kv-conductor | head -n 1)
kubectl -n "$NS" exec "$COND_POD" -- curl -sS http://127.0.0.1:13333/workers | python3 -m json.tool
```

## 6. 三组完全一致的 900s AgentX 256K 正式压测与 `/metrics` 增量采集命令

```bash
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY

# 1) 先发 2 条短请求预热 Triton 算子，再采集 Prefill P0/P1 /metrics t0 基线：
python3 sample_prefill_cache_hit.py snap metrics_t0.json \
  "http://<P0_IP>:<P0_PORT>" "http://<P1_IP>:<P1_PORT>"

# 2) 启动 900s AgentX 256K 正式压测（c=32；Exp 1 指向 <P0_IP>:18020，Exp 2/3 指向 Coordinator 推理入口）：
~/exp_bench/venv-aisbench/bin/ais_bench --mode agentx_raw \
  --agentx-python ~/exp_bench/venv-agentx/bin/python \
  --agentx-env HF_HUB_OFFLINE=1 \
  --agentx-env NO_PROXY='*' \
  --agentx-env AGENTX_PROCESS_TIMEOUT=7200 \
  --agentx-extra-arg "--url http://<TARGET_IP>:<TARGET_PORT> --endpoint /v1/chat/completions --model dsv41 --concurrency 32 --custom-dataset-type weka_trace --input-file /data01/bench/data/cc-traces-weka-062126-256k-json --tokenizer /data01/huawei_tmp/DeepSeek-V4.1-Flash-1017-w8a8 --benchmark-duration 900.0 --unsafe-override" \
  --work-dir "./aisbench_out"

# 3) 压测结束后计算真实 Prefill 侧 HBM / MemCache 命中率增量：
python3 sample_prefill_cache_hit.py diff metrics_t0.json \
  "http://<P0_IP>:<P0_PORT>" "http://<P1_IP>:<P1_PORT>"
```
