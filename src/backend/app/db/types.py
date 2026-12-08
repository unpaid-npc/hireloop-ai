from __future__ import annotations

import json
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import JSON, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import Dialect
from sqlalchemy.types import TypeDecorator, TypeEngine

PortableJSON: TypeEngine[Any] = JSON().with_variant(JSONB(), "postgresql")


class EmbeddingVector(TypeDecorator[list[float] | None]):
    """Portable embedding column: pgvector Vector(dim) on PostgreSQL, JSON Text on SQLite."""

    impl = Text
    cache_ok = True
    comparator_factory = Vector.comparator_factory

    def __init__(self, dim: int = 1024) -> None:
        super().__init__()
        self.dim = dim

    def load_dialect_impl(self, dialect: Dialect) -> TypeEngine[Any]:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(Vector(self.dim))
        return dialect.type_descriptor(Text())

    def process_bind_param(
        self,
        value: list[float] | None,
        dialect: Dialect,
    ) -> Any:
        if value is None:
            return None
        vector = [float(item) for item in value]
        if dialect.name == "postgresql":
            return vector
        return json.dumps(vector)

    def process_result_value(
        self,
        value: Any,
        dialect: Dialect,
    ) -> list[float] | None:
        if value is None:
            return None
        if isinstance(value, str):
            parsed = json.loads(value)
            return [float(item) for item in parsed]
        return [float(item) for item in value]
