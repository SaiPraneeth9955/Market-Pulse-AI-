import hashlib
import logging
from pathlib import Path
from typing import List

import faiss
import numpy as np
from openai import OpenAI

from app.domain.models import ProductSnapshotMemento

logger = logging.getLogger(__name__)


class VectorService:
    def __init__(self, index_path: str, openai_api_key: str, embedding_model: str) -> None:
        self.index_path = Path(index_path)
        self.index_path.parent.mkdir(parents=True, exist_ok=True)
        self.embedding_model = embedding_model
        self._client = OpenAI(api_key=openai_api_key) if openai_api_key else None
        self._dim = 1536 if self._client else 256
        self._index = self._load_or_create()

    def _load_or_create(self) -> faiss.IndexFlatL2:
        if self.index_path.exists():
            try:
                return faiss.read_index(str(self.index_path))
            except Exception:
                logger.warning("FAISS index corrupted. Recreating.")
        return faiss.IndexFlatL2(self._dim)

    def _embed(self, text: str) -> np.ndarray:
        if self._client:
            response = self._client.embeddings.create(model=self.embedding_model, input=text)
            return np.array(response.data[0].embedding, dtype="float32")
        # Offline fallback embedding for demo mode
        digest = hashlib.sha256(text.encode("utf-8")).digest()
        seed = int.from_bytes(digest[:8], "big")
        rng = np.random.default_rng(seed)
        return rng.random(self._dim, dtype=np.float32)

    def add_snapshot(self, snapshot: ProductSnapshotMemento) -> None:
        text = self._snapshot_text(snapshot)
        emb = self._embed(text).reshape(1, -1)
        self._index.add(emb)
        faiss.write_index(self._index, str(self.index_path))
        logger.info("Snapshot embedded into FAISS.")

    def find_similar(self, query_snapshot: ProductSnapshotMemento, k: int = 3) -> List[int]:
        if self._index.ntotal == 0:
            return []
        query = self._embed(self._snapshot_text(query_snapshot)).reshape(1, -1)
        _, indices = self._index.search(query, min(k, self._index.ntotal))
        return [int(i) for i in indices[0] if i >= 0]

    @staticmethod
    def _snapshot_text(snapshot: ProductSnapshotMemento) -> str:
        state = snapshot.state
        return (
            f"product={state.product_name} "
            f"price={state.price} "
            f"features={','.join(state.features)} "
            f"source={state.source_url}"
        )
