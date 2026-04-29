from collections import Counter
from dataclasses import dataclass
from statistics import mean

from app.domain.models import ProductSnapshotMemento


@dataclass
class ComparisonResult:
    price_trend: str
    feature_changes: str
    alerts: str


class ComparisonService:
    @staticmethod
    def analyze(snapshots: list[ProductSnapshotMemento]) -> ComparisonResult:
        valid_price_snapshots = [s for s in snapshots if s.state.price > 0]
        if len(valid_price_snapshots) <= 1:
            return ComparisonResult(
                price_trend="Insufficient valid price history.",
                feature_changes="Insufficient history (need at least 2 snapshots).",
                alerts="No alert. Need at least 2 snapshots.",
            )

        prices = [s.state.price for s in valid_price_snapshots]
        first_price, latest_price = prices[0], prices[-1]
        delta = latest_price - first_price

        if all(prices[i] <= prices[i + 1] for i in range(len(prices) - 1)):
            trend = "increasing"
        elif all(prices[i] >= prices[i + 1] for i in range(len(prices) - 1)):
            trend = "decreasing"
        else:
            avg_change = abs(delta) / max(mean(prices), 1)
            trend = "stable" if avg_change < 0.05 else "fluctuating"

        old_features = set(valid_price_snapshots[0].state.features)
        new_features = set(valid_price_snapshots[-1].state.features)
        added = sorted(new_features - old_features)
        removed = sorted(old_features - new_features)

        feature_changes = (
            f"Added: {added if added else 'none'} | Removed: {removed if removed else 'none'}"
        )

        pct_change = (delta / first_price * 100) if first_price > 0 else 0
        alerts = "No major alert."
        if abs(pct_change) >= 20:
            direction = "drop" if pct_change < 0 else "increase"
            alerts = (
                f"Alert: Significant price {direction} of {abs(pct_change):.2f}% detected "
                f"across {len(valid_price_snapshots)} valid snapshots."
            )

        daily_pattern = Counter(round(p, 2) for p in prices).most_common(1)
        trend_text = (
            f"Price trend is {trend}. First={first_price}, Latest={latest_price}, "
            f"Change={delta:.2f}. Most frequent observed price={daily_pattern[0][0]}."
        )

        return ComparisonResult(price_trend=trend_text, feature_changes=feature_changes, alerts=alerts)
