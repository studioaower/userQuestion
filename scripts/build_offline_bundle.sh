#!/usr/bin/env bash
# ==============================================================================
# Step 1 (在同 CPU 架构的有网准备机执行)：一键构建 100% 离线压测与采集大包
# 适用场景：目标客户集群完全无外网（Air-Gapped）
# 架构要求：准备机与离线压测机 CPU 架构需一致（例如同为 aarch64 或同为 x86_64）
# 产物：    ./dsv41_agentx_offline_bundle_<ARCH>.tar.gz（含 SHA256SUMS，约 0.9~1.2 GB）
# ==============================================================================
set -euo pipefail

ARCH="$(uname -m)"
WORK_DIR="${WORK_DIR:-$PWD/offline_build_${ARCH}}"
BUNDLE="${WORK_DIR}/dsv41_agentx_offline_bundle_${ARCH}"
PYPI_MIRROR="${PYPI_MIRROR:-https://repo.huaweicloud.com/repository/pypi/simple}"
HF_ENDPOINT="${HF_ENDPOINT:-https://hf-mirror.com}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== [1/7] 初始化离线包目录 ($BUNDLE, arch=$ARCH) ==="
rm -rf "$BUNDLE"
mkdir -p "$BUNDLE"/{python312,uv_bin,wheels_aisbench,wheels_agentx,debs_jemalloc,scripts,data/cc-traces-weka-062126-256k,data/cc-traces-weka-062126-256k-json}

echo "=== [2/7] 安装 uv 并拉取独立可移植 CPython 3.12（彻底屏蔽离线机宿主 Python 版本差异） ==="
if ! command -v uv >/dev/null 2>&1; then
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi
cp -a "$(command -v uv)" "$BUNDLE/uv_bin/uv"
uv python install 3.12 --install-dir "$BUNDLE/python312"
PY312="$(find "$BUNDLE/python312" -maxdepth 3 -type f -name 'python3.12' | head -n 1)"
test -x "$PY312" || { echo "ERROR: standalone python3.12 not found"; exit 1; }
"$PY312" --version

echo "=== [3/7] 克隆 AISBench/benchmark (master) 源码 ==="
git clone --depth 1 https://github.com/AISBench/benchmark.git "$BUNDLE/benchmark"
rm -rf "$BUNDLE/benchmark/.git"

echo "=== [4/7] 使用独立 Python 3.12 下载 AISBench 与 agentx-harness==1.0.13 全部离线 Wheel ==="
"$PY312" -m venv "$WORK_DIR/_tmp_dl_venv"
"$WORK_DIR/_tmp_dl_venv/bin/pip" install -q -U pip -i "$PYPI_MIRROR"

# 4A. AISBench 运行与本地可编辑安装所需的全部预编译 wheel（含 pip/setuptools/wheel，确保离线机零编译）
"$WORK_DIR/_tmp_dl_venv/bin/pip" wheel \
  -w "$BUNDLE/wheels_aisbench" \
  -i "$PYPI_MIRROR" \
  pip setuptools wheel \
  -r "$BUNDLE/benchmark/requirements/runtime.txt" \
  -r "$BUNDLE/benchmark/requirements/api.txt"

# 4B. agentx-harness==1.0.13 及全部传递依赖预编译 wheel
"$WORK_DIR/_tmp_dl_venv/bin/pip" wheel \
  -w "$BUNDLE/wheels_agentx" \
  -i "$PYPI_MIRROR" \
  pip setuptools wheel \
  "agentx-harness==1.0.13"

rm -rf "$WORK_DIR/_tmp_dl_venv"

echo "=== [5/7] 下载公开 256K 轨迹集、校验官方 SHA-256 并预先无损拆分为 393 个 .json 文件 ==="
TRACES="$BUNDLE/data/cc-traces-weka-062126-256k/traces.jsonl"
curl -L --fail --retry 5 \
  "${HF_ENDPOINT}/datasets/semianalysisai/cc-traces-weka-062126-256k/resolve/8fecd2fc56694469f758f0afbbb6335ad3043740/traces.jsonl" \
  -o "$TRACES"
echo "e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef  $TRACES" | sha256sum -c -

"$PY312" - "$TRACES" "$BUNDLE/data/cc-traces-weka-062126-256k-json" <<'PY'
import pathlib, sys
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
n = 0
for i, line in enumerate(src.open("r", encoding="utf-8")):
    if line.strip():
        (dst / f"trace_{i:04d}.json").write_text(line, encoding="utf-8")
        n += 1
assert n == 393, f"Expected 393 traces, got {n}"
print(f"[PASS] Split {n} JSON traces cleanly into {dst}")
PY

echo "=== [6/7] 打包 libjemalloc2 离线 .deb（若当前为 Ubuntu/Debian，用于离线容器补装 LD_PRELOAD） ==="
if command -v apt-get >/dev/null 2>&1; then
  (cd "$BUNDLE/debs_jemalloc" && apt-get download libjemalloc2) || echo "[WARN] apt-get download libjemalloc2 skipped"
fi

# 拷入配套离线安装、采样与一键落盘采集脚本
for f in install_offline_bundle.sh sample_prefill_cache_hit.py run_exp_and_collect.sh; do
  if [ -f "$SCRIPT_DIR/$f" ]; then
    cp -a "$SCRIPT_DIR/$f" "$BUNDLE/scripts/$f"
    chmod +x "$BUNDLE/scripts/$f"
  fi
done

echo "=== [7/7] 打包为单个离线压缩包并生成 SHA256SUMS ==="
TAR_OUT="${WORK_DIR}/dsv41_agentx_offline_bundle_${ARCH}.tar.gz"
tar -C "$WORK_DIR" -czf "$TAR_OUT" "$(basename "$BUNDLE")"
(cd "$WORK_DIR" && sha256sum "$(basename "$TAR_OUT")" > "$(basename "$TAR_OUT").sha256")
ls -lh "$TAR_OUT" "${TAR_OUT}.sha256"
echo "=== DONE! 请将以下两个文件拷贝至离线压测机 ==="
echo "  1) $TAR_OUT"
echo "  2) ${TAR_OUT}.sha256"
