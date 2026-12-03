from typing import Any

from django.utils.translation import gettext as _
from rest_framework import serializers

from Instanssi.ext_programme.models import ProgrammeEvent
from Instanssi.kompomaatti.models import Competition, Compo

# More than any event has; keeps a single request bounded.
MAX_SCHEDULE_ITEMS = 500
# Largest primary key the database can hold; larger ids would make the lookup crash.
MAX_ID = 2**63 - 1


class CompoTimesUpdateSerializer(serializers.Serializer[Any]):
    """New times of one compo. Only the given times are changed."""

    id = serializers.IntegerField(min_value=1, max_value=MAX_ID)
    adding_end = serializers.DateTimeField(required=False)
    editing_end = serializers.DateTimeField(required=False)
    compo_start = serializers.DateTimeField(required=False)
    voting_end = serializers.DateTimeField(required=False)


class CompetitionTimesUpdateSerializer(serializers.Serializer[Any]):
    """New times of one competition. Only the given times are changed."""

    id = serializers.IntegerField(min_value=1, max_value=MAX_ID)
    participation_end = serializers.DateTimeField(required=False)
    start = serializers.DateTimeField(required=False)
    end = serializers.DateTimeField(required=False, allow_null=True)


class ProgramEventTimesUpdateSerializer(serializers.Serializer[Any]):
    """New times of one program event. Only the given times are changed."""

    id = serializers.IntegerField(min_value=1, max_value=MAX_ID)
    start = serializers.DateTimeField(required=False)
    end = serializers.DateTimeField(required=False, allow_null=True)


def _unique_ids(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ids = [item["id"] for item in items]
    if len(ids) != len(set(ids)):
        raise serializers.ValidationError(_("The same item is listed more than once."))
    return items


class ScheduleUpdateSerializer(serializers.Serializer[Any]):
    """Request body for changing the times of several schedule items at once."""

    compos = serializers.ListField(
        child=CompoTimesUpdateSerializer(), required=False, max_length=MAX_SCHEDULE_ITEMS
    )
    competitions = serializers.ListField(
        child=CompetitionTimesUpdateSerializer(), required=False, max_length=MAX_SCHEDULE_ITEMS
    )
    program_events = serializers.ListField(
        child=ProgramEventTimesUpdateSerializer(), required=False, max_length=MAX_SCHEDULE_ITEMS
    )

    def validate_compos(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return _unique_ids(value)

    def validate_competitions(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return _unique_ids(value)

    def validate_program_events(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return _unique_ids(value)


class CompoTimesSerializer(serializers.ModelSerializer[Compo]):
    class Meta:
        model = Compo
        fields = ("id", "adding_end", "editing_end", "compo_start", "voting_end")
        read_only_fields = fields


class CompetitionTimesSerializer(serializers.ModelSerializer[Competition]):
    class Meta:
        model = Competition
        fields = ("id", "participation_end", "start", "end")
        read_only_fields = fields


class ProgramEventTimesSerializer(serializers.ModelSerializer[ProgrammeEvent]):
    class Meta:
        model = ProgrammeEvent
        fields = ("id", "start", "end")
        read_only_fields = fields


class ScheduleSerializer(serializers.Serializer[Any]):
    """Times of the schedule items that were changed, after the change."""

    compos = CompoTimesSerializer(many=True)
    competitions = CompetitionTimesSerializer(many=True)
    program_events = ProgramEventTimesSerializer(many=True)
