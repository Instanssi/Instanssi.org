from decimal import Decimal
from pathlib import Path

import pytest

from Instanssi.store.models import StoreItem, StoreItemVariant


def get_import_url(event_id):
    return f"/api/v2/admin/event/{event_id}/store/items/import/"


@pytest.fixture
def store_staff_api_client(api_client, create_user, password):
    """Staff with all store item and variant permissions, but not a superuser."""
    permissions = [
        "store.view_storeitem",
        "store.add_storeitem",
        "store.change_storeitem",
        "store.delete_storeitem",
        "store.view_storeitemvariant",
        "store.add_storeitemvariant",
    ]
    user = create_user(is_staff=True, permissions=permissions)
    api_client.login(username=user.username, password=password)
    yield api_client
    api_client.logout()


@pytest.mark.django_db
@pytest.mark.parametrize(
    "client_fixture,status",
    [
        ("api_client", 401),
        ("auth_client", 403),
        ("store_staff_api_client", 403),
        ("non_staff_super_api_client", 403),
    ],
)
def test_store_item_import_requires_superuser(request, client_fixture, status, other_event, store_item):
    """Only superusers can import store items; staff with all store permissions get 403, as do superusers without staff status."""
    client = request.getfixturevalue(client_fixture)
    req = client.post(
        get_import_url(other_event.id),
        {"source_event": store_item.event_id, "ids": [store_item.id]},
        format="json",
    )
    assert req.status_code == status
    assert not StoreItem.objects.filter(event=other_event).exists()


@pytest.mark.django_db
def test_superuser_can_import_store_items(super_api_client, other_event, store_item):
    """Imported items are copies that are not yet available for purchase."""
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": store_item.event_id, "ids": [store_item.id], "time_offset_hours": 1234},
        format="json",
    )
    assert req.status_code == 201
    copy = StoreItem.objects.get(event=other_event)
    assert [i["id"] for i in req.data] == [copy.id]
    assert copy.name == store_item.name
    assert copy.description == store_item.description
    assert copy.price == Decimal("20.00")
    assert copy.max == 50
    assert copy.max_per_order == 5
    assert copy.is_ticket is True
    assert copy.available is False
    assert copy.is_secret is False
    assert copy.secret_key == ""
    store_item.refresh_from_db()
    assert store_item.available is True


@pytest.mark.django_db(transaction=True)
def test_store_item_import_copies_image_to_new_file(super_api_client, other_event, store_item):
    """The copy gets its own image file and the source file is kept."""
    storage = store_item.imagefile_original.storage
    source_name = store_item.imagefile_original.name
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": store_item.event_id, "ids": [store_item.id]},
        format="json",
    )
    assert req.status_code == 201
    copy = StoreItem.objects.get(event=other_event)
    assert copy.imagefile_original.name != source_name
    # "slug.year.guid.png": the source's year and guid must not pile up in the new name
    source_slug = Path(source_name).name.split(".")[0]
    slug, _year, _guid, ext = Path(copy.imagefile_original.name).name.split(".")
    assert (slug, ext) == (source_slug, "png")
    assert storage.exists(copy.imagefile_original.name)
    assert storage.exists(source_name)
    assert req.data[0]["imagefile_original_url"] is not None

    # Deleting the copy (django-cleanup removes its file) must not touch the source image
    copy_name = copy.imagefile_original.name
    copy.delete()
    assert not storage.exists(copy_name)
    assert storage.exists(source_name)


@pytest.mark.django_db
def test_store_item_import_without_image_file_on_disk(super_api_client, other_event, store_item):
    """An item whose image file is missing is imported without an image."""
    store_item.imagefile_original.storage.delete(store_item.imagefile_original.name)
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": store_item.event_id, "ids": [store_item.id]},
        format="json",
    )
    assert req.status_code == 201
    assert not StoreItem.objects.get(event=other_event).imagefile_original


@pytest.mark.django_db
def test_store_item_import_generates_new_secret_key(super_api_client, other_event, hidden_item):
    """Secret items get a new random secret key."""
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": hidden_item.event_id, "ids": [hidden_item.id]},
        format="json",
    )
    assert req.status_code == 201
    copy = StoreItem.objects.get(event=other_event)
    assert copy.is_secret is True
    assert copy.secret_key not in ("", "kissa")
    assert len(copy.secret_key) >= 16


@pytest.mark.django_db
def test_store_item_import_copies_variants(
    super_api_client, other_event, variant_item, store_item_variant, store_item_variant2
):
    """Variants are copied together with their item."""
    req = super_api_client.post(
        get_import_url(other_event.id),
        {"source_event": variant_item.event_id, "ids": [variant_item.id]},
        format="json",
    )
    assert req.status_code == 201
    copy = StoreItem.objects.get(event=other_event)
    assert sorted(StoreItemVariant.objects.filter(item=copy).values_list("name", flat=True)) == ["S", "XXL"]
    assert StoreItemVariant.objects.filter(item=variant_item).count() == 2
