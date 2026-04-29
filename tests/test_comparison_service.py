from datetime import datetime, timedelta, timezone

from app.domain.models import ProductData, ProductSnapshotMemento
from app.services.comparison_service import ComparisonService


def _snapshot(price: float, features: list[str], offset_days: int) -> ProductSnapshotMemento:
    return ProductSnapshotMemento(
        created_at=datetime.now(timezone.utc) + timedelta(days=offset_days),
        state=ProductData(
            product_name="Demo Phone",
            price=price,
            features=features,
            source_url="https://example.com/product",
        ),
    )


def test_trend_increasing_and_feature_change_and_alert() -> None:
    snapshots = [
        _snapshot(100.0, ["f1", "f2"], 0),
        _snapshot(125.0, ["f1", "f2", "f3"], 1),
    ]
    result = ComparisonService.analyze(snapshots)
    assert "increasing" in result.price_trend
    assert "f3" in result.feature_changes
    assert "Alert: Significant price increase" in result.alerts


def test_single_snapshot_returns_insufficient_history() -> None:
    snapshots = [_snapshot(100.0, ["f1"], 0)]
    result = ComparisonService.analyze(snapshots)
    assert "Insufficient history" in result.price_trend
    assert "No alert" in result.alerts
