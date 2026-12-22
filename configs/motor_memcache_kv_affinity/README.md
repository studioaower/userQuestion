# 配置套 2：MindIE-Motor + MemCache 池化 + 纯 HBM KV 亲和（`motor_memcache_kv_affinity`）

与配置套 1（[`motor_memcache/`](../motor_memcache/)）保持**严格单变量对照**：`env.json` 与 `mmc-local-inprocess.conf` 字节级 100% 一致；`user_config.json` **仅新增/变更以下 4 项纯 HBM KV 亲和字段**，绝不夹带显存利用率、批大小、拓扑或并发参数改动：

1. `motor_coordinator_config.scheduler_config.prefill_scheduler_type`：`"load_balance"` → `"kv_cache_affinity"`
2. `motor_coordinator_config.scheduler_config.kv_affinity`：新增 `{"mode": "unified", "load_weight": 0.3, "hit_rate_threshold": 0.05}`
3. `motor_engine_prefill_config.engine_config.kv-events-config`：新增 `{"publisher": "zmq", "enable_kv_cache_events": true, "endpoint": "tcp://*:5557", "replay_endpoint": "tcp://*:6557", "topic": "kv-events"}`
4. `kv_conductor_config`：新增 `{"block_size": 128, "http_server_port": 13333}`（不额外开启老版本可能引起锁抖动的 `re_register_interval_sec`）

## 压测前必检
- 进入 Prefill Pod 检查 `ss -tlnp | grep 555`，确认各 DP Rank 连续监听在 `5557 + dp_rank`。
- 进入 `kv-conductor` Pod 请求 `curl -s http://127.0.0.1:13333/workers`，确认已注册 Prefill Worker 数等于 `DP=2`。
