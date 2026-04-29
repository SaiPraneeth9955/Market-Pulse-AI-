import json
import logging

from openai import OpenAI

from app.services.comparison_service import ComparisonResult

logger = logging.getLogger(__name__)


class LLMService:
    def __init__(self, api_key: str, model: str) -> None:
        self.model = model
        self.client = OpenAI(api_key=api_key) if api_key else None

    def build_insights(
        self,
        product_name: str,
        comparison: ComparisonResult,
        similar_snapshot_ids: list[int],
    ) -> tuple[str, str]:
        if not self.client:
            logger.warning("OPENAI_API_KEY missing. Falling back to rule-based insights.")
            return self._fallback_insights(comparison)

        prompt = self._prompt(product_name, comparison, similar_snapshot_ids)
        try:
            resp = self.client.chat.completions.create(
                model=self.model,
                temperature=0.2,
                messages=[
                    {"role": "system", "content": "You are a market intelligence analyst."},
                    {"role": "user", "content": prompt},
                ],
            )
            raw = resp.choices[0].message.content or "{}"
            payload = json.loads(raw)
            return payload["insights"], payload["recommendations"]
        except Exception:
            logger.exception("LLM response failed. Using fallback insights.")
            return self._fallback_insights(comparison)

    @staticmethod
    def _prompt(
        product_name: str, comparison: ComparisonResult, similar_snapshot_ids: list[int]
    ) -> str:
        return f"""
Analyze the product market trend and provide JSON only.

Product: {product_name}
Price trend: {comparison.price_trend}
Feature changes: {comparison.feature_changes}
Alerts: {comparison.alerts}
Related historical vectors: {similar_snapshot_ids}

Return strictly:
{{
  "insights": "3-4 sentence trend explanation",
  "recommendations": "3 strategic actions for business team"
}}
"""

    @staticmethod
    def _fallback_insights(comparison: ComparisonResult) -> tuple[str, str]:
        insights = (
            f"Observed trend: {comparison.price_trend}. "
            f"Feature movement: {comparison.feature_changes}. "
            "Use more snapshots for stronger confidence."
        )
        recommendations = (
            "1) Track competitor weekly. "
            "2) Prepare response pricing for major shifts. "
            "3) Align product messaging with newly added competitor features."
        )
        return insights, recommendations
