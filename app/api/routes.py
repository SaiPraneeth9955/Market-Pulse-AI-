import logging
import random

from fastapi import APIRouter, Depends, HTTPException

from app.core.config import Settings, settings
from app.domain.memento import ProductCaretaker, ProductOriginator
from app.domain.models import AnalyzeRequest, AnalyzeResponse, HistoryResponse
from app.services.comparison_service import ComparisonService
from app.services.llm_service import LLMService
from app.services.scraper_service import FirecrawlScraperService, ScrapingError
from app.services.vector_service import VectorService
from app.storage.snapshot_store import SnapshotStore

router = APIRouter()
logger = logging.getLogger(__name__)


def get_settings() -> Settings:
    return settings


def _simulate_price_for_demo(
    source_url: str,
    current_price: float,
    prior_prices: list[float],
    max_step_pct: float,
) -> float:
    base_price = prior_prices[-1] if prior_prices else current_price
    seed_value = f"{source_url}|{len(prior_prices)}"
    rng = random.Random(seed_value)
    delta_pct = rng.uniform(-max_step_pct, max_step_pct)
    if abs(delta_pct) < 0.01:
        delta_pct = 0.015 if rng.random() > 0.5 else -0.015
    simulated = max(0.5, base_price * (1 + delta_pct))
    return round(simulated, 2)


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_market(
    request: AnalyzeRequest,
    cfg: Settings = Depends(get_settings),
) -> AnalyzeResponse:
    logger.info("Pipeline started for %s", request.product_url)

    scraper = FirecrawlScraperService(cfg.firecrawl_api_key, cfg.firecrawl_base_url)
    store = SnapshotStore(cfg.data_file_path, cfg.sqlite_db_path)
    vector = VectorService(cfg.faiss_index_path, cfg.openai_api_key, cfg.openai_embedding_model)
    llm = LLMService(cfg.openai_api_key, cfg.openai_model)
    existing_snapshots = store.get_by_url(str(request.product_url))

    try:
        product = await scraper.scrape_product(str(request.product_url))
    except ScrapingError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if cfg.demo_price_simulation:
        prior_prices = [s.state.price for s in existing_snapshots if s.state.price > 0]
        product.price = _simulate_price_for_demo(
            source_url=product.source_url,
            current_price=product.price,
            prior_prices=prior_prices,
            max_step_pct=max(0.01, min(cfg.demo_price_max_step_pct, 0.3)),
        )
        logger.info("Demo price simulation enabled. Simulated price=%s", product.price)

    originator = ProductOriginator()
    originator.set_state(product)
    snapshot = originator.create_memento()

    logger.info("Storing snapshot...")
    store.append(snapshot)
    vector.add_snapshot(snapshot)

    snapshots = store.get_by_url(product.source_url)
    caretaker = ProductCaretaker(snapshots)
    history = caretaker.history()

    logger.info("Comparing historical states...")
    comparison = ComparisonService.analyze(history)
    similar = vector.find_similar(snapshot)

    logger.info("Generating LLM insights...")
    insights, recommendations = llm.build_insights(product.product_name, comparison, similar)

    logger.info("Pipeline completed for %s", request.product_url)
    return AnalyzeResponse(
        product=product.product_name,
        price_trend=comparison.price_trend,
        feature_changes=comparison.feature_changes,
        insights=insights,
        recommendations=recommendations,
        alerts=comparison.alerts,
        timeline_points=len(history),
    )


@router.get("/history", response_model=HistoryResponse)
async def get_history(product_url: str, cfg: Settings = Depends(get_settings)) -> HistoryResponse:
    store = SnapshotStore(cfg.data_file_path, cfg.sqlite_db_path)
    snapshots = store.get_by_url(product_url)
    if not snapshots:
        raise HTTPException(status_code=404, detail="No history found for this product URL.")
    return HistoryResponse(product_url=product_url, snapshots=snapshots)
