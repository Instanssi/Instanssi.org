import pytest


def get_url(event_id: int) -> str:
    return f"/api/v2/admin/event/{event_id}/schedule/"


@pytest.mark.django_db
@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "PATCH", "DELETE"])
def test_unauthenticated_schedule(api_client, event, method):
    """Not logged in: refused."""
    assert api_client.generic(method, get_url(event.id)).status_code == 401
