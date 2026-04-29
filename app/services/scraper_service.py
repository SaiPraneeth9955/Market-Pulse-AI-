import logging
import re
from collections import Counter
from typing import Any

import httpx

from app.domain.models import ProductData

logger = logging.getLogger(__name__)


class ScrapingError(RuntimeError):
    pass


class FirecrawlScraperService:
    def __init__(self, api_key: str, base_url: str) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")

    async def scrape_product(self, product_url: str) -> ProductData:
        if not self.api_key:
            raise ScrapingError("FIRECRAWL_API_KEY is missing.")

        logger.info("Scraping started for %s", product_url)
        endpoint = f"{self.base_url}/scrape"
        headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
        payload = {
            "url": product_url,
            "formats": ["markdown"],
            "onlyMainContent": True,
        }

        try:
            async with httpx.AsyncClient(timeout=45) as client:
                resp = await client.post(endpoint, headers=headers, json=payload)
                resp.raise_for_status()
                body = resp.json()
        except httpx.HTTPError as exc:
            logger.exception("Firecrawl call failed.")
            raise ScrapingError("Failed to scrape URL with Firecrawl.") from exc

        markdown = self._extract_markdown(body)
        if not markdown:
            raise ScrapingError("Firecrawl returned empty content.")

        product_name = self._extract_product_name(markdown)
        price_candidates = self._extract_all_prices(markdown)
        price = self._select_product_price(price_candidates, product_url)
        features = self._extract_features(markdown)
        if not features:
            features = []

        if not product_name:
            product_name = "Unknown Product"
        if price is None:
            raise ScrapingError(
                "Could not find a reliable product price. Please use a direct product page URL."
            )

        logger.info("Scraping finished: product=%s price=%s", product_name, price)
        return ProductData(
            product_name=product_name,
            price=price,
            features=features,
            source_url=product_url,
        )

    @staticmethod
    def _extract_markdown(response_body: dict[str, Any]) -> str:
        data = response_body.get("data", {})
        if isinstance(data, dict):
            return data.get("markdown", "") or data.get("content", "")
        return ""

    @staticmethod
    def _extract_product_name(markdown: str) -> str:
        lines = [line.strip("# ").strip() for line in markdown.splitlines() if line.strip()]
        if not lines:
            return ""
        first = lines[0]
        first = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1", first)
        if first.lower() in {"home", "homepage"}:
            return ""
        return first[:160]

    @staticmethod
    def _extract_all_prices(markdown: str) -> list[float]:
        patterns = [
            r"(?:\$|USD|£|EUR|€|INR|₹)\s?(\d{1,4}(?:,\d{3})*(?:\.\d{1,2})?)",
            r"(\d{1,4}(?:,\d{3})*(?:\.\d{1,2})?)\s?(?:USD|EUR|INR|dollars|rupees|pounds)",
        ]
        prices: list[float] = []
        for pattern in patterns:
            for match in re.finditer(pattern, markdown, re.IGNORECASE):
                value = float(match.group(1).replace(",", ""))
                if value > 0:
                    prices.append(value)
        return prices

    @staticmethod
    def _select_product_price(candidates: list[float], product_url: str) -> float | None:
        if not candidates:
            return None

        rounded_unique = {round(value, 2) for value in candidates}
        # Listing/category/home pages usually contain many price points.
        if len(rounded_unique) > 8:
            raise ScrapingError(
                "Detected many different prices on this page. Use a single product detail URL."
            )

        # Use most frequent candidate as robust estimate for product detail pages.
        top = Counter(round(value, 2) for value in candidates).most_common(1)
        if not top:
            return None
        selected = float(top[0][0])
        logger.info("Selected price %s for URL %s", selected, product_url)
        return selected

    @staticmethod
    def _extract_features(markdown: str) -> list[str]:
        features: list[str] = []
        for line in markdown.splitlines():
            stripped = line.strip()
            if stripped.startswith(("-", "*", "+")):
                item = stripped[1:].strip()
                if item and len(item) < 140 and "http" not in item:
                    features.append(item[:200])
            elif re.match(r"^\d+\.", stripped):
                item = stripped.split(".", 1)[1].strip()
                if item and len(item) < 140 and "http" not in item:
                    features.append(item[:200])
            if len(features) >= 12:
                break
        return features
