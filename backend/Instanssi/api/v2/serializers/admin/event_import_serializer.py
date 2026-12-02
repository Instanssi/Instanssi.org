from typing import Any

from django.utils.translation import gettext as _
from rest_framework import serializers

from Instanssi.kompomaatti.models import Event

# Ten years in either direction is plenty for moving things between events.
MAX_TIME_OFFSET_HOURS = 10 * 366 * 24


class EventImportSerializer(serializers.Serializer[Any]):
    """Request body for the import-from-event actions."""

    source_event = serializers.PrimaryKeyRelatedField(queryset=Event.objects.all())
    ids = serializers.ListField(
        child=serializers.IntegerField(),
        min_length=1,
        max_length=500,
        help_text="IDs of the objects in the source event to copy.",
    )
    time_offset_hours = serializers.IntegerField(
        default=0,
        min_value=-MAX_TIME_OFFSET_HOURS,
        max_value=MAX_TIME_OFFSET_HOURS,
        help_text=(
            "Hours to add to every datetime field of the copied objects. "
            "Applied in local wall-clock time, so times stay the same across DST changes."
        ),
    )

    def validate_source_event(self, value: Event) -> Event:
        # The views pass the event being imported into as context["target_event"]
        if value.pk == self.context["target_event"].pk:
            raise serializers.ValidationError(_("Source event must be different from the target event."))
        return value

    def validate_ids(self, value: list[int]) -> list[int]:
        return list(dict.fromkeys(value))  # Drop duplicates, keep order
