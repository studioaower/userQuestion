#!/usr/bin/env bash
# ==============================================================================
# DeepSeek-V4.1-Flash 256K AgentX 客户环境一键体检 + 缺啥补啥诊断脚本
# 用途：在跑实验一 / 二 / 三之前执行一次，逐项核查压测栈、256K 数据集、Tokenizer、
#       K8s / 直拉推理服务、libjemalloc2 与 MemCache 池容量，并针对缺失项给出精确补齐命令。
# 支持参数：
#   --fix   仅对本地无害项执行自动补齐（如把已有 traces.jsonl 无损拆成 393 个 .json）
# 常用环境变量（按需覆盖）：
#   DEPLOY_MODE=motor|direct   K8S_NS=mindie-motor
#   DATA_JSON_DIR=/path/to/cc-traces-weka-062126-256k-json
#   DATA_JSONL=/path/to/traces.jsonl
#   MODEL_DIR=/data01/huawei_tmp/DeepSeek-V4.1-Flash-1017-w8a8
#   AISBENCH_BIN=/path/to/ais_bench   AGENTX_PY=/path/to/venv-agentx/bin/python
#   TARGET_URL=http://<IP>:<PORT>     P0_METRICS_URL=...  P1_METRICS_URL=...
# ==============================================================================
set -uo pipefail

AUTO_FIX=0
for arg in "$@"; do
  case "$arg" in
    --fix) AUTO_FIX=1 ;;
    -h|--help)
      sed -n '2,16p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_MODE="${DEPLOY_MODE:-motor}"
K8S_NS="${K8S_NS:-mindie-motor}"
INSTALL_ROOT="${INSTALL_ROOT:-$HOME/exp_bench_offline}"
AISBENCH_BIN="${AISBENCH_BIN:-}"
AGENTX_PY="${AGENTX_PY:-}"
DATA_JSON_DIR="${DATA_JSON_DIR:-}"
DATA_JSONL="${DATA_JSONL:-}"
MODEL_DIR="${MODEL_DIR:-/data01/huawei_tmp/DeepSeek-V4.1-Flash-1017-w8a8}"
TARGET_URL="${TARGET_URL:-}"
P0_METRICS_URL="${P0_METRICS_URL:-}"
P1_METRICS_URL="${P1_METRICS_URL:-}"
METASERVICE_URL="${METASERVICE_URL:-}"

PASS_CNT=0
WARN_CNT=0
FAIL_CNT=0
REMEDIATIONS=()

ok()   { PASS_CNT=$((PASS_CNT + 1)); echo "[PASS] $*"; }
warn() { WARN_CNT=$((WARN_CNT + 1)); echo "[WARN] $*"; }
fail() { FAIL_CNT=$((FAIL_CNT + 1)); echo "[FAIL] $*"; }
add_fix() { REMEDIATIONS+=("$1"); }

echo "========================================================================"
echo " DeepSeek-V4.1-Flash 256K 压测环境一键体检 (DEPLOY_MODE=$DEPLOY_MODE, AUTO_FIX=$AUTO_FIX)"
echo "========================================================================"

# ------------------------------------------------------------------------------
# 1. 基础系统工具与代理检查
# ------------------------------------------------------------------------------
echo ""
echo "--- [1/6] 基础系统工具与网络代理 ---"
ARCH="$(uname -m)"
echo "  CPU 架构: $ARCH | 内核: $(uname -r)"
for cmd in bash python3 curl tar; do
  if command -v "$cmd" >/dev/null 2>&1; then
    ok "基础命令 $cmd 可用 ($(command -v "$cmd"))"
  else
    fail "缺少基础命令: $cmd"
    add_fix "【缺基础工具 $cmd】请在压测机安装 $cmd（如 apt-get install -y $cmd 或在已装容器内运行）。"
  fi
done

if [ -n "${http_proxy:-}${https_proxy:-}${HTTP_PROXY:-}${HTTPS_PROXY:-}" ]; then
  warn "检测到环境变量配置了代理 (http_proxy/https_proxy)，可能误拦截 K8s Service 或内网 IP！"
  add_fix "【代理拦截风险】压测前务必执行：unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY ftp_proxy FTP_PROXY（run_exp_and_collect.sh 已内置自动清理）。"
else
  ok "未检测到干扰内网通信的 http_proxy / https_proxy"
fi

# ------------------------------------------------------------------------------
# 2. AISBench 与 agentx-harness==1.0.13 检查
# ------------------------------------------------------------------------------
echo ""
echo "--- [2/6] AISBench 与 agentx-harness==1.0.13 ---"
if [ -z "$AISBENCH_BIN" ]; then
  if command -v ais_bench >/dev/null 2>&1; then
    AISBENCH_BIN="$(command -v ais_bench)"
  elif [ -x "$INSTALL_ROOT/venv-aisbench/bin/ais_bench" ]; then
    AISBENCH_BIN="$INSTALL_ROOT/venv-aisbench/bin/ais_bench"
  fi
fi

if [ -n "$AISBENCH_BIN" ] && [ -x "$AISBENCH_BIN" ]; then
  if "$AISBENCH_BIN" --help 2>&1 | grep -qi "agentx"; then
    ok "AISBench 可用且支持 --mode agentx_raw ($AISBENCH_BIN)"
  else
    fail "找到 $AISBENCH_BIN，但 --help 中不包含 agentx_raw（版本偏旧，仅支持旧版 GSM8K/GPQA）"
    add_fix "【AISBench 版本偏旧】需升级到支持 --mode agentx_raw 的 AISBench/benchmark (master / 3.1.0+)；无外网环境可按交付页第五章 Step 1/2 离线补装 venv-aisbench。"
  fi
else
  fail "未找到可执行 ais_bench"
  add_fix "【未找到 ais_bench】若已装在虚拟环境中，请在执行命令前传入 AISBENCH_BIN=/path/to/ais_bench；若尚未安装，按交付页第五章 Step 1/2 离线安装。"
fi

# 探测 agentx-harness Python
if [ -z "$AGENTX_PY" ]; then
  if [ -x "$INSTALL_ROOT/venv-agentx/bin/python" ]; then
    AGENTX_PY="$INSTALL_ROOT/venv-agentx/bin/python"
  elif command -v agentx >/dev/null 2>&1; then
    SHEBANG_PY="$(head -n 1 "$(command -v agentx)" | sed -n 's/^#!//p' | awk '{print $1}')"
    [ -n "$SHEBANG_PY" ] && [ -x "$SHEBANG_PY" ] && AGENTX_PY="$SHEBANG_PY"
  fi
  if [ -z "$AGENTX_PY" ] && command -v python3 >/dev/null 2>&1; then
    if python3 -c "import importlib.metadata as m; m.version('agentx-harness')" >/dev/null 2>&1; then
      AGENTX_PY="$(command -v python3)"
    fi
  fi
fi

if [ -n "$AGENTX_PY" ] && [ -x "$AGENTX_PY" ]; then
  AX_VER="$("$AGENTX_PY" -c "import importlib.metadata as m; print(m.version('agentx-harness'))" 2>/dev/null || true)"
  AX_PYVER="$("$AGENTX_PY" -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')" 2>/dev/null || true)"
  if [ "$AX_VER" = "1.0.13" ]; then
    ok "agentx-harness==$AX_VER 就绪 ($AGENTX_PY, Python $AX_PYVER)"
  elif [ -n "$AX_VER" ]; then
    warn "检测到 agentx-harness==$AX_VER ($AGENTX_PY, Python $AX_PYVER)，基线锁定版本为 1.0.13"
    add_fix "【agentx-harness 版本差异】建议对齐 agentx-harness==1.0.13（独立 Python 3.11-3.13 venv），确保统计口径与 4 机 32 卡基线一致。"
  else
    fail "$AGENTX_PY 中未安装 agentx-harness"
    add_fix "【缺 agentx-harness==1.0.13】注意 AISBench 锁 Pillow==11.2.1，与 agentx-harness 要求的 pillow~=12.3.0 冲突，必须装在独立 Python 3.11-3.13 venv 中，并通过 AGENTX_PY=/path/to/venv-agentx/bin/python 传入。"
  fi
else
  fail "未检测到装有 agentx-harness 的 Python 环境"
  add_fix "【缺 agentx-harness==1.0.13】请准备独立 Python 3.11-3.13 虚拟环境离线安装 agentx-harness==1.0.13（切勿直接 pip install 到 AISBench 同一个 venv，避免 Pillow 冲突），运行时传入 AGENTX_PY=/path/to/venv-agentx/bin/python。"
fi

# ------------------------------------------------------------------------------
# 3. 公开 256K 轨迹数据集检查（支持 --fix 自动把 traces.jsonl 拆成 393 个 .json）
# ------------------------------------------------------------------------------
echo ""
echo "--- [3/6] 256K 公开轨迹数据集（393 条单文件 .json 防 pyarrow 10MiB 溢出） ---"
if [ -z "$DATA_JSON_DIR" ]; then
  for cand in \
    "$PWD/cc-traces-weka-062126-256k-json" \
    "$SCRIPT_DIR/cc-traces-weka-062126-256k-json" \
    "$PWD/cc-traces-weka-062126-256k-offline/cc-traces-weka-062126-256k-json" \
    "$INSTALL_ROOT"/dsv41_agentx_offline_bundle_*/data/cc-traces-weka-062126-256k-json; do
    if [ -d "$cand" ]; then
      DATA_JSON_DIR="$cand"
      break
    fi
  done
fi

if [ -z "$DATA_JSONL" ]; then
  for cand in \
    "$PWD/cc-traces-weka-062126-256k/traces.jsonl" \
    "$PWD/traces.jsonl" \
    "$PWD/cc-traces-weka-062126-256k-offline/cc-traces-weka-062126-256k/traces.jsonl"; do
    if [ -f "$cand" ]; then
      DATA_JSONL="$cand"
      break
    fi
  done
fi

JSON_CNT=0
if [ -n "$DATA_JSON_DIR" ] && [ -d "$DATA_JSON_DIR" ]; then
  JSON_CNT="$(find "$DATA_JSON_DIR" -maxdepth 1 -name '*.json' 2>/dev/null | wc -l | tr -d ' ')"
fi

if [ "$JSON_CNT" -eq 393 ]; then
  ok "已拆分 256K 单文件 JSON 目录就绪：$DATA_JSON_DIR（共 393 个 .json）"
elif [ -n "$DATA_JSONL" ] && [ -f "$DATA_JSONL" ]; then
  EXPECTED_SHA="e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef"
  ACTUAL_SHA="$( (sha256sum "$DATA_JSONL" 2>/dev/null || shasum -a 256 "$DATA_JSONL") | awk '{print $1}' )"
  if [ "$ACTUAL_SHA" = "$EXPECTED_SHA" ]; then
    ok "找到原始 traces.jsonl 且官方 SHA-256 校验通过：$DATA_JSONL"
  else
    warn "找到 $DATA_JSONL 但 SHA-256 ($ACTUAL_SHA) 与官方 256K 版本 ($EXPECTED_SHA) 不一致"
  fi
  JSONL_PARENT="$(cd "$(dirname "$DATA_JSONL")" && pwd)"
  if [ "$(basename "$JSONL_PARENT")" = "cc-traces-weka-062126-256k" ]; then
    DEFAULT_SPLIT="$(dirname "$JSONL_PARENT")/cc-traces-weka-062126-256k-json"
  else
    DEFAULT_SPLIT="$JSONL_PARENT/cc-traces-weka-062126-256k-json"
  fi
  TARGET_SPLIT="${DATA_JSON_DIR:-$DEFAULT_SPLIT}"
  if [ "$AUTO_FIX" -eq 1 ]; then
    echo "  [AUTO-FIX] 正在把 $DATA_JSONL 无损拆分为 393 个 .json 至 $TARGET_SPLIT ..."
    rm -rf "$TARGET_SPLIT" && mkdir -p "$TARGET_SPLIT"
    python3 - "$DATA_JSONL" "$TARGET_SPLIT" <<'PY'
import pathlib, sys
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
n = 0
for i, line in enumerate(src.open("r", encoding="utf-8")):
    if line.strip():
        (dst / f"trace_{i:04d}.json").write_text(line, encoding="utf-8")
        n += 1
print(f"  [AUTO-FIX DONE] 已拆出 {n} 条轨迹至 {dst}")
PY
    DATA_JSON_DIR="$(cd "$TARGET_SPLIT" && pwd)"
    JSON_CNT="$(find "$DATA_JSON_DIR" -maxdepth 1 -name '*.json' | wc -l | tr -d ' ')"
    [ "$JSON_CNT" -eq 393 ] && ok "自动补拆完成：$DATA_JSON_DIR（393 个 .json）" || warn "拆出 $JSON_CNT 个 .json（基线为 393）"
  else
    fail "尚未将 traces.jsonl 拆分为 393 个单文件 .json（直接传 traces.jsonl 会触发 pyarrow 10MiB 溢出）"
    add_fix "【需拆分 traces.jsonl】直接重跑：DATA_JSONL=$DATA_JSONL bash check_env.sh --fix（自动原地无损拆成 393 个 .json）。"
  fi
else
  fail "未找到 256K 数据集（既未检测到 393 个 .json 目录，也未检测到 traces.jsonl）"
  add_fix "【指定数据集路径】若数据集在其他目录，请传入 DATA_JSON_DIR=/你的路径/cc-traces-weka-062126-256k-json（或传 DATA_JSONL=/你的路径/traces.jsonl 加 --fix 自动拆分）。"
fi

# ------------------------------------------------------------------------------
# 4. 本地 Tokenizer / 权重目录检查
# ------------------------------------------------------------------------------
echo ""
echo "--- [4/6] 本地模型权重 / Tokenizer 目录 ---"
if [ -d "$MODEL_DIR" ] && [ -f "$MODEL_DIR/tokenizer_config.json" ] && [ -f "$MODEL_DIR/config.json" ]; then
  ok "模型 Tokenizer 目录可用：$MODEL_DIR"
else
  fail "模型目录 $MODEL_DIR 不存在或缺少 tokenizer_config.json / config.json"
  add_fix "【指定权重/Tokenizer路径】AgentX 离线运行需本地读取分词器，请传入实际权重路径：MODEL_DIR=/实际路径/DeepSeek-V4.1-Flash-1017-w8a8（无需拷全量 safetensors，有 config + tokenizer 文件即可）。"
fi

# ------------------------------------------------------------------------------
# 5. 本包脚本可执行权限与配套文件检查
# ------------------------------------------------------------------------------
echo ""
echo "--- [5/6] 配套压测采集脚本检查 ---"
for f in run_exp_and_collect.sh sample_prefill_cache_hit.py; do
  if [ -f "$SCRIPT_DIR/$f" ]; then
    if [ "$AUTO_FIX" -eq 1 ] && [ ! -x "$SCRIPT_DIR/$f" ]; then
      chmod +x "$SCRIPT_DIR/$f"
    fi
    ok "配套脚本就绪：$SCRIPT_DIR/$f"
  else
    fail "缺少配套脚本：$SCRIPT_DIR/$f"
    add_fix "【缺配套脚本 $f】请确认已完整解压 dsv41-exp-scripts-kit.tar.gz 且未移动单个文件。"
  fi
done

# ------------------------------------------------------------------------------
# 6. 推理服务态检查（K8s Motor 或 Docker 直拉）
# ------------------------------------------------------------------------------
echo ""
echo "--- [6/6] 推理服务、libjemalloc2、ZMQ 与 MemCache 池状态 ---"
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY ftp_proxy FTP_PROXY

if [ "$DEPLOY_MODE" = "motor" ]; then
  if command -v kubectl >/dev/null 2>&1; then
    PODS_RAW="$(kubectl -n "$K8S_NS" get pods -o wide 2>&1 || true)"
    if echo "$PODS_RAW" | grep -qiE "No resources found|not found|Unable to connect|refused"; then
      warn "当前 kubectl 在命名空间 '$K8S_NS' 未发现运行中的 Motor Pod（若尚未部署完或命名空间不同，请传 K8S_NS=<实际NS>）"
      add_fix "【检查 K8s 命名空间】确认 Motor 部署所在命名空间并传入 K8S_NS=<实际NS>；若服务尚未拉起，先用 configs/ 下对应配置部署后再复检。"
    else
      ok "kubectl 连接正常，命名空间 '$K8S_NS' 检测到 Pod"
      echo "$PODS_RAW" | awk 'NR==1 || /coordinator|conductor|prefill|decode|kv-store|controller/ {print "    " $0}'

      # 检查 coordinator 1/1 vs 2/2 与 kv-conductor
      COORD_LINE="$(echo "$PODS_RAW" | grep -i coordinator | head -n 1 || true)"
      COND_POD="$(kubectl -n "$K8S_NS" get pods -o jsonpath='{.items[*].metadata.name}' 2>/dev/null | tr ' ' '\n' | grep -i conductor | head -n 1 || true)"
      if [ -n "$COND_POD" ]; then
        if echo "$COORD_LINE" | grep -q "2/2"; then
          ok "检测到实验三（KV 亲和）形态：coordinator 2/2（含 vllm-render）+ $COND_POD"
        else
          fail "检测到 $COND_POD，但 coordinator 不是 2/2（缺少 vllm-render 边车或未就绪）"
          add_fix "【Coordinator 边车异常】检查 kubectl -n $K8S_NS describe pod vllm-coordinator-0，确认套 2 配置已生效且 vllm-render 正常启动。"
        fi
        W_JSON="$(kubectl -n "$K8S_NS" exec "$COND_POD" -- curl -sS --max-time 5 http://127.0.0.1:13333/workers 2>/dev/null || true)"
        if echo "$W_JSON" | grep -q '"worker_count"'; then
          ok "kv-conductor /workers 可达：$W_JSON"
        else
          warn "kv-conductor :13333/workers 暂未返回 worker_count（若模型仍在冷加载中属正常，加载完再复查）"
        fi
      else
        ok "当前为实验二（纯 MemCache 池化，不含 kv-conductor）7 Pod 形态"
      fi

      # 检查 Prefill Pod 内 libjemalloc2 与 LD_PRELOAD / MOTOR_ENABLE_IPC_HOST
      P_POD="$(kubectl -n "$K8S_NS" get pods -o jsonpath='{.items[*].metadata.name}' 2>/dev/null | tr ' ' '\n' | grep -i prefill | head -n 1 || true)"
      if [ -n "$P_POD" ]; then
        JEM_OUT="$(kubectl -n "$K8S_NS" exec "$P_POD" -- bash -c 'test -f /usr/lib/aarch64-linux-gnu/libjemalloc.so.2 && echo HAS_SO || echo NO_SO; echo "LD_PRELOAD=${LD_PRELOAD:-}"; echo "IPC=${MOTOR_ENABLE_IPC_HOST:-}"' 2>/dev/null || true)"
        if echo "$JEM_OUT" | grep -q "HAS_SO"; then
          ok "Prefill Pod ($P_POD) 镜像内已存在 /usr/lib/aarch64-linux-gnu/libjemalloc.so.2"
        else
          fail "Prefill Pod ($P_POD) 镜像内缺少 /usr/lib/aarch64-linux-gnu/libjemalloc.so.2（会导致 LD_PRELOAD 失效引发劣化！）"
          add_fix "【补装 libjemalloc2】在 Motor 镜像中离线 dpkg -i libjemalloc2_*.deb 补一层薄镜像（详见交付页第五章 5.1 折叠命令），再重拉 Pod。"
        fi
        if echo "$JEM_OUT" | grep -q "LD_PRELOAD=.*libjemalloc"; then
          ok "Prefill Pod LD_PRELOAD 已正确注入"
        else
          fail "Prefill Pod 未注入 LD_PRELOAD=libjemalloc.so.2"
          add_fix "【对齐 env.json】请使用本包 configs/*/env.json（含 P/D 双端 LD_PRELOAD 与 MOTOR_ENABLE_IPC_HOST=1）。"
        fi
      fi

      # 检查 MetaService DRAM 容量（期望 384 GiB）
      KVS_IP="$(kubectl -n "$K8S_NS" get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.podIP}{"\n"}{end}' 2>/dev/null | grep -i kv-store | head -n 1 | awk '{print $2}' || true)"
      if [ -n "$KVS_IP" ]; then
        DRAM_LINE="$(curl -sS --max-time 5 "http://${KVS_IP}:50090/metrics" 2>/dev/null | grep 'memcache_total_capacity_bytes{medium="dram"}' | head -n 1 || true)"
        if [ -n "$DRAM_LINE" ]; then
          DRAM_BYTES="$(echo "$DRAM_LINE" | awk '{print $NF}')"
          DRAM_GIB="$(python3 -c "print(round(float('$DRAM_BYTES')/1073741824, 1))" 2>/dev/null || echo "?")"
          if python3 -c "exit(0 if 300 <= float('$DRAM_BYTES')/1073741824 <= 450 else 1)" 2>/dev/null; then
            ok "MemCache DRAM 池容量正常：${DRAM_GIB} GiB（基线 32×12 GiB = 384 GiB）"
          else
            warn "MemCache DRAM 池容量为 ${DRAM_GIB} GiB（基线预期 384 GiB；若高达 ~3200 GiB 请核对 mmc-local-inprocess.conf 中 dram.size 是否误设为 100GB）"
            add_fix "【核对 MemCache dram.size】确保 mmc-local-inprocess.conf 使用 dram.size=12GB 且覆盖到了 deployer 模板目录。"
          fi
        else
          warn "MetaService http://${KVS_IP}:50090/metrics 暂未查到 DRAM 容量指标（若引擎仍在冷加载中可稍后复查）"
        fi
      fi
    fi
  else
    warn "当前机器未安装 kubectl（若在独立压测机上跑，请在执行 run_exp_and_collect.sh 时显式传入 TARGET_URL / P0_METRICS_URL / P1_METRICS_URL / METASERVICE_URL）"
  fi
fi

# 可选端点连通性探测
if [ -n "$TARGET_URL" ]; then
  if curl -sS --max-time 5 "${TARGET_URL%/}/v1/models" >/dev/null 2>&1; then
    ok "推理入口可达：${TARGET_URL%/}/v1/models"
  else
    fail "推理入口不可达：${TARGET_URL%/}/v1/models"
    add_fix "【推理入口不通】确认服务已完成冷加载且端口/防火墙放通：curl -sS ${TARGET_URL%/}/v1/models。"
  fi
fi
for lbl_url in "P0:$P0_METRICS_URL" "P1:$P1_METRICS_URL"; do
  lbl="${lbl_url%%:*}"
  u="${lbl_url#*:}"
  if [ -n "$u" ]; then
    if curl -sS --max-time 5 "${u%/}/metrics" 2>/dev/null | grep -q "vllm:prefix_cache_queries_total"; then
      ok "$lbl /metrics 可达且含前缀缓存计数器 (${u%/}/metrics)"
    else
      warn "$lbl /metrics 暂不可达或未暴露 vllm:prefix_cache_queries_total (${u%/}/metrics)"
    fi
  fi
done

# ------------------------------------------------------------------------------
# 7. 总结与「缺啥补啥」行动清单
# ------------------------------------------------------------------------------
echo ""
echo "========================================================================"
echo " 体检汇总：PASS=$PASS_CNT | WARN=$WARN_CNT | FAIL=$FAIL_CNT"
echo "========================================================================"
if [ "${#REMEDIATIONS[@]}" -gt 0 ]; then
  echo " 【缺啥补啥清单】请按以下提示逐项补齐后再开跑："
  idx=1
  for item in "${REMEDIATIONS[@]}"; do
    echo "  $idx. $item"
    idx=$((idx + 1))
  done
  echo ""
fi

if [ "$FAIL_CNT" -eq 0 ]; then
  echo "✅ 核心环境已全部就绪！可以直接执行 run_exp_and_collect.sh 开跑实验："
  echo "   AISBENCH_BIN=\"$AISBENCH_BIN\" AGENTX_PY=\"$AGENTX_PY\" DATA_JSON_DIR=\"$DATA_JSON_DIR\" MODEL_DIR=\"$MODEL_DIR\" bash $SCRIPT_DIR/run_exp_and_collect.sh"
  exit 0
else
  echo "⚠️  存在 $FAIL_CNT 项必补缺口，请先处理上方【缺啥补啥清单】后重跑 bash check_env.sh 复验。"
  exit 1
fi
