#!/usr/bin/env python3
"""Prefill 多 DP 节点 Prometheus /metrics 压测前后 (t0/t1) 真实 HBM 与 MemCache 命中率增量采样脚本。
剥离 Decode 端计数干扰，精确输出每台 Prefill 及集群总增量，同时落盘原始 /metrics 文本便于后续排查。

用法：
  1) 发压前采 t0：
     python3 sample_prefill_cache_hit.py snap <OUT_DIR> http://<P0_IP>:<P0_PORT> http://<P1_IP>:<P1_PORT>
  2) 压测后算增量：
     python3 sample_prefill_cache_hit.py diff <OUT_DIR> http://<P0_IP>:<P0_PORT> http://<P1_IP>:<P1_PORT>
"""
import json
import pathlib
import re
import sys
import urllib.request

KEYS = [
    "vllm:prefix_cache_hits_total",
    "vllm:prefix_cache_queries_total",
    "vllm:external_prefix_cache_hits_total",
    "vllm:external_prefix_cache_queries_total",
]


def scrape_all(endpoints, out_dir: pathlib.Path, tag: str):
    totals = {k: 0.0 for k in KEYS}
    per_ep = {}
    for idx, ep in enumerate(endpoints):
        url = ep.rstrip("/") + "/metrics"
        text = urllib.request.urlopen(url, timeout=15).read().decode("utf-8", errors="ignore")
        (out_dir / f"p{idx}_metrics_{tag}.txt").write_text(text, encoding="utf-8")
        cur = {k: 0.0 for k in KEYS}
        for line in text.splitlines():
            if line.startswith("#"):
                continue
            for k in KEYS:
                if line.startswith(k + "{") or line.startswith(k + " "):
                    m = re.search(r"([-+]?[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?)\s*$", line)
                    if m:
                        val = float(m.group(1))
                        cur[k] += val
                        totals[k] += val
        per_ep[ep] = cur
    return {"totals": totals, "per_ep": per_ep}


def main():
    if len(sys.argv) < 4 or sys.argv[1] not in ("snap", "diff"):
        print(__doc__)
        sys.exit(2)
    mode = sys.argv[1]
    out_dir = pathlib.Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    eps = sys.argv[3:]

    if mode == "snap":
        cur = scrape_all(eps, out_dir, "t0")
        (out_dir / "metrics_t0.json").write_text(json.dumps(cur, indent=2), encoding="utf-8")
        print("SNAP_T0:", json.dumps(cur["totals"]))
        return

    t0 = json.loads((out_dir / "metrics_t0.json").read_text(encoding="utf-8"))
    t1 = scrape_all(eps, out_dir, "t1")
    (out_dir / "metrics_t1.json").write_text(json.dumps(t1, indent=2), encoding="utf-8")

    t0t, t1t = t0["totals"], t1["totals"]
    dh = t1t["vllm:prefix_cache_hits_total"] - t0t["vllm:prefix_cache_hits_total"]
    dq = t1t["vllm:prefix_cache_queries_total"] - t0t["vllm:prefix_cache_queries_total"]
    eh = t1t["vllm:external_prefix_cache_hits_total"] - t0t["vllm:external_prefix_cache_hits_total"]
    eq = t1t["vllm:external_prefix_cache_queries_total"] - t0t["vllm:external_prefix_cache_queries_total"]

    lines = [
        f"Prefill HBM Hit Rate      = {dh / max(dq, 1.0) * 100:.2f}% (hits={dh:,.0f} / queries={dq:,.0f})",
        f"Prefill MemCache Hit Rate = {eh / max(eq, 1.0) * 100:.2f}% (hits={eh:,.0f} / queries={eq:,.0f})",
    ]
    for ep in eps:
        c0 = t0["per_ep"].get(ep, {k: 0.0 for k in KEYS})
        c1 = t1["per_ep"].get(ep, {k: 0.0 for k in KEYS})
        ph = c1["vllm:prefix_cache_hits_total"] - c0["vllm:prefix_cache_hits_total"]
        pq = c1["vllm:prefix_cache_queries_total"] - c0["vllm:prefix_cache_queries_total"]
        peh = c1["vllm:external_prefix_cache_hits_total"] - c0["vllm:external_prefix_cache_hits_total"]
        peq = c1["vllm:external_prefix_cache_queries_total"] - c0["vllm:external_prefix_cache_queries_total"]
        lines.append(
            f"  {ep}: HBM={ph / max(pq, 1.0) * 100:.2f}% ({ph:,.0f}/{pq:,.0f}) | "
            f"EXT={peh / max(peq, 1.0) * 100:.2f}% ({peh:,.0f}/{peq:,.0f})"
        )
    report = "\n".join(lines) + "\n"
    (out_dir / "metrics_delta.txt").write_text(report, encoding="utf-8")
    print(report, end="")


if __name__ == "__main__":
    main()
