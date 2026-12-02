from datetime import datetime

import pytest
from django.conf import settings

from Instanssi.kompomaatti.models import Competition


def get_import_url(event_id):
    return f"/api/v2/admin/event/{event_id}/kompomaatti/competitions/import/"


@pytest.fixture
def source_competitions(event):
    return [
        Competition.objects.create(
            event=event,
            name="Sumo",
            description="<p>Robots</p>",
            participation_end=datetime(2025, 1, 15, 12, 0, tzinfo=settings.ZONE_INFO),
            start=datetime(2025, 1, 15, 14, 0, tzinfo=settings.ZONE_INFO),
            end=datetime(2025, 1, 15, 16, 0, tzinfo=settings.ZONE_INFO),
            score_type="kg",
            score_sort=1,
            show_results=True,
        ),
        Competition.objects.create(
            event=event,
            name="Quiz",
            description="<p>Questions</p>",
            participation_end=datetime(2025, 1, 16, 12, 0, tzinfo=settings.ZONE_INFO),
            start=datetime(2025, 1, 16, 14, 0, tzinfo=settings.ZONE_INFO),
            end=None,
            score_type="p",
        ),
    ]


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
def test_competition_import_requires_superuser(
    request, client_fixture, status, other_event, event, source_competitions
):
    """Only superusers can import competitions; staff with all competition permissions get 403, as do superusers without staff status."""
    client = request.getfixturevalue(client_fixture)
    req = client.post(
        get_import_url(other_event.id),
        {"source_event": event.id, "ids": [c.id for c in source_competitions]},
        format="json",
    )
    assert req.status_code == status
    assert not Competition.objects.filter(event=other_event).exists()


@pytest.mark.django_db
def test_superuser_can_import_selected_competitions(
    super_api_client, event, other_event, source_competitions
):
    """Only the selected competitions are copied, with shifted times and hidden results."""
    sumo = source_competitions[0]
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": event.id, "ids": [sumo.id], "time_offset_hours": 31 * 24},
        format="json",
    )
    assert req.status_code == 201
    copy = Competition.objects.get(event=other_event)
    assert [c["id"] for c in req.data] == [copy.id]
    assert copy.name == "Sumo"
    assert copy.score_type == "kg"
    assert copy.score_sort == 1
    assert copy.show_results is False
    assert copy.active is False
    assert copy.participation_end == datetime(2025, 2, 15, 12, 0, tzinfo=settings.ZONE_INFO)
    assert copy.start == datetime(2025, 2, 15, 14, 0, tzinfo=settings.ZONE_INFO)
    assert copy.end == datetime(2025, 2, 15, 16, 0, tzinfo=settings.ZONE_INFO)


@pytest.mark.django_db
def test_competition_import_keeps_empty_end(super_api_client, event, other_event, source_competitions):
    """A competition without an end time stays without one."""
    quiz = source_competitions[1]
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": event.id, "ids": [quiz.id], "time_offset_hours": -24},
        format="json",
    )
    assert req.status_code == 201
    copy = Competition.objects.get(event=other_event)
    assert copy.end is None
    assert copy.start == datetime(2025, 1, 15, 14, 0, tzinfo=settings.ZONE_INFO)
