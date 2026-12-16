from datetime import datetime
from typing import Any

import pytest


@pytest.fixture
def schedule_change():
    """
    Build one item of a schedule request: its id, the new times and, as `expected`, the
    current times of the object (as a client that loaded it would send them).
    """

    def _change(obj: Any, **times: datetime | None) -> dict[str, Any]:
        def iso(value: datetime | None) -> str | None:
            return None if value is None else value.isoformat()

        return {
            "id": obj.id,
            **{field: iso(value) for field, value in times.items()},
            "expected": {field: iso(getattr(obj, field)) for field in times},
        }

    return _change
