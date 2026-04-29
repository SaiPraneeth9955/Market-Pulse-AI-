from pathlib import Path

from app.domain.models import ProductData, ProductSnapshotMemento
from app.storage.snapshot_store import SnapshotStore


def test_append_and_get_by_url(tmp_path: Path) -> None:
    data_path = tmp_path / "snapshots.json"
    db_path = tmp_path / "marketpulse.db"
    store = SnapshotStore(str(data_path), str(db_path))

    snap = ProductSnapshotMemento(
        state=ProductData(
            product_name="Demo Product",
            price=999.0,
            features=["A", "B"],
            source_url="https://example.com/product",
        )
    )
    store.append(snap)

    rows = store.get_by_url("https://example.com/product")
    assert len(rows) == 1
    assert rows[0].state.product_name == "Demo Product"
