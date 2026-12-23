from datetime import datetime
from datetime import timezone as dt_tz

import pytest

NEW_TIME = datetime(2025, 1, 16, 12, 0, 0, tzinfo=dt_tz.utc)


def get_url(event_id: int) -> str:
    return f"/api/v2/admin/event/{event_id}/schedule/"


@pytest.fixture
def limited_api_client(api_client, create_user, password):
    """Log in a staff user with the given permissions only."""

    def _login(permissions: list[str]):
        user = create_user(is_staff=True, permissions=permissions)
        api_client.login(username=user.username, password=password)
        return api_client

    yield _login
    api_client.logout()


@pytest.mark.django_db
@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "PATCH", "DELETE"])
def test_unauthorized_non_staff(auth_client, event, method):
    """Logged in without staff status: refused."""
    assert auth_client.generic(method, get_url(event.id)).status_code == 403


@pytest.mark.django_db
@pytest.mark.parametrize(
    "section,fixture_name,field,permissions",
    [
        # View permission is not enough to change times
        ("compos", "upcoming_compo", "compo_start", ["kompomaatti.view_compo"]),
        ("competitions", "competition", "start", ["kompomaatti.view_competition"]),
        ("program_events", "program_event", "start", ["ext_programme.view_programmeevent"]),
        # Changing one kind of item does not allow changing another
        ("compos", "upcoming_compo", "compo_start", ["kompomaatti.change_competition"]),
        ("competitions", "competition", "start", ["ext_programme.change_programmeevent"]),
        ("program_events", "program_event", "start", ["kompomaatti.change_compo"]),
    ],
)
def test_unauthorized_without_change_permission(
    request, limited_api_client, schedule_change, section, fixture_name, field, permissions
):
    """Staff without the change permission of the items in the request: refused, nothing saved."""
    obj = request.getfixturevalue(fixture_name)
    original = getattr(obj, field)
    client = limited_api_client(permissions)

    response = client.patch(
        get_url(obj.event_id), {section: [schedule_change(obj, **{field: NEW_TIME})]}, format="json"
    )

    assert response.status_code == 403
    obj.refresh_from_db()
    assert getattr(obj, field) == original


@pytest.mark.django_db
def test_unauthorized_when_one_kind_is_not_permitted(
    limited_api_client, schedule_change, upcoming_compo, program_event
):
    """A request with a kind of item the user may not change is refused as a whole."""
    original_start = upcoming_compo.compo_start
    client = limited_api_client(["kompomaatti.change_compo"])

    response = client.patch(
        get_url(upcoming_compo.event_id),
        {
            "compos": [schedule_change(upcoming_compo, compo_start=NEW_TIME)],
            "program_events": [schedule_change(program_event, start=NEW_TIME)],
        },
        format="json",
    )

    assert response.status_code == 403
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == original_start


@pytest.mark.django_db
def test_permitted_kind_only(limited_api_client, schedule_change, upcoming_compo):
    """The change permission of a kind of item is enough to change its times."""
    client = limited_api_client(["kompomaatti.change_compo"])

    response = client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [schedule_change(upcoming_compo, compo_start=NEW_TIME)]},
        format="json",
    )

    assert response.status_code == 200
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == NEW_TIME
