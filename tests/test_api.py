from fastapi.testclient import TestClient

from app.domain.models import ProductData, ProductSnapshotMemento
from app.main import app


def test_health() -> None:
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_analyze_mocked(monkeypatch, tmp_path) -> None:
    from app.api import routes

    test_json = tmp_path / "snapshots.json"
    test_db = tmp_path / "marketpulse.db"
    test_index = tmp_path / "faiss.index"

    monkeypatch.setattr(routes.settings, "data_file_path", str(test_json))
    monkeypatch.setattr(routes.settings, "sqlite_db_path", str(test_db))
    monkeypatch.setattr(routes.settings, "faiss_index_path", str(test_index))

    async def fake_scrape(self, product_url: str):
        return ProductData(
            product_name="Mock Product",
            price=120.0,
            features=["Battery 5000mAh", "AMOLED display"],
            source_url=product_url,
        )

    def fake_add_snapshot(self, snapshot: ProductSnapshotMemento) -> None:
        return None

    def fake_find_similar(self, query_snapshot: ProductSnapshotMemento, k: int = 3):
        return [0]

    def fake_insights(self, product_name, comparison, similar_snapshot_ids):
        return ("Mocked trend insight.", "Mocked recommendation.")

    monkeypatch.setattr(routes.FirecrawlScraperService, "scrape_product", fake_scrape)
    monkeypatch.setattr(routes.VectorService, "add_snapshot", fake_add_snapshot)
    monkeypatch.setattr(routes.VectorService, "find_similar", fake_find_similar)
    monkeypatch.setattr(routes.LLMService, "build_insights", fake_insights)

    client = TestClient(app)
    res = client.post("/analyze", json={"product_url": "https://example.com/p1"})
    assert res.status_code == 200
    payload = res.json()
    assert payload["product"] == "Mock Product"
    assert "alerts" in payload
    assert "recommendations" in payload
