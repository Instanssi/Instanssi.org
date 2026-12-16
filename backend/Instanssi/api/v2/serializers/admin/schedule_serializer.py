from typing import Any

from django.utils.translation import gettext as _
from rest_framework import serializers

from Instanssi.ext_programme.models import ProgrammeEvent
from Instanssi.kompomaatti.models import Competition, Compo

# More than any event has; keeps a single request bounded.
MAX_SCHEDULE_ITEMS = 500
# Largest primary key the database can hold; larger ids would make the lookup crash.
MAX_ID = 2**63 - 1


class CompoTimesSerializerBase(serializers.Serializer[Any]):
    adding_end = serializers.DateTimeField(required=False)
    editing_end = serializers.DateTimeField(required=False)
    compo_start = serializers.DateTimeField(required=False)
    voting_end = serializers.DateTimeField(required=False)


class CompetitionTimesSerializerBase(serializers.Serializer[Any]):
    participation_end = serializers.DateTimeField(required=False)
    start = serializers.DateTimeField(required=False)
    end = serializers.DateTimeField(required=False, allow_null=True)


class ProgramEventTimesSerializerBase(serializers.Serializer[Any]):
    start = serializers.DateTimeField(required=False)
    end = serializers.DateTimeField(required=False, allow_null=True)


class CompoExpectedTimesSerializer(CompoTimesSerializerBase):
    """Times of a compo as the client last saw them."""


class CompetitionExpectedTimesSerializer(CompetitionTimesSerializerBase):
    """Times of a competition as the client last saw them."""


class ProgramEventExpectedTimesSerializer(ProgramEventTimesSerializerBase):
    """Times of a program event as the client last saw them."""


def _check_expected(attrs: dict[str, Any]) -> dict[str, Any]:
    """Require an expected value for exactly the times that are being changed."""
    changed = {key for key in attrs if key not in ("id", "expected")}
    expected = set(attrs.get("expected", {}))
    if changed != expected:
        raise serializers.ValidationError(
            {"expected": [_("Give the current value of exactly the times being changed.")]}
        )
    return attrs


class CompoTimesUpdateSerializer(CompoTimesSerializerBase):
    """
    New times of one compo. Only the given times are changed. `expected` holds the current
    value of each of them as the client saw it, to detect changes made by someone else.
    """

    id = serializers.IntegerField(min_value=1, max_value=MAX_ID)
    expected = CompoExpectedTimesSerializer(required=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        return _check_expected(attrs)


class CompetitionTimesUpdateSerializer(CompetitionTimesSerializerBase):
    """
    New times of one competition. Only the given times are changed. `expected` holds the
    current value of each of them as the client saw it, to detect changes made by someone else.
    """

    id = serializers.IntegerField(min_value=1, max_value=MAX_ID)
    expected = CompetitionExpectedTimesSerializer(required=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        return _check_expected(attrs)


class ProgramEventTimesUpdateSerializer(ProgramEventTimesSerializerBase):
    """
    New times of one program event. Only the given times are changed. `expected` holds the
    current value of each of them as the client saw it, to detect changes made by someone else.
    """

    id = serializers.IntegerField(min_value=1, max_value=MAX_ID)
    expected = ProgramEventExpectedTimesSerializer(required=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        return _check_expected(attrs)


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


class ScheduleConflictSerializer(serializers.Serializer[Any]):
    """
    Response when an item was changed by someone else since the client loaded it: nothing was
    saved, and `conflicts` holds the current times of the items that changed.
    """

    conflicts = ScheduleSerializer()
