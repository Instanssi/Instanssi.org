from datetime import timedelta
from typing import Any

from django.db import transaction
from django.db.models import QuerySet
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.decorators import action
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer

from Instanssi.api.v2.serializers.admin import EventImportSerializer
from Instanssi.api.v2.serializers.admin.kompomaatti import CompoSerializer
from Instanssi.api.v2.utils.base import IsSuperUser, PermissionViewSet
from Instanssi.api.v2.utils.event_import import shift_datetime
from Instanssi.kompomaatti.models import Compo, Entry, Event

IMAGE_FORMATS = {"png", "jpg", "jpeg"}


class CompoViewSet(PermissionViewSet):
    """Staff viewset for managing compos."""

    queryset = Compo.objects.all()
    serializer_class = CompoSerializer  # type: ignore[assignment]
    ordering_fields = (
        "id",
        "event",
        "name",
        "adding_end",
        "compo_start",
        "voting_end",
        "active",
    )
    search_fields = ("name", "description")
    filterset_fields = (
        "active",
        "show_voting_results",
        "hide_from_archive",
        "hide_from_frontpage",
    )

    def get_queryset(self) -> QuerySet[Compo]:
        """Filter compos by event from URL."""
        event_id = int(self.kwargs["event_pk"])
        return self.queryset.filter(event_id=event_id)

    @staticmethod
    def _validate_thumbnail_pref(data: dict[str, Any]) -> None:
        """Validate that automatic thumbnails are only used with image-only formats."""
        thumbnail_pref = data.get("thumbnail_pref")
        formats = data.get("formats")
        if thumbnail_pref == 1 and formats is not None:
            format_list = [f.strip().lower() for f in formats.split("|") if f.strip()]
            if not all(f in IMAGE_FORMATS for f in format_list):
                raise serializers.ValidationError(
                    {
                        "thumbnail_pref": [
                            _("Automatic thumbnails require image-only entry formats (png, jpg).")
                        ]
                    }
                )

    def perform_create(self, serializer: BaseSerializer[Compo]) -> None:  # type: ignore[override]
        """Set event from URL when creating."""
        self._validate_thumbnail_pref(serializer.validated_data)
        serializer.save(event_id=int(self.kwargs["event_pk"]))

    def perform_update(self, serializer: BaseSerializer[Compo]) -> None:  # type: ignore[override]
        """Validate thumbnail settings on update."""
        assert serializer.instance is not None
        merged = {
            "thumbnail_pref": serializer.instance.thumbnail_pref,
            "formats": serializer.instance.formats,
        }
        merged.update(serializer.validated_data)
        self._validate_thumbnail_pref(merged)
        serializer.save()

    def perform_destroy(self, instance: Compo) -> None:  # type: ignore[override]
        """Prevent deletion of compos that have entries."""
        if Entry.objects.filter(compo=instance).exists():
            raise serializers.ValidationError({"detail": _("Cannot delete a compo that has entries.")})
        super().perform_destroy(instance)

    @extend_schema(
        request=EventImportSerializer,
        responses={201: CompoSerializer(many=True)},
        summary="Import compos from another event",
        description=(
            "Copies the selected compos of the source event into this event. "
            "All datetime fields are moved by time_offset_hours. Copied compos are inactive and their "
            "voting results are hidden. "
            "Entries are not copied. Superusers only."
        ),
    )
    @action(
        detail=False,
        methods=["post"],
        url_path="import",
        parser_classes=[JSONParser],
        filter_backends=[],
        pagination_class=None,
        permission_classes=[IsAdminUser, IsSuperUser],
    )
    def import_from_event(self, request: Request, event_pk: int = 0) -> Response:
        """Copy compos from another event into this one."""
        target_event = get_object_or_404(Event, pk=event_pk)
        request_serializer = EventImportSerializer(data=request.data, context={"target_event": target_event})
        request_serializer.is_valid(raise_exception=True)
        source_event = request_serializer.validated_data["source_event"]
        ids = request_serializer.validated_data["ids"]
        offset = timedelta(hours=request_serializer.validated_data["time_offset_hours"])

        sources = list(Compo.objects.filter(event=source_event, pk__in=ids).order_by("pk"))
        if len(sources) != len(ids):
            raise serializers.ValidationError(
                {"ids": [_("Some of the compos were not found in the source event.")]}
            )

        with transaction.atomic():
            created = [
                Compo.objects.create(
                    event=target_event,
                    name=source.name,
                    description=source.description,
                    adding_end=shift_datetime(source.adding_end, offset),
                    editing_end=shift_datetime(source.editing_end, offset),
                    compo_start=shift_datetime(source.compo_start, offset),
                    voting_end=shift_datetime(source.voting_end, offset),
                    entry_sizelimit=source.entry_sizelimit,
                    source_sizelimit=source.source_sizelimit,
                    imagefile_sizelimit=source.imagefile_sizelimit,
                    formats=source.formats,
                    source_formats=source.source_formats,
                    image_formats=source.image_formats,
                    active=False,
                    show_voting_results=False,
                    entry_view_type=source.entry_view_type,
                    hide_from_archive=source.hide_from_archive,
                    hide_from_frontpage=source.hide_from_frontpage,
                    thumbnail_pref=source.thumbnail_pref,
                )
                for source in sources
            ]
        serializer = self.get_serializer(created, many=True)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
