from datetime import datetime
from datetime import timezone as dt_tz
from zoneinfo import ZoneInfo

import pytest
from auditlog.models import LogEntry
from django.contrib.contenttypes.models import ContentType

from Instanssi.api.v2.serializers.admin.schedule_serializer import MAX_SCHEDULE_ITEMS
from Instanssi.ext_programme.models import ProgrammeEvent
from Instanssi.kompomaatti.models import Competition, Compo

HELSINKI = ZoneInfo("Europe/Helsinki")


def get_url(event_id: int) -> str:
    return f"/api/v2/admin/event/{event_id}/schedule/"


def _dt(*args: int) -> datetime:
    return datetime(*args, tzinfo=dt_tz.utc)


def _local(value: datetime) -> str:
    """How DRF writes a datetime: in Helsinki time."""
    return value.astimezone(HELSINKI).isoformat()


@pytest.mark.django_db
def test_changes_only_given_times(
    staff_api_client, schedule_change, upcoming_compo, competition, program_event
):
    # Arrange
    original = {
        "adding_end": upcoming_compo.adding_end,
        "editing_end": upcoming_compo.editing_end,
        "participation_end": competition.participation_end,
        "end": program_event.end,
    }
    body = {
        "compos": [
            schedule_change(
                upcoming_compo, compo_start=_dt(2025, 1, 15, 19, 0), voting_end=_dt(2025, 1, 15, 21, 0)
            )
        ],
        "competitions": [schedule_change(competition, start=_dt(2025, 1, 15, 14, 0))],
        "program_events": [schedule_change(program_event, start=_dt(2025, 1, 15, 12, 30))],
    }

    # Act
    response = staff_api_client.patch(get_url(upcoming_compo.event_id), body, format="json")

    # Assert
    assert response.status_code == 200
    upcoming_compo.refresh_from_db()
    competition.refresh_from_db()
    program_event.refresh_from_db()
    assert upcoming_compo.compo_start == _dt(2025, 1, 15, 19, 0)
    assert upcoming_compo.voting_end == _dt(2025, 1, 15, 21, 0)
    assert upcoming_compo.adding_end == original["adding_end"]
    assert upcoming_compo.editing_end == original["editing_end"]
    assert competition.start == _dt(2025, 1, 15, 14, 0)
    assert competition.participation_end == original["participation_end"]
    assert program_event.start == _dt(2025, 1, 15, 12, 30)
    assert program_event.end == original["end"]


@pytest.mark.django_db
def test_returns_times_of_changed_items(staff_api_client, schedule_change, upcoming_compo):
    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [schedule_change(upcoming_compo, compo_start=_dt(2025, 1, 15, 19, 0))]},
        format="json",
    )

    assert response.status_code == 200
    assert response.data == {
        "compos": [
            {
                "id": upcoming_compo.id,
                "adding_end": _local(upcoming_compo.adding_end),
                "editing_end": _local(upcoming_compo.editing_end),
                "compo_start": _local(_dt(2025, 1, 15, 19, 0)),
                "voting_end": _local(upcoming_compo.voting_end),
            }
        ],
        "competitions": [],
        "program_events": [],
    }


@pytest.mark.django_db
@pytest.mark.parametrize(
    "section,fixture_name,model",
    [
        ("competitions", "competition", Competition),
        ("program_events", "program_event", ProgrammeEvent),
    ],
)
def test_clears_optional_end(request, staff_api_client, schedule_change, section, fixture_name, model):
    obj = request.getfixturevalue(fixture_name)

    response = staff_api_client.patch(
        get_url(obj.event_id), {section: [schedule_change(obj, end=None)]}, format="json"
    )

    assert response.status_code == 200
    assert model.objects.get(pk=obj.pk).end is None


@pytest.mark.django_db
def test_refuses_null_for_required_time(staff_api_client, schedule_change, upcoming_compo):
    original = upcoming_compo.compo_start

    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [schedule_change(upcoming_compo, compo_start=None)]},
        format="json",
    )

    assert response.status_code == 400
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == original


@pytest.mark.django_db
@pytest.mark.parametrize("section", ["compos", "competitions", "program_events"])
@pytest.mark.parametrize("item_id", [0, -1, 2**63, 10**20])
def test_refuses_id_out_of_range(staff_api_client, event, section, item_id):
    response = staff_api_client.patch(
        get_url(event.id),
        {section: [{"id": item_id}]},
        format="json",
    )

    assert response.status_code == 400
    assert section in response.data


@pytest.mark.django_db
def test_ignores_other_fields(staff_api_client, upcoming_compo):
    """Only times can be changed here, nothing else."""
    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [{"id": upcoming_compo.id, "name": "Renamed", "active": False}]},
        format="json",
    )

    assert response.status_code == 200
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.name == "Upcoming Compo"
    assert upcoming_compo.active is True


@pytest.mark.django_db
def test_saves_nothing_when_an_item_is_missing(
    staff_api_client, schedule_change, upcoming_compo, program_event
):
    """All changes are saved together: one unknown item stops all of them."""
    original_start = upcoming_compo.compo_start

    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {
            "compos": [schedule_change(upcoming_compo, compo_start=_dt(2025, 1, 15, 19, 0))],
            "program_events": [
                {
                    **schedule_change(program_event, start=_dt(2025, 1, 15, 12, 0)),
                    "id": program_event.id + 1000,
                }
            ],
        },
        format="json",
    )

    assert response.status_code == 400
    assert "program_events" in response.data
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == original_start


@pytest.mark.django_db
def test_refuses_items_of_another_event(staff_api_client, schedule_change, other_event, upcoming_compo):
    other_compo = Compo.objects.create(
        event=other_event,
        name="Other",
        description="Other",
        adding_end=_dt(2025, 2, 15, 10, 0),
        editing_end=_dt(2025, 2, 15, 11, 0),
        compo_start=_dt(2025, 2, 15, 12, 0),
        voting_end=_dt(2025, 2, 15, 13, 0),
    )

    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [schedule_change(other_compo, compo_start=_dt(2025, 2, 15, 14, 0))]},
        format="json",
    )

    assert response.status_code == 400
    other_compo.refresh_from_db()
    assert other_compo.compo_start == _dt(2025, 2, 15, 12, 0)


@pytest.mark.django_db
def test_refuses_the_same_item_twice(staff_api_client, upcoming_compo):
    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [{"id": upcoming_compo.id}, {"id": upcoming_compo.id}]},
        format="json",
    )

    assert response.status_code == 400
    assert "compos" in response.data


@pytest.mark.django_db
def test_refuses_too_many_items(staff_api_client, event):
    items = [{"id": index} for index in range(MAX_SCHEDULE_ITEMS + 1)]

    response = staff_api_client.patch(get_url(event.id), {"compos": items}, format="json")

    assert response.status_code == 400
    assert "compos" in response.data


@pytest.mark.django_db
def test_empty_request_changes_nothing(staff_api_client, event):
    response = staff_api_client.patch(get_url(event.id), {}, format="json")

    assert response.status_code == 200
    assert response.data == {"compos": [], "competitions": [], "program_events": []}


@pytest.mark.django_db
def test_unknown_event(staff_api_client, upcoming_compo):
    response = staff_api_client.patch(get_url(upcoming_compo.event_id + 1000), {}, format="json")

    assert response.status_code == 404


@pytest.mark.django_db
@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "DELETE"])
def test_only_patch_is_allowed(staff_api_client, event, method):
    assert staff_api_client.generic(method, get_url(event.id)).status_code == 405


@pytest.mark.django_db
def test_changes_are_in_audit_log(staff_api_client, schedule_change, upcoming_compo):
    content_type = ContentType.objects.get_for_model(Compo)
    before = LogEntry.objects.filter(content_type=content_type, object_pk=str(upcoming_compo.pk)).count()

    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [schedule_change(upcoming_compo, compo_start=_dt(2025, 1, 15, 19, 0))]},
        format="json",
    )

    assert response.status_code == 200
    entries = LogEntry.objects.filter(content_type=content_type, object_pk=str(upcoming_compo.pk))
    assert entries.count() == before + 1
    assert "compo_start" in entries.latest("timestamp").changes_dict


@pytest.mark.django_db
def test_refuses_change_without_expected_times(staff_api_client, upcoming_compo):
    original = upcoming_compo.compo_start

    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [{"id": upcoming_compo.id, "compo_start": _dt(2025, 1, 15, 19, 0).isoformat()}]},
        format="json",
    )

    assert response.status_code == 400
    assert "compos" in response.data
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == original


@pytest.mark.django_db
@pytest.mark.parametrize(
    "expected_fields",
    [
        pytest.param(["compo_start", "voting_end"], id="extra"),
        pytest.param(["voting_end"], id="different"),
        pytest.param([], id="empty"),
    ],
)
def test_refuses_expected_times_not_matching_changed_times(
    staff_api_client, upcoming_compo, expected_fields
):
    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {
            "compos": [
                {
                    "id": upcoming_compo.id,
                    "compo_start": _dt(2025, 1, 15, 19, 0).isoformat(),
                    "expected": {
                        field: getattr(upcoming_compo, field).isoformat() for field in expected_fields
                    },
                }
            ]
        },
        format="json",
    )

    assert response.status_code == 400
    assert "compos" in response.data


@pytest.mark.django_db
def test_saves_nothing_when_changed_by_someone_else(
    staff_api_client, schedule_change, upcoming_compo, program_event
):
    """An item changed since the client loaded it stops every change and is returned as it is now."""
    # Arrange
    compo_body = schedule_change(upcoming_compo, compo_start=_dt(2025, 1, 15, 19, 0))
    program_body = schedule_change(program_event, start=_dt(2025, 1, 15, 12, 30))
    original_program_start = program_event.start
    Compo.objects.filter(pk=upcoming_compo.pk).update(compo_start=_dt(2025, 1, 15, 20, 0))

    # Act
    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {"compos": [compo_body], "program_events": [program_body]},
        format="json",
    )

    # Assert
    assert response.status_code == 409
    upcoming_compo.refresh_from_db()
    program_event.refresh_from_db()
    assert upcoming_compo.compo_start == _dt(2025, 1, 15, 20, 0)
    assert program_event.start == original_program_start
    assert response.data == {
        "conflicts": {
            "compos": [
                {
                    "id": upcoming_compo.id,
                    "adding_end": _local(upcoming_compo.adding_end),
                    "editing_end": _local(upcoming_compo.editing_end),
                    "compo_start": _local(_dt(2025, 1, 15, 20, 0)),
                    "voting_end": _local(upcoming_compo.voting_end),
                }
            ],
            "competitions": [],
            "program_events": [],
        }
    }


@pytest.mark.django_db
def test_other_times_changed_by_someone_else_are_no_conflict(
    staff_api_client, schedule_change, upcoming_compo
):
    """Only the times being changed are compared."""
    body = schedule_change(upcoming_compo, compo_start=_dt(2025, 1, 15, 19, 0))
    Compo.objects.filter(pk=upcoming_compo.pk).update(voting_end=_dt(2025, 1, 16, 12, 0))

    response = staff_api_client.patch(get_url(upcoming_compo.event_id), {"compos": [body]}, format="json")

    assert response.status_code == 200
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == _dt(2025, 1, 15, 19, 0)
    assert upcoming_compo.voting_end == _dt(2025, 1, 16, 12, 0)


@pytest.mark.django_db
def test_retrying_a_saved_change_is_no_conflict(staff_api_client, schedule_change, upcoming_compo):
    """A time that already has its new value, as when a timed-out save went through, is fine."""
    body = schedule_change(upcoming_compo, compo_start=_dt(2025, 1, 15, 19, 0))
    first = staff_api_client.patch(get_url(upcoming_compo.event_id), {"compos": [body]}, format="json")

    second = staff_api_client.patch(get_url(upcoming_compo.event_id), {"compos": [body]}, format="json")

    assert first.status_code == 200
    assert second.status_code == 200
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == _dt(2025, 1, 15, 19, 0)


@pytest.mark.django_db
def test_microseconds_are_no_conflict(staff_api_client, upcoming_compo):
    """The client knows times to the millisecond only; finer differences are not changes."""
    Compo.objects.filter(pk=upcoming_compo.pk).update(
        compo_start=datetime(2025, 1, 15, 18, 0, 0, 123456, dt_tz.utc)
    )

    response = staff_api_client.patch(
        get_url(upcoming_compo.event_id),
        {
            "compos": [
                {
                    "id": upcoming_compo.id,
                    "compo_start": _dt(2025, 1, 15, 19, 0).isoformat(),
                    "expected": {"compo_start": "2025-01-15T18:00:00.123Z"},
                }
            ]
        },
        format="json",
    )

    assert response.status_code == 200
    upcoming_compo.refresh_from_db()
    assert upcoming_compo.compo_start == _dt(2025, 1, 15, 19, 0)


@pytest.mark.django_db
@pytest.mark.parametrize(
    "section,fixture_name,model",
    [
        ("competitions", "competition", Competition),
        ("program_events", "program_event", ProgrammeEvent),
    ],
)
def test_optional_end_set_by_someone_else_is_a_conflict(
    request, staff_api_client, schedule_change, section, fixture_name, model
):
    """A cleared end that someone else has since set is a conflict too."""
    obj = request.getfixturevalue(fixture_name)
    model.objects.filter(pk=obj.pk).update(end=None)
    obj.refresh_from_db()
    body = schedule_change(obj, end=_dt(2025, 1, 15, 23, 0))
    model.objects.filter(pk=obj.pk).update(end=_dt(2025, 1, 15, 22, 0))

    response = staff_api_client.patch(get_url(obj.event_id), {section: [body]}, format="json")

    assert response.status_code == 409
    assert [item["id"] for item in response.data["conflicts"][section]] == [obj.id]
    assert model.objects.get(pk=obj.pk).end == _dt(2025, 1, 15, 22, 0)
