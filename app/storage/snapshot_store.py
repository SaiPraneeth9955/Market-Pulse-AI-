import json
import logging
import sqlite3
from pathlib import Path
from typing import List

from app.domain.models import ProductSnapshotMemento

logger = logging.getLogger(__name__)


class SnapshotStore:
    def __init__(self, file_path: str, sqlite_db_path: str) -> None:
        self.file_path = Path(file_path)
        self.db_path = Path(sqlite_db_path)
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        if not self.file_path.exists():
            self.file_path.write_text("[]", encoding="utf-8")
        self._init_db()
        self._migrate_json_if_needed()

    def _init_db(self) -> None:
        conn = sqlite3.connect(self.db_path)
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS snapshots (
                    snapshot_id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    source_url TEXT NOT NULL,
                    payload_json TEXT NOT NULL
                )
                """
            )
            conn.commit()
        finally:
            conn.close()

    def _migrate_json_if_needed(self) -> None:
        conn = sqlite3.connect(self.db_path)
        try:
            row = conn.execute("SELECT COUNT(*) FROM snapshots").fetchone()
            count = int(row[0]) if row else 0
            if count > 0:
                return
        finally:
            conn.close()

        # One-time bootstrap from JSON so old history is preserved.
        items = self._load_json_fallback()
        if not items:
            return
        conn = sqlite3.connect(self.db_path)
        try:
            conn.executemany(
                """
                INSERT OR IGNORE INTO snapshots (snapshot_id, created_at, source_url, payload_json)
                VALUES (?, ?, ?, ?)
                """,
                [
                    (
                        s.snapshot_id,
                        s.created_at.isoformat(),
                        s.state.source_url,
                        json.dumps(s.model_dump(mode="json")),
                    )
                    for s in items
                ],
            )
            conn.commit()
        finally:
            conn.close()

    def load_all(self) -> List[ProductSnapshotMemento]:
        conn = sqlite3.connect(self.db_path)
        try:
            rows = conn.execute(
                "SELECT payload_json FROM snapshots ORDER BY datetime(created_at) ASC"
            ).fetchall()
            payload = [json.loads(row[0]) for row in rows]
            return [ProductSnapshotMemento.model_validate(item) for item in payload]
        except Exception as exc:
            logger.exception("Corrupted snapshot store database.")
            raise RuntimeError("Failed to read snapshot history.") from exc
        finally:
            conn.close()

    def save_all(self, snapshots: List[ProductSnapshotMemento]) -> None:
        conn = sqlite3.connect(self.db_path)
        try:
            conn.execute("DELETE FROM snapshots")
            conn.executemany(
                """
                INSERT INTO snapshots (snapshot_id, created_at, source_url, payload_json)
                VALUES (?, ?, ?, ?)
                """,
                [
                    (
                        item.snapshot_id,
                        item.created_at.isoformat(),
                        item.state.source_url,
                        json.dumps(item.model_dump(mode="json")),
                    )
                    for item in snapshots
                ],
            )
            conn.commit()
        finally:
            conn.close()
        self._save_json_mirror(snapshots)

    def append(self, snapshot: ProductSnapshotMemento) -> None:
        conn = sqlite3.connect(self.db_path)
        try:
            conn.execute(
                """
                INSERT OR REPLACE INTO snapshots (snapshot_id, created_at, source_url, payload_json)
                VALUES (?, ?, ?, ?)
                """,
                (
                    snapshot.snapshot_id,
                    snapshot.created_at.isoformat(),
                    snapshot.state.source_url,
                    json.dumps(snapshot.model_dump(mode="json")),
                ),
            )
            conn.commit()
        finally:
            conn.close()
        self._save_json_mirror(self.load_all())

    def get_by_url(self, product_url: str) -> List[ProductSnapshotMemento]:
        conn = sqlite3.connect(self.db_path)
        try:
            rows = conn.execute(
                """
                SELECT payload_json FROM snapshots
                WHERE source_url = ?
                ORDER BY datetime(created_at) ASC
                """,
                (product_url,),
            ).fetchall()
            payload = [json.loads(row[0]) for row in rows]
            return [ProductSnapshotMemento.model_validate(item) for item in payload]
        finally:
            conn.close()

    def _load_json_fallback(self) -> List[ProductSnapshotMemento]:
        raw = self.file_path.read_text(encoding="utf-8")
        try:
            payload = json.loads(raw)
            return [ProductSnapshotMemento.model_validate(item) for item in payload]
        except Exception:
            logger.warning("Could not parse JSON fallback snapshot file.")
            return []

    def _save_json_mirror(self, snapshots: List[ProductSnapshotMemento]) -> None:
        payload = [item.model_dump(mode="json") for item in snapshots]
        self.file_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
