#!/usr/bin/env bash
# ==============================================================================
# Step 4 (标准化一键运行 + 全量日志/指标/配置自动落盘打包脚本)
# 目的：单条命令跑完 900s AgentX 256K 压测，并自动沉淀完整排查现场 .tar.gz，
#       任何指标异常/吞吐波动均可直接凭该压缩归档定位，无需来回补抓日志！
# ==============================================================================
set -uo pipefail

# ======================== 1. 按当前实验修改以下变量 ===========================
EXP_NAME="${EXP_NAME:-exp3_motor_memcache_kv_affinity}"   # 如 exp1_direct / exp2_motor_memcache / exp3_motor_kv_affinity
DEPLOY_MODE="${DEPLOY_MODE:-motor}"                       # motor (K8s/RBG) 或 direct (Docker 直拉)
K8S_NS="${K8S_NS:-mindie-motor}"                          # Motor 所在 K8s Namespace（DEPLOY_MODE=motor 时生效）

# 推理入口与指标采集端点
# K8s 模式下留空会自动通过 kubectl -n $K8S_NS 发现 Coordinator / Prefill P0,P1 / KV-Store Pod IP；
# 如在无 kubectl 的独立压测机上运行，显式传入对应 URL 即可。
TARGET_URL="${TARGET_URL:-}"
P0_METRICS_URL="${P0_METRICS_URL:-}"
P1_METRICS_URL="${P1_METRICS_URL:-}"
METASERVICE_URL="${METASERVICE_URL:-}"

if [ "$DEPLOY_MODE" = "motor" ] && command -v kubectl >/dev/null 2>&1; then
  if [ -z "$TARGET_URL" ]; then
    COORD_IP="$(kubectl -n "$K8S_NS" get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.podIP}{"\n"}{end}' | grep -i coordinator | head -n 1 | awk '{print $2}')"
    [ -n "$COORD_IP" ] && TARGET_URL="http://${COORD_IP}:1025"
  fi
  if [ -z "$P0_METRICS_URL" ] || [ -z "$P1_METRICS_URL" ]; then
    PREFILL_IPS=($(kubectl -n "$K8S_NS" get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.podIP}{"\n"}{end}' | grep -i prefill | sort | awk '{print $2}'))
    [ -z "$P0_METRICS_URL" ] && [ "${#PREFILL_IPS[@]}" -ge 1 ] && P0_METRICS_URL="http://${PREFILL_IPS[0]}:10000"
    [ -z "$P1_METRICS_URL" ] && [ "${#PREFILL_IPS[@]}" -ge 2 ] && P1_METRICS_URL="http://${PREFILL_IPS[1]}:10000"
  fi
  if [ -z "$METASERVICE_URL" ]; then
    KVS_IP="$(kubectl -n "$K8S_NS" get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.podIP}{"\n"}{end}' | grep -i kv-store | head -n 1 | awk '{print $2}')"
    [ -n "$KVS_IP" ] && METASERVICE_URL="http://${KVS_IP}:50090/metrics"
  fi
fi
: "${TARGET_URL:?请设置 TARGET_URL（或在可访问 K8s 的节点上运行以自动发现 Coordinator IP）}"

# 离线工具与路径（与 install_offline_bundle.sh 输出保持一致）
INSTALL_ROOT="${INSTALL_ROOT:-$HOME/exp_bench_offline}"
AISBENCH_BIN="${AISBENCH_BIN:-$INSTALL_ROOT/venv-aisbench/bin/ais_bench}"
AGENTX_PY="${AGENTX_PY:-$INSTALL_ROOT/venv-agentx/bin/python}"
BUNDLE_DIR="${BUNDLE_DIR:-$(find "$INSTALL_ROOT" -maxdepth 1 -type d -name 'dsv41_agentx_offline_bundle_*' 2>/dev/null | head -n 1)}"
DATA_JSON_DIR="${DATA_JSON_DIR:-${BUNDLE_DIR}/data/cc-traces-weka-062126-256k-json}"
MODEL_DIR="${MODEL_DIR:-/data01/huawei_tmp/DeepSeek-V4.1-Flash-1017-w8a8}"
CONFIG_DIR="${CONFIG_DIR:-}"                              # 可选：本次实际部署的配置目录（自动拷贝存档）
DIRECT_LOG_DIR="${DIRECT_LOG_DIR:-}"                      # 可选：DEPLOY_MODE=direct 时本地日志目录（如 proxy.log / output.log）

# 压测档位（与 4 机 32 卡基线严格对齐）
MODEL_NAME="${MODEL_NAME:-dsv41}"
CONCURRENCY="${CONCURRENCY:-32}"
DURATION_SEC="${DURATION_SEC:-900.0}"
# ==============================================================================

TS="$(date -u +%Y%m%d_%H%M%SZ)"
OUT_DIR="${OUT_DIR:-$PWD/exp_evidence_${EXP_NAME}_${TS}}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SAMPLE_PY="${SAMPLE_PY:-$SCRIPT_DIR/sample_prefill_cache_hit.py}"
mkdir -p "$OUT_DIR"/{preflight,configs_used,k8s_logs,host_check}

# 关闭外网代理防止误拦截内网/K8s流量
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY ftp_proxy FTP_PROXY

echo "========================================================================"
echo " 启动标准化压测与全量现场采集：$EXP_NAME (mode=$DEPLOY_MODE)"
echo " 归档目录：$OUT_DIR"
echo "========================================================================"

# 1) 留存实际生效配置与本机环境检查
if [ -n "$CONFIG_DIR" ] && [ -d "$CONFIG_DIR" ]; then
  cp -a "$CONFIG_DIR"/* "$OUT_DIR/configs_used/" 2>/dev/null || true
fi
{
  echo "EXP_NAME=$EXP_NAME"
  echo "DEPLOY_MODE=$DEPLOY_MODE"
  echo "K8S_NS=$K8S_NS"
  echo "TARGET_URL=$TARGET_URL"
  echo "P0_METRICS_URL=$P0_METRICS_URL"
  echo "P1_METRICS_URL=$P1_METRICS_URL"
  echo "METASERVICE_URL=$METASERVICE_URL"
  echo "MODEL_DIR=$MODEL_DIR"
  echo "DATA_JSON_DIR=$DATA_JSON_DIR"
  echo "CONCURRENCY=$CONCURRENCY"
  echo "DURATION_SEC=$DURATION_SEC"
  echo "UTC_INIT=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  uname -a
  free -h
} > "$OUT_DIR/host_check/run_env_and_mem.txt" 2>&1

# 2) Motor 模式发压前探针（K8s 拓扑 + ZMQ 5557/5558/6557/6558 + kv-conductor /workers t0 + jemalloc 检查）
if [ "$DEPLOY_MODE" = "motor" ] && command -v kubectl >/dev/null 2>&1; then
  echo "[1/6] 采集 Motor K8s 发压前探针（Pods / RBG / ZMQ / kv-conductor / jemalloc）..."
  kubectl -n "$K8S_NS" get pods,rbg,svc -o wide > "$OUT_DIR/preflight/k8s_resources_t0.txt" 2>&1 || true
  kubectl -n "$K8S_NS" get rbg -o yaml > "$OUT_DIR/preflight/rbg_spec.yaml" 2>&1 || true

  {
    for POD in $(kubectl -n "$K8S_NS" get pods -o jsonpath='{.items[*].metadata.name}' | tr ' ' '\n' | grep -i prefill); do
      echo "=== $POD ZMQ & JEMALLOC CHECK ==="
      kubectl -n "$K8S_NS" exec "$POD" -- bash -c 'netstat -tlnp 2>/dev/null | grep -E "555|655|10000" || ss -tlnp 2>/dev/null | grep -E "555|655|10000" || true; ls -lh /usr/lib/aarch64-linux-gnu/libjemalloc.so.2 2>&1 || true; env | grep -E "LD_PRELOAD|MOTOR_ENABLE_IPC_HOST|MMC_" || true'
    done
  } > "$OUT_DIR/preflight/prefill_zmq_and_env_t0.txt" 2>&1 || true

  COND_POD="$(kubectl -n "$K8S_NS" get pods -o jsonpath='{.items[*].metadata.name}' | tr ' ' '\n' | grep -i conductor | head -n 1)"
  if [ -n "$COND_POD" ]; then
    kubectl -n "$K8S_NS" exec "$COND_POD" -- curl -sS http://127.0.0.1:13333/workers > "$OUT_DIR/preflight/kv_conductor_workers_t0.json" 2>&1 || true
  fi
fi

# 3) 发送 2 条 >256 Token 预热烟测（编译冷算子 + 验证 200 OK + 触发首条 BlockStored 事件）
echo "[2/6] 发送 2 条预热烟测请求至 $TARGET_URL/v1/chat/completions ..."
"$AGENTX_PY" - "$TARGET_URL" "$MODEL_NAME" "$OUT_DIR/preflight/smoke_test.json" <<'PY' || true
import json, sys, time, urllib.request
base, model, out_f = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3]
prefix = "MindIE-Motor Ascend 910B3 DeepSeek-V4.1-Flash KV cache warmup smoke verification. " * 25
results = []
for i in (1, 2):
    t0 = time.time()
    payload = {"model": model, "messages": [{"role": "user", "content": prefix + f" Reply OK-{i}."}], "max_tokens": 16, "temperature": 0.0}
    req = urllib.request.Request(base + "/v1/chat/completions", data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            body = json.loads(r.read().decode())
        results.append({"idx": i, "status": 200, "elapsed_s": round(time.time() - t0, 2), "usage": body.get("usage")})
    except Exception as e:
        results.append({"idx": i, "status": "ERR", "elapsed_s": round(time.time() - t0, 2), "error": str(e)})
open(out_f, "w").write(json.dumps(results, indent=2, ensure_ascii=False))
print("SMOKE_TEST:", json.dumps(results, ensure_ascii=False))
PY

# 4) 采集压测前基线 t0（Prefill P0/P1 /metrics + MetaService /metrics）
echo "[3/6] 采集发压前基线 t0（Prefill /metrics 与 MetaService /metrics）..."
python3 "$SAMPLE_PY" snap "$OUT_DIR" "$P0_METRICS_URL" "$P1_METRICS_URL" || true
curl -sS --max-time 8 "$METASERVICE_URL" > "$OUT_DIR/metaservice_metrics_t0.txt" 2>&1 || true

# 5) 离线执行 900s AISBench AgentX 256K 正式压测（全程无外网访问）
echo "[4/6] 启动 900s AgentX 256K 正式压测（c=$CONCURRENCY，全日志实时落盘 aisbench_console.log）..."
EXTRA_ARG="--url ${TARGET_URL} --endpoint /v1/chat/completions --model ${MODEL_NAME} --concurrency ${CONCURRENCY} --custom-dataset-type weka_trace --input-file ${DATA_JSON_DIR} --tokenizer ${MODEL_DIR} --benchmark-duration ${DURATION_SEC} --unsafe-override"
cat > "$OUT_DIR/commands.txt" <<CMDEOF
${AISBENCH_BIN} --mode agentx_raw \\
  --agentx-python ${AGENTX_PY} \\
  --agentx-env HF_HUB_OFFLINE=1 \\
  --agentx-env TRANSFORMERS_OFFLINE=1 \\
  --agentx-env NO_PROXY=* \\
  --agentx-env AGENTX_PROCESS_TIMEOUT=7200 \\
  --agentx-extra-arg "${EXTRA_ARG}" \\
  --work-dir "${OUT_DIR}/aisbench_out"
CMDEOF

date -u "+START_UTC=%Y-%m-%dT%H:%M:%SZ" > "$OUT_DIR/bench_timing.txt"
"$AISBENCH_BIN" --mode agentx_raw \
  --agentx-python "$AGENTX_PY" \
  --agentx-env HF_HUB_OFFLINE=1 \
  --agentx-env TRANSFORMERS_OFFLINE=1 \
  --agentx-env NO_PROXY='*' \
  --agentx-env AGENTX_PROCESS_TIMEOUT=7200 \
  --agentx-extra-arg "$EXTRA_ARG" \
  --work-dir "$OUT_DIR/aisbench_out" 2>&1 | tee "$OUT_DIR/aisbench_console.log"
BENCH_RC="${PIPESTATUS[0]}"
date -u "+END_UTC=%Y-%m-%dT%H:%M:%SZ" >> "$OUT_DIR/bench_timing.txt"
echo "EXIT_CODE=$BENCH_RC" >> "$OUT_DIR/bench_timing.txt"

# 6) 压测结束后立刻采集 t1 增量命中率 + MetaService + 全部组件排障日志
echo "[5/6] 采集压测后 t1 指标增量与全部组件排查日志（EXIT_CODE=$BENCH_RC）..."
python3 "$SAMPLE_PY" diff "$OUT_DIR" "$P0_METRICS_URL" "$P1_METRICS_URL" >> "$OUT_DIR/bench_timing.txt" 2>&1 || true
curl -sS --max-time 8 "$METASERVICE_URL" > "$OUT_DIR/metaservice_metrics_t1.txt" 2>&1 || true

if [ "$DEPLOY_MODE" = "motor" ] && command -v kubectl >/dev/null 2>&1; then
  kubectl -n "$K8S_NS" get pods,rbg,svc -o wide > "$OUT_DIR/k8s_logs/k8s_resources_t1.txt" 2>&1 || true
  COND_POD="$(kubectl -n "$K8S_NS" get pods -o jsonpath='{.items[*].metadata.name}' | tr ' ' '\n' | grep -i conductor | head -n 1)"
  if [ -n "$COND_POD" ]; then
    kubectl -n "$K8S_NS" exec "$COND_POD" -- curl -sS http://127.0.0.1:13333/workers > "$OUT_DIR/k8s_logs/kv_conductor_workers_t1.json" 2>&1 || true
  fi
  for POD in $(kubectl -n "$K8S_NS" get pods -o jsonpath='{.items[*].metadata.name}'); do
    echo "  -> 拉取 Pod 全容器日志：$POD"
    kubectl -n "$K8S_NS" logs "$POD" --all-containers=true > "$OUT_DIR/k8s_logs/${POD}.log" 2>&1 || true
  done
elif [ "$DEPLOY_MODE" = "direct" ] && [ -n "$DIRECT_LOG_DIR" ] && [ -d "$DIRECT_LOG_DIR" ]; then
  mkdir -p "$OUT_DIR/direct_logs"
  cp -a "$DIRECT_LOG_DIR"/*.log "$OUT_DIR/direct_logs/" 2>/dev/null || true
fi

# 7) 一键打包为单文件排查证据包 .tar.gz 并打印验收摘要
echo "[6/6] 打包完整排查证据归档..."
TAR_ARCHIVE="${OUT_DIR}.tar.gz"
tar -C "$(dirname "$OUT_DIR")" -czf "$TAR_ARCHIVE" "$(basename "$OUT_DIR")"

echo "========================================================================"
echo " 实验完成摘要（EXIT_CODE=$BENCH_RC）"
echo "========================================================================"
cat "$OUT_DIR/bench_timing.txt"
echo "--- AISBench 关键指标速览 ---"
find "$OUT_DIR/aisbench_out" -name "agentx_summary.csv" -exec grep -E "^(Time to First Token|Inter Token Latency|Request Latency|Time to Second Token|Total Token Throughput|Request Count|Request Error Rate)" {} + 2>/dev/null || true
echo "--- 完整排障打包文件（可直接回传分析） ---"
ls -lh "$TAR_ARCHIVE"
exit "$BENCH_RC"
