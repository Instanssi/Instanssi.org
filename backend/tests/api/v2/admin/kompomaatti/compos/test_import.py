from datetime import datetime

import pytest
from django.conf import settings

from Instanssi.kompomaatti.models import Compo


def get_import_url(event_id):
    return f"/api/v2/admin/event/{event_id}/kompomaatti/compos/import/"


@pytest.fixture
def source_compo(event):
    return Compo.objects.create(
        event=event,
        name="Demo",
        description="<p>Best demo wins</p>",
        adding_end=datetime(2025, 1, 15, 18, 0, tzinfo=settings.ZONE_INFO),
        editing_end=datetime(2025, 1, 15, 19, 0, tzinfo=settings.ZONE_INFO),
        compo_start=datetime(2025, 1, 16, 20, 0, tzinfo=settings.ZONE_INFO),
        voting_end=datetime(2025, 1, 17, 12, 0, tzinfo=settings.ZONE_INFO),
        entry_sizelimit=1024,
        formats="zip|exe",
        show_voting_results=True,
        thumbnail_pref=3,
    )


@pytest.mark.django_db
@pytest.mark.parametrize(
    "client_fixture,status",
    [
        ("api_client", 401),
        ("auth_client", 403),
        ("staff_api_client", 403),
        ("non_staff_super_api_client", 403),
    ],
)
def test_compo_import_requires_superuser(request, client_fixture, status, other_event, source_compo):
    """Only superusers can import compos; staff with all compo permissions get 403, as do superusers without staff status."""
    client = request.getfixturevalue(client_fixture)
    req = client.post(
        get_import_url(other_event.id),
        {"source_event": source_compo.event_id, "ids": [source_compo.id]},
        format="json",
    )
    assert req.status_code == status
    assert not Compo.objects.filter(event=other_event).exists()


@pytest.mark.django_db
def test_superuser_can_import_compos_with_time_offset(super_api_client, other_event, source_compo):
    """Imported compos are copies with shifted times and hidden results."""
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": source_compo.event_id, "ids": [source_compo.id], "time_offset_hours": 7 * 24 + 2},
        format="json",
    )
    assert req.status_code == 201
    assert len(req.data) == 1
    copy = Compo.objects.get(event=other_event)
    assert req.data[0]["id"] == copy.id
    assert copy.id != source_compo.id
    assert copy.name == "Demo"
    assert copy.description == "<p>Best demo wins</p>"
    assert copy.entry_sizelimit == 1024
    assert copy.formats == "zip|exe"
    assert copy.thumbnail_pref == 3
    assert copy.show_voting_results is False
    assert copy.active is False
    assert copy.adding_end == datetime(2025, 1, 22, 20, 0, tzinfo=settings.ZONE_INFO)
    assert copy.editing_end == datetime(2025, 1, 22, 21, 0, tzinfo=settings.ZONE_INFO)
    assert copy.compo_start == datetime(2025, 1, 23, 22, 0, tzinfo=settings.ZONE_INFO)
    assert copy.voting_end == datetime(2025, 1, 24, 14, 0, tzinfo=settings.ZONE_INFO)
    # Source is untouched
    source_compo.refresh_from_db()
    assert source_compo.event_id != other_event.id
    assert source_compo.show_voting_results is True


@pytest.mark.django_db
def test_compo_import_keeps_local_time_across_dst(super_api_client, other_event, source_compo):
    """Moving from winter to summer time keeps the local wall-clock time."""
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": source_compo.event_id, "ids": [source_compo.id], "time_offset_hours": 182 * 24},
        format="json",
    )
    assert req.status_code == 201
    copy = Compo.objects.get(event=other_event)
    # 2025-01-15 18:00 EET (UTC+2) -> 2025-07-16 18:00 EEST (UTC+3)
    assert copy.adding_end == datetime(2025, 7, 16, 18, 0, tzinfo=settings.ZONE_INFO)
    assert copy.adding_end.astimezone(settings.ZONE_INFO).hour == 18


@pytest.mark.django_db
def test_compo_import_rejects_ids_from_other_events(super_api_client, event, other_event, source_compo):
    """IDs that do not belong to the source event are rejected and nothing is created."""
    target_compo = Compo.objects.create(
        event=other_event,
        name="Existing",
        description="<p>x</p>",
        adding_end=source_compo.adding_end,
        editing_end=source_compo.editing_end,
        compo_start=source_compo.compo_start,
        voting_end=source_compo.voting_end,
    )
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": event.id, "ids": [source_compo.id, target_compo.id]},
        format="json",
    )
    assert req.status_code == 400
    assert "ids" in req.data
    assert Compo.objects.filter(event=other_event).count() == 1


@pytest.mark.django_db
def test_compo_import_rejects_same_event(super_api_client, event, source_compo):
    """Importing from the event itself is rejected."""
    req = super_api_client.post(
        get_import_url(event.id), {"source_event": event.id, "ids": [source_compo.id]}, format="json"
    )
    assert req.status_code == 400
    assert "source_event" in req.data


@pytest.mark.django_db
@pytest.mark.parametrize(
    "body",
    [
        {"ids": [1]},
        {"source_event": 999999, "ids": [1]},
        {"source_event": None, "ids": []},
        {"source_event": None, "ids": [1], "time_offset_hours": 10**9},
    ],
)
def test_compo_import_rejects_invalid_body(super_api_client, event, other_event, source_compo, body):
    """Missing or invalid fields are rejected."""
    if body.get("source_event", 0) is None:
        body = {**body, "source_event": event.id}
    req = super_api_client.post(get_import_url(other_event.id), body, format="json")
    assert req.status_code == 400
    assert not Compo.objects.filter(event=other_event).exists()


@pytest.mark.django_db
def test_compo_import_unknown_target_event(super_api_client, source_compo):
    """Importing into a nonexistent event returns 404."""
    req = super_api_client.post(
        get_import_url(999999),
        {"source_event": source_compo.event_id, "ids": [source_compo.id]},
        format="json",
    )
    assert req.status_code == 404
