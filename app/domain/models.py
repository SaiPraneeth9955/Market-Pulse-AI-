from datetime import datetime, timezone
from typing import List
from uuid import uuid4

from pydantic import BaseModel, Field, HttpUrl


class AnalyzeRequest(BaseModel):
    product_url: HttpUrl


class ProductData(BaseModel):
    product_name: str = Field(..., min_length=1)
    price: float = Field(..., ge=0)
    features: List[str] = Field(default_factory=list)
    source_url: str


class ProductSnapshotMemento(BaseModel):
    snapshot_id: str = Field(default_factory=lambda: str(uuid4()))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    state: ProductData


class AnalyzeResponse(BaseModel):
    product: str
    price_trend: str
    feature_changes: str
    insights: str
    recommendations: str
    alerts: str
    timeline_points: int


class HistoryResponse(BaseModel):
    product_url: str
    snapshots: List[ProductSnapshotMemento]
