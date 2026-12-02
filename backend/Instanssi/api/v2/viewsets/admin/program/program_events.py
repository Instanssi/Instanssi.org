import logging
from datetime import timedelta
from pathlib import Path

from django.core.files import File
from django.db import transaction
from django.db.models import QuerySet
from django.db.models.fields.files import FieldFile
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer

from Instanssi.api.v2.serializers.admin import EventImportSerializer
from Instanssi.api.v2.serializers.admin.program import ProgramEventSerializer
from Instanssi.api.v2.utils.base import IsSuperUser, PermissionViewSet
from Instanssi.api.v2.utils.event_import import shift_datetime
from Instanssi.ext_programme.models import ProgrammeEvent
from Instanssi.kompomaatti.models import Event

logger = logging.getLogger(__name__)


class ProgramEventViewSet(PermissionViewSet):
    """Staff viewset for managing program events."""

    parser_classes = (MultiPartParser, FormParser)
    queryset = ProgrammeEvent.objects.all()
    serializer_class = ProgramEventSerializer  # type: ignore[assignment]
    ordering_fields = ("id", "start", "end", "title", "event_type")
    search_fields = ("title", "description", "presenters", "place")
    filterset_fields = ("active", "event_type")

    def get_queryset(self) -> QuerySet[ProgrammeEvent]:
        """Filter program events by event from URL."""
        event_id = int(self.kwargs["event_pk"])
        return self.queryset.filter(event_id=event_id).order_by("start")

    def perform_create(self, serializer: BaseSerializer[ProgrammeEvent]) -> None:  # type: ignore[override]
        """Set event from URL when creating."""
        serializer.save(event_id=int(self.kwargs["event_pk"]))

    @staticmethod
    def _copy_image(source: ProgrammeEvent, source_file: FieldFile, target_file: FieldFile) -> None:
        """Copy an image of the source program event to a new file for the copy.

        Both events must have their own file: django-cleanup deletes an event's
        image files when the event is deleted or its images are replaced.
        """
        if not source_file:
            return
        try:
            with source_file.open("rb") as handle:
                # Stored names look like "slug.2025.guid.png"; pass only the slug and the real
                # extension, or upload_to keeps the old year and guid as part of the extension.
                path = Path(source_file.name or "image.png")
                name = f"{path.name.split('.')[0] or 'image'}{path.suffix}"
                target_file.save(name, File(handle), save=False)
        except OSError:
            logger.warning("Image of program event %d is missing, importing without it", source.pk)

    @extend_schema(
        request=EventImportSerializer,
        responses={201: ProgramEventSerializer(many=True)},
        summary="Import program events from another event",
        description=(
            "Copies the selected program events of the source event into this event, together "
            "with their images. Start and end times are moved by time_offset_hours, and copied "
            "program events are inactive. Superusers only."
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
        """Copy program events from another event into this one."""
        target_event = get_object_or_404(Event, pk=event_pk)
        request_serializer = EventImportSerializer(data=request.data, context={"target_event": target_event})
        request_serializer.is_valid(raise_exception=True)
        source_event = request_serializer.validated_data["source_event"]
        ids = request_serializer.validated_data["ids"]
        offset = timedelta(hours=request_serializer.validated_data["time_offset_hours"])

        sources = list(ProgrammeEvent.objects.filter(event=source_event, pk__in=ids).order_by("pk"))
        if len(sources) != len(ids):
            raise serializers.ValidationError(
                {"ids": [_("Some of the program events were not found in the source event.")]}
            )

        with transaction.atomic():
            created = []
            for source in sources:
                program_event = ProgrammeEvent(
                    event=target_event,
                    start=shift_datetime(source.start, offset),
                    end=shift_datetime(source.end, offset) if source.end else None,
                    description=source.description,
                    title=source.title,
                    presenters=source.presenters,
                    presenters_titles=source.presenters_titles,
                    place=source.place,
                    email=source.email,
                    home_url=source.home_url,
                    twitter_url=source.twitter_url,
                    github_url=source.github_url,
                    facebook_url=source.facebook_url,
                    linkedin_url=source.linkedin_url,
                    wiki_url=source.wiki_url,
                    event_type=source.event_type,
                    active=False,
                )
                self._copy_image(source, source.icon_original, program_event.icon_original)
                self._copy_image(source, source.icon2_original, program_event.icon2_original)
                program_event.save()
                created.append(program_event)
        serializer = self.get_serializer(created, many=True)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
