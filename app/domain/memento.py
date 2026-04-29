from typing import List

from app.domain.models import ProductData, ProductSnapshotMemento


class ProductOriginator:
    """
    Memento Pattern:
    - Originator holds current state (latest product scrape)
    - It can create a Memento (snapshot) to preserve that state
    """

    def __init__(self) -> None:
        self._state: ProductData | None = None

    def set_state(self, state: ProductData) -> None:
        self._state = state

    def create_memento(self) -> ProductSnapshotMemento:
        if self._state is None:
            raise ValueError("No product state available to snapshot.")
        return ProductSnapshotMemento(state=self._state)


class ProductCaretaker:
    """
    Stores and serves historical mementos (time-based history).
    """

    def __init__(self, snapshots: List[ProductSnapshotMemento] | None = None) -> None:
        self._snapshots = snapshots or []

    def add(self, memento: ProductSnapshotMemento) -> None:
        self._snapshots.append(memento)

    def history(self) -> List[ProductSnapshotMemento]:
        return sorted(self._snapshots, key=lambda s: s.created_at)
