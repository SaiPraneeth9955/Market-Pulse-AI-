import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.core.config import settings
from app.core.logging_config import setup_logging

setup_logging(settings.log_level)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="MarketPulse AI: Competitive Trend Intelligence Engine",
    version="1.0.0",
    description="Scrape competitor products, store historical mementos, analyze trends, and generate AI insights.",
)
app.include_router(router)
BASE_DIR = Path(__file__).resolve().parent.parent
app.mount("/ui", StaticFiles(directory=BASE_DIR / "ui"), name="ui")


@app.middleware("http")
async def pipeline_log_middleware(request: Request, call_next):
    logger.info("Incoming request: %s %s", request.method, request.url.path)
    response = await call_next(request)
    logger.info("Completed request with status=%s", response.status_code)
    return response


@app.exception_handler(Exception)
async def global_exception_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Check logs for details."},
    )


@app.get("/")
async def mini_ui() -> FileResponse:
    return FileResponse(BASE_DIR / "ui" / "index.html")
