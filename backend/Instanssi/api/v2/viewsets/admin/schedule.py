from dataclasses import dataclass
from typing import Any

from django.db import transaction
from django.db.models import Model
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from Instanssi.api.v2.serializers.admin.schedule_serializer import (
    CompetitionTimesSerializer,
    CompoTimesSerializer,
    ProgramEventTimesSerializer,
    ScheduleSerializer,
    ScheduleUpdateSerializer,
)
from Instanssi.ext_programme.models import ProgrammeEvent
from Instanssi.kompomaatti.models import Competition, Compo, Event


@dataclass(frozen=True)
class _Section:
    """One kind of schedule item: its key in the request, model and changeable time fields."""

    key: str
    model: type[Model]
    fields: tuple[str, ...]
    output: type[serializers.ModelSerializer[Any]]


SECTIONS = (
    _Section(
        "compos",
        Compo,
        ("adding_end", "editing_end", "compo_start", "voting_end"),
        CompoTimesSerializer,
    ),
    _Section(
        "competitions",
        Competition,
        ("participation_end", "start", "end"),
        CompetitionTimesSerializer,
    ),
    _Section("program_events", ProgrammeEvent, ("start", "end"), ProgramEventTimesSerializer),
)


class ScheduleView(APIView):
    """Change the times of compos, competitions and program events of an event at once."""

    permission_classes = [IsAdminUser]
    parser_classes = [JSONParser]

    @staticmethod
    def _check_permissions(request: Request, sections: list[tuple[_Section, list[dict[str, Any]]]]) -> None:
        """Require the change permission of every kind of item in the request."""
        for section, _items in sections:
            meta = section.model._meta
            if not request.user.has_perm(f"{meta.app_label}.change_{meta.model_name}"):
                raise PermissionDenied()

    @extend_schema(
        request=ScheduleUpdateSerializer,
        responses={200: ScheduleSerializer},
        summary="Change schedule times",
        description=(
            "Changes the times of the given compos, competitions and program events of the event. "
            "Only the times given for each item are changed. Either every change is saved or, if any "
            "item is not found in the event, none is. Requires the change permission of each kind of "
            "item in the request. The order of the times is not checked."
        ),
    )
    def patch(self, request: Request, event_pk: int) -> Response:
        event = get_object_or_404(Event, pk=event_pk)
        request_serializer = ScheduleUpdateSerializer(data=request.data)
        request_serializer.is_valid(raise_exception=True)
        sections = [
            (section, request_serializer.validated_data[section.key])
            for section in SECTIONS
            if request_serializer.validated_data.get(section.key)
        ]
        self._check_permissions(request, sections)

        result: dict[str, list[Model]] = {section.key: [] for section in SECTIONS}
        with transaction.atomic():
            # Lock and find every item before changing any of them.
            found: list[tuple[_Section, list[dict[str, Any]], dict[int, Model]]] = []
            for section, items in sections:
                ids = [item["id"] for item in items]
                objects = {
                    obj.pk: obj
                    for obj in section.model.objects.select_for_update().filter(  # type: ignore[attr-defined]
                        event=event, pk__in=ids
                    )
                }
                missing = [pk for pk in ids if pk not in objects]
                if missing:
                    raise serializers.ValidationError(
                        {
                            section.key: [
                                _("Not found in this event: %(ids)s")
                                % {"ids": ", ".join(str(pk) for pk in missing)}
                            ]
                        }
                    )
                found.append((section, items, objects))

            # Save each object on its own, so that the audit log records every change.
            for section, items, objects in found:
                for item in items:
                    obj = objects[item["id"]]
                    changed = [field for field in section.fields if field in item]
                    for field in changed:
                        setattr(obj, field, item[field])
                    if changed:
                        obj.save(update_fields=changed)
                    result[section.key].append(obj)

        response = {section.key: section.output(result[section.key], many=True).data for section in SECTIONS}
        return Response(response)
