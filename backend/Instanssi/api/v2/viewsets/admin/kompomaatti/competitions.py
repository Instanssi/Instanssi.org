from datetime import timedelta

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
from Instanssi.api.v2.serializers.admin.kompomaatti import CompetitionSerializer
from Instanssi.api.v2.utils.base import IsSuperUser, PermissionViewSet
from Instanssi.api.v2.utils.event_import import shift_datetime
from Instanssi.kompomaatti.models import Competition, CompetitionParticipation, Event


class CompetitionViewSet(PermissionViewSet):
    """Staff viewset for managing competitions."""

    queryset = Competition.objects.all()
    serializer_class = CompetitionSerializer  # type: ignore[assignment]
    ordering_fields = ("id", "event", "name", "participation_end", "start", "end", "active")
    search_fields = ("name", "description")
    filterset_fields = ("active", "show_results", "hide_from_archive")

    def get_queryset(self) -> QuerySet[Competition]:
        """Filter competitions by event from URL."""
        event_id = int(self.kwargs["event_pk"])
        return self.queryset.filter(event_id=event_id)

    def perform_create(self, serializer: BaseSerializer[Competition]) -> None:  # type: ignore[override]
        """Set event from URL when creating."""
        serializer.save(event_id=int(self.kwargs["event_pk"]))

    def perform_destroy(self, instance: Competition) -> None:  # type: ignore[override]
        """Prevent deletion of competitions that have participations."""
        if CompetitionParticipation.objects.filter(competition=instance).exists():
            raise serializers.ValidationError(
                {"detail": _("Cannot delete a competition that has participations.")}
            )
        super().perform_destroy(instance)

    @extend_schema(
        request=EventImportSerializer,
        responses={201: CompetitionSerializer(many=True)},
        summary="Import competitions from another event",
        description=(
            "Copies the selected competitions of the source event into this event. "
            "All datetime fields are moved by time_offset_hours. Copied competitions are inactive and "
            "their results are hidden. "
            "Participations are not copied. Superusers only."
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
        """Copy competitions from another event into this one."""
        target_event = get_object_or_404(Event, pk=event_pk)
        request_serializer = EventImportSerializer(data=request.data, context={"target_event": target_event})
        request_serializer.is_valid(raise_exception=True)
        source_event = request_serializer.validated_data["source_event"]
        ids = request_serializer.validated_data["ids"]
        offset = timedelta(hours=request_serializer.validated_data["time_offset_hours"])

        sources = list(Competition.objects.filter(event=source_event, pk__in=ids).order_by("pk"))
        if len(sources) != len(ids):
            raise serializers.ValidationError(
                {"ids": [_("Some of the competitions were not found in the source event.")]}
            )

        with transaction.atomic():
            created = [
                Competition.objects.create(
                    event=target_event,
                    name=source.name,
                    description=source.description,
                    participation_end=shift_datetime(source.participation_end, offset),
                    start=shift_datetime(source.start, offset),
                    end=shift_datetime(source.end, offset) if source.end else None,
                    score_type=source.score_type,
                    score_sort=source.score_sort,
                    show_results=False,
                    active=False,
                    hide_from_archive=source.hide_from_archive,
                )
                for source in sources
            ]
        serializer = self.get_serializer(created, many=True)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
