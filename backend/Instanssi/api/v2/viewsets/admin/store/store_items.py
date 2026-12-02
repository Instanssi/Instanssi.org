import logging
import secrets
from pathlib import Path

from django.core.files import File
from django.db import transaction
from django.db.models import QuerySet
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
from Instanssi.api.v2.serializers.admin.store import StoreItemSerializer
from Instanssi.api.v2.utils.base import IsSuperUser, PermissionViewSet
from Instanssi.kompomaatti.models import Event
from Instanssi.store.models import StoreItem, StoreItemVariant

logger = logging.getLogger(__name__)


class StoreItemViewSet(PermissionViewSet):
    """Staff viewset for managing store items."""

    parser_classes = (MultiPartParser, FormParser)
    queryset = StoreItem.objects.all()
    serializer_class = StoreItemSerializer  # type: ignore[assignment]
    ordering_fields = ("id", "event", "name", "price", "max", "sort_index")
    search_fields = ("name", "description")
    filterset_fields = ("event", "available", "is_ticket", "is_secret")

    def get_queryset(self) -> QuerySet[StoreItem]:
        """Filter store items by event."""
        event_id = int(self.kwargs["event_pk"])
        return self.queryset.filter(event_id=event_id).order_by("sort_index")

    def perform_create(self, serializer: BaseSerializer[StoreItem]) -> None:  # type: ignore[override]
        """Set event from URL when creating."""
        serializer.save(event_id=int(self.kwargs["event_pk"]))

    def perform_destroy(self, instance: StoreItem) -> None:  # type: ignore[override]
        """Prevent deletion of store items that have been sold."""
        if instance.num_sold() > 0:
            raise serializers.ValidationError(
                {"detail": _("Cannot delete a store item that has sold units.")}
            )
        super().perform_destroy(instance)

    @staticmethod
    def _copy_image(source: StoreItem, target: StoreItem) -> None:
        """Copy the source item's image to a new file for the target item.

        Both items must have their own file: django-cleanup deletes an item's
        image file when the item is deleted or its image is replaced.
        """
        if not source.imagefile_original:
            return
        try:
            with source.imagefile_original.open("rb") as handle:
                # Stored names look like "slug.2025.guid.png"; pass only the slug and the real
                # extension, or upload_to keeps the old year and guid as part of the extension.
                path = Path(source.imagefile_original.name or "image.png")
                name = f"{path.name.split('.')[0] or 'image'}{path.suffix}"
                target.imagefile_original.save(name, File(handle), save=False)
        except OSError:
            logger.warning("Image of store item %d is missing, importing without it", source.pk)

    @extend_schema(
        request=EventImportSerializer,
        responses={201: StoreItemSerializer(many=True)},
        summary="Import store items from another event",
        description=(
            "Copies the selected store items of the source event into this event, together with "
            "their variants and images. Copied items are not available for purchase, and secret "
            "items get a new random secret key. time_offset_hours is ignored. Superusers only."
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
        """Copy store items from another event into this one."""
        target_event = get_object_or_404(Event, pk=event_pk)
        request_serializer = EventImportSerializer(data=request.data, context={"target_event": target_event})
        request_serializer.is_valid(raise_exception=True)
        source_event = request_serializer.validated_data["source_event"]
        ids = request_serializer.validated_data["ids"]

        sources = list(
            StoreItem.objects.filter(event=source_event, pk__in=ids)
            .prefetch_related("storeitemvariant_set")
            .order_by("pk")
        )
        if len(sources) != len(ids):
            raise serializers.ValidationError(
                {"ids": [_("Some of the store items were not found in the source event.")]}
            )

        with transaction.atomic():
            created = []
            for source in sources:
                item = StoreItem(
                    event=target_event,
                    name=source.name,
                    description=source.description,
                    price=source.price,
                    max=source.max,
                    available=False,
                    max_per_order=source.max_per_order,
                    sort_index=source.sort_index,
                    discount_amount=source.discount_amount,
                    discount_percentage=source.discount_percentage,
                    is_ticket=source.is_ticket,
                    is_secret=source.is_secret,
                    # Secret links from the old event must not reveal the new item
                    secret_key=secrets.token_urlsafe(12) if source.is_secret else source.secret_key,
                )
                self._copy_image(source, item)
                item.save()
                StoreItemVariant.objects.bulk_create(
                    StoreItemVariant(item=item, name=variant.name)
                    for variant in source.storeitemvariant_set.all()
                )
                created.append(item)
        serializer = self.get_serializer(created, many=True)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
