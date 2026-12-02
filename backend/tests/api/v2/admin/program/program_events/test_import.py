from datetime import datetime
from pathlib import Path

import pytest
from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile

from Instanssi.ext_programme.models import ProgrammeEvent


def get_import_url(event_id):
    return f"/api/v2/admin/event/{event_id}/program/events/import/"


@pytest.fixture
def source_program_event(event, test_image):
    return ProgrammeEvent.objects.create(
        event=event,
        start=datetime(2025, 1, 15, 18, 0, tzinfo=settings.ZONE_INFO),
        end=datetime(2025, 1, 15, 19, 30, tzinfo=settings.ZONE_INFO),
        title="Opening ceremony",
        description="<p>Welcome</p>",
        presenters="Organizers",
        presenters_titles="Party staff",
        place="Main stage",
        icon_original=SimpleUploadedFile("opening.png", test_image, content_type="image/png"),
        icon2_original=SimpleUploadedFile("logo.png", test_image, content_type="image/png"),
        email="info@example.org",
        home_url="https://example.org/",
        github_url="https://github.com/example",
        event_type=1,
        active=True,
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
def test_program_event_import_requires_superuser(
    request, client_fixture, status, other_event, source_program_event
):
    """Only superusers can import program events; staff with all program event permissions get 403, as do superusers without staff status."""
    client = request.getfixturevalue(client_fixture)
    req = client.post(
        get_import_url(other_event.id),
        {"source_event": source_program_event.event_id, "ids": [source_program_event.id]},
        format="json",
    )
    assert req.status_code == status
    assert not ProgrammeEvent.objects.filter(event=other_event).exists()


@pytest.mark.django_db
def test_superuser_can_import_program_events_with_time_offset(
    super_api_client, other_event, source_program_event
):
    """Imported program events are inactive copies with shifted times."""
    req = super_api_client.post(
        get_import_url(other_event.id),
        {
            "source_event": source_program_event.event_id,
            "ids": [source_program_event.id],
            "time_offset_hours": 7 * 24 + 2,
        },
        format="json",
    )
    assert req.status_code == 201
    copy = ProgrammeEvent.objects.get(event=other_event)
    assert [e["id"] for e in req.data] == [copy.id]
    assert copy.title == "Opening ceremony"
    assert copy.description == "<p>Welcome</p>"
    assert copy.presenters == "Organizers"
    assert copy.presenters_titles == "Party staff"
    assert copy.place == "Main stage"
    assert copy.email == "info@example.org"
    assert copy.home_url == "https://example.org/"
    assert copy.github_url == "https://github.com/example"
    assert copy.event_type == 1
    assert copy.active is False
    assert copy.start == datetime(2025, 1, 22, 20, 0, tzinfo=settings.ZONE_INFO)
    assert copy.end == datetime(2025, 1, 22, 21, 30, tzinfo=settings.ZONE_INFO)
    source_program_event.refresh_from_db()
    assert source_program_event.active is True


@pytest.mark.django_db
def test_program_event_import_keeps_local_time_across_dst(
    super_api_client, other_event, source_program_event
):
    """Moving from winter to summer time keeps the local wall-clock time."""
    req = super_api_client.post(
        get_import_url(other_event.id),
        {
            "source_event": source_program_event.event_id,
            "ids": [source_program_event.id],
            "time_offset_hours": 182 * 24,
        },
        format="json",
    )
    assert req.status_code == 201
    copy = ProgrammeEvent.objects.get(event=other_event)
    # 2025-01-15 18:00 EET (UTC+2) -> 2025-07-16 18:00 EEST (UTC+3)
    assert copy.start.astimezone(settings.ZONE_INFO).hour == 18


@pytest.mark.django_db
def test_program_event_import_keeps_empty_end(super_api_client, other_event, source_program_event):
    """A program event without an end time is copied without one."""
    source_program_event.end = None
    source_program_event.save()
    req = super_api_client.post(
        get_import_url(other_event.id),
        {
            "source_event": source_program_event.event_id,
            "ids": [source_program_event.id],
            "time_offset_hours": 24,
        },
        format="json",
    )
    assert req.status_code == 201
    assert ProgrammeEvent.objects.get(event=other_event).end is None


@pytest.mark.django_db(transaction=True)
def test_program_event_import_copies_images_to_new_files(
    super_api_client, other_event, source_program_event
):
    """The copy gets its own image files and the source files are kept."""
    storage = source_program_event.icon_original.storage
    source_names = [source_program_event.icon_original.name, source_program_event.icon2_original.name]
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": source_program_event.event_id, "ids": [source_program_event.id]},
        format="json",
    )
    assert req.status_code == 201
    copy = ProgrammeEvent.objects.get(event=other_event)
    copy_names = [copy.icon_original.name, copy.icon2_original.name]
    for source_name, copy_name in zip(source_names, copy_names):
        assert copy_name != source_name
        # "slug.year.guid.png": the source's year and guid must not pile up in the new name
        slug, _year, _guid, ext = Path(copy_name).name.split(".")
        assert (slug, ext) == (Path(source_name).name.split(".")[0], "png")
        assert storage.exists(copy_name)

    # Deleting the copy (django-cleanup removes its files) must not touch the source images
    copy.delete()
    for source_name, copy_name in zip(source_names, copy_names):
        assert not storage.exists(copy_name)
        assert storage.exists(source_name)


@pytest.mark.django_db
def test_program_event_import_without_image_files(super_api_client, other_event, source_program_event):
    """Missing or unset images are skipped."""
    source_program_event.icon_original.storage.delete(source_program_event.icon_original.name)
    source_program_event.icon2_original = None
    source_program_event.save()
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": source_program_event.event_id, "ids": [source_program_event.id]},
        format="json",
    )
    assert req.status_code == 201
    copy = ProgrammeEvent.objects.get(event=other_event)
    assert not copy.icon_original
    assert not copy.icon2_original


@pytest.mark.django_db
def test_program_event_import_rejects_ids_from_other_events(
    super_api_client, event, other_event, source_program_event
):
    """IDs that do not belong to the source event are rejected and nothing is created."""
    target_program_event = ProgrammeEvent.objects.create(
        event=other_event, start=source_program_event.start, title="Existing"
    )
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": event.id, "ids": [source_program_event.id, target_program_event.id]},
        format="json",
    )
    assert req.status_code == 400
    assert "ids" in req.data
    assert ProgrammeEvent.objects.filter(event=other_event).count() == 1


@pytest.mark.django_db
def test_program_event_import_rejects_same_event(super_api_client, event, source_program_event):
    """Importing from the event itself is rejected."""
    req = super_api_client.post(
        get_import_url(event.id), {"source_event": event.id, "ids": [source_program_event.id]}, format="json"
    )
    assert req.status_code == 400
    assert "source_event" in req.data


@pytest.mark.django_db
def test_program_event_import_unknown_target_event(super_api_client, source_program_event):
    """Importing into a nonexistent event returns 404."""
    req = super_api_client.post(
        get_import_url(999999),
        {"source_event": source_program_event.event_id, "ids": [source_program_event.id]},
        format="json",
    )
    assert req.status_code == 404
