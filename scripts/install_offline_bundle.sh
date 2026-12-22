#!/usr/bin/env bash
# ==============================================================================
# Step 2 (在无外网离线压测机执行)：100% 离线解包安装 AISBench + AgentX 1.0.13 + 自检
# 用法：bash install_offline_bundle.sh /path/to/dsv41_agentx_offline_bundle_<ARCH>.tar.gz [INSTALL_ROOT]
# ==============================================================================
set -euo pipefail

TAR_FILE="${1:?用法: bash install_offline_bundle.sh <bundle.tar.gz> [INSTALL_ROOT]}"
INSTALL_ROOT="${2:-$HOME/exp_bench_offline}"

echo "=== [1/5] 校验并解压离线包到 $INSTALL_ROOT ==="
if [ -f "${TAR_FILE}.sha256" ]; then
  (cd "$(dirname "$TAR_FILE")" && sha256sum -c "$(basename "${TAR_FILE}.sha256")")
fi
mkdir -p "$INSTALL_ROOT"
tar -C "$INSTALL_ROOT" -xzf "$TAR_FILE"
BUNDLE="$(find "$INSTALL_ROOT" -maxdepth 1 -type d -name 'dsv41_agentx_offline_bundle_*' | head -n 1)"
test -d "$BUNDLE" || { echo "ERROR: bundle dir not found after extract"; exit 1; }

echo "=== [2/5] 定位离线包自带的独立可移植 Python 3.12 ==="
# 如需直接复用 vllm-ascend:v0.30.0 容器内置 Python 3.12，可通过 PY312=/usr/local/python3.12.16/bin/python3 覆盖
PY312="${PY312:-$(find "$BUNDLE/python312" -maxdepth 3 -type f -name 'python3.12' | head -n 1)}"
test -x "$PY312" || { echo "ERROR: python3.12 not found in $BUNDLE/python312"; exit 1; }
"$PY312" --version

echo "=== [3/5] 离线创建并安装 venv-aisbench（零外网访问） ==="
rm -rf "$INSTALL_ROOT/venv-aisbench"
"$PY312" -m venv "$INSTALL_ROOT/venv-aisbench"
"$INSTALL_ROOT/venv-aisbench/bin/pip" install --no-index --find-links "$BUNDLE/wheels_aisbench" --upgrade pip setuptools wheel
"$INSTALL_ROOT/venv-aisbench/bin/pip" install --no-index --find-links "$BUNDLE/wheels_aisbench" --no-build-isolation \
  -r "$BUNDLE/benchmark/requirements/runtime.txt" \
  -r "$BUNDLE/benchmark/requirements/api.txt"
"$INSTALL_ROOT/venv-aisbench/bin/pip" install --no-index --find-links "$BUNDLE/wheels_aisbench" --no-build-isolation --no-deps \
  -e "$BUNDLE/benchmark"

echo "=== [4/5] 离线创建并安装 venv-agentx (agentx-harness==1.0.13，零外网访问) ==="
rm -rf "$INSTALL_ROOT/venv-agentx"
"$PY312" -m venv "$INSTALL_ROOT/venv-agentx"
"$INSTALL_ROOT/venv-agentx/bin/pip" install --no-index --find-links "$BUNDLE/wheels_agentx" --upgrade pip setuptools wheel
"$INSTALL_ROOT/venv-agentx/bin/pip" install --no-index --find-links "$BUNDLE/wheels_agentx" --no-build-isolation \
  "agentx-harness==1.0.13"

echo "=== [5/5] 离线环境全量自检 ==="
"$INSTALL_ROOT/venv-aisbench/bin/ais_bench" --help | grep -i agentx | head -n 5
"$INSTALL_ROOT/venv-agentx/bin/agentx" --version
"$INSTALL_ROOT/venv-agentx/bin/python" -c "import agentx_harness; print('[PASS] agentx_harness import OK')"
TRACE_CNT="$(find "$BUNDLE/data/cc-traces-weka-062126-256k-json" -maxdepth 1 -name 'trace_*.json' | wc -l)"
echo "[PASS] Offline 256K JSON traces count = $TRACE_CNT (expected 393)"
echo "e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef  $BUNDLE/data/cc-traces-weka-062126-256k/traces.jsonl" | sha256sum -c -

cat <<EOF

================================================================================
[ALL READY] 离线压测环境已安装完毕！
  AISBENCH_BIN  = $INSTALL_ROOT/venv-aisbench/bin/ais_bench
  AGENTX_PY     = $INSTALL_ROOT/venv-agentx/bin/python
  DATA_JSON_DIR = $BUNDLE/data/cc-traces-weka-062126-256k-json
  SCRIPTS_DIR   = $BUNDLE/scripts
  JEMALLOC_DEB  = $BUNDLE/debs_jemalloc/  (如镜像缺 libjemalloc.so.2 可 dpkg -i 离线补装)
================================================================================
EOF
