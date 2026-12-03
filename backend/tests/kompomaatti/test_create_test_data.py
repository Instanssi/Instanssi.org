from io import StringIO

import pytest
from django.core.management import call_command
from django.test import override_settings

from Instanssi.ext_programme.models import ProgrammeEvent
from Instanssi.kompomaatti.models import Competition, Compo
from Instanssi.users.models import User


def run_command() -> None:
    with override_settings(DEBUG=True):
        call_command("create_test_data", stdout=StringIO(), stderr=StringIO())


@pytest.mark.django_db
def test_create_test_data_gives_limited_users_their_permissions():
    run_command()

    viewer = User.objects.get(username="viewer")
    compo_admin = User.objects.get(username="compoadmin")
    no_perms = User.objects.get(username="noperms")
    assert viewer.is_staff and not viewer.is_superuser
    assert viewer.has_perm("kompomaatti.view_compo")
    assert viewer.has_perm("store.view_storetransaction")
    assert not viewer.has_perm("kompomaatti.change_compo")
    assert compo_admin.has_perm("kompomaatti.change_compo")
    assert compo_admin.has_perm("kompomaatti.view_event")
    assert not compo_admin.has_perm("kompomaatti.change_event")
    assert not compo_admin.has_perm("store.view_storeitem")
    assert no_perms.is_staff
    assert no_perms.get_all_permissions() == set()


@pytest.mark.django_db
def test_create_test_data_fills_instanssi_2027():
    run_command()

    assert Compo.objects.filter(event_id=27).count() == 3
    assert Competition.objects.filter(event_id=27).count() == 2
    assert ProgrammeEvent.objects.filter(event_id=27).exists()


@pytest.mark.django_db
def test_create_test_data_can_run_twice():
    run_command()
    run_command()

    assert User.objects.filter(username="viewer").count() == 1
    assert User.objects.get(username="viewer").groups.count() == 1
    assert Compo.objects.filter(event_id=27).count() == 3
