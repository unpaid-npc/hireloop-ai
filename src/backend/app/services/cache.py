from __future__ import annotations

import json
import time
from typing import Any

from redis import asyncio as redis_asyncio
from redis.exceptions import RedisError

from app.core.config import get_settings


class CacheService:
    """Dual-mode cache & sliding-window rate limiter (Redis async or in-memory TTL)."""

    def __init__(self, redis_url: str | None = None) -> None:
        raw_url = redis_url if redis_url is not None else get_settings().redis_url
        self._redis_url = raw_url.strip()
        self._use_redis = self._redis_url.lower().startswith(("redis://", "rediss://"))
        self._redis: redis_asyncio.Redis | None = (
            redis_asyncio.from_url(
                self._redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=2.0,
                socket_timeout=2.0,
            )
            if self._use_redis
            else None
        )
        self._memory_store: dict[str, tuple[float, str]] = {}
        self._memory_rate_limits: dict[str, list[float]] = {}

    async def ping(self) -> bool:
        """Return True only when a network Redis instance responds to PING."""
        if not self._use_redis or self._redis is None:
            return False
        try:
            return bool(await self._redis.ping())
        except (RedisError, OSError, TimeoutError):
            return False

    def _get_memory_raw(self, key: str) -> str | None:
        entry = self._memory_store.get(key)
        if entry is None:
            return None
        expires_at, raw = entry
        if expires_at <= time.monotonic():
            self._memory_store.pop(key, None)
            return None
        return raw

    def _set_memory_raw(self, key: str, raw: str, ttl_seconds: int) -> None:
        self._memory_store[key] = (time.monotonic() + max(1, ttl_seconds), raw)

    async def get_json(self, key: str) -> dict[str, Any] | None:
        raw: str | None = None
        if self._use_redis and self._redis is not None:
            try:
                raw = await self._redis.get(key)
            except (RedisError, OSError, TimeoutError):
                raw = self._get_memory_raw(key)
        else:
            raw = self._get_memory_raw(key)

        if not raw:
            return None
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            return None
        return parsed if isinstance(parsed, dict) else None

    async def set_json(
        self,
        key: str,
        value: dict[str, Any],
        ttl_seconds: int = 3600,
    ) -> None:
        serialized = json.dumps(value)
        if self._use_redis and self._redis is not None:
            try:
                await self._redis.set(key, serialized, ex=max(1, ttl_seconds))
                return
            except (RedisError, OSError, TimeoutError):
                pass
        self._set_memory_raw(key, serialized, ttl_seconds)

    async def check_rate_limit(
        self,
        scope_key: str,
        max_requests: int,
        window_seconds: int = 60,
    ) -> tuple[bool, int]:
        """Return (allowed, remaining) for the given scope_key within window_seconds."""
        limit = max(1, max_requests)
        window = max(1, window_seconds)
        redis_key = f"rl:{scope_key}"

        if self._use_redis and self._redis is not None:
            try:
                count = int(await self._redis.incr(redis_key))
                if count == 1:
                    await self._redis.expire(redis_key, window)
                allowed = count <= limit
                remaining = max(0, limit - count)
                return allowed, remaining
            except (RedisError, OSError, TimeoutError):
                pass

        now = time.monotonic()
        cutoff = now - window
        timestamps = [
            ts for ts in self._memory_rate_limits.get(scope_key, []) if ts > cutoff
        ]
        if len(timestamps) >= limit:
            self._memory_rate_limits[scope_key] = timestamps
            return False, 0

        timestamps.append(now)
        self._memory_rate_limits[scope_key] = timestamps
        return True, max(0, limit - len(timestamps))

    async def close(self) -> None:
        if self._redis is not None:
            try:
                await self._redis.aclose()
            except (RedisError, OSError):
                pass
            self._redis = None
        self._memory_store.clear()
        self._memory_rate_limits.clear()


_cached_redis_url: str | None = None
_cached_service: CacheService | None = None


def get_cache_service() -> CacheService:
    global _cached_redis_url, _cached_service

    target_url = get_settings().redis_url.strip()
    if _cached_service is None or _cached_redis_url != target_url:
        _cached_redis_url = target_url
        _cached_service = CacheService(redis_url=target_url)
    return _cached_service


async def reset_cache_service() -> None:
    global _cached_redis_url, _cached_service

    if _cached_service is not None:
        await _cached_service.close()
    _cached_redis_url = None
    _cached_service = None
