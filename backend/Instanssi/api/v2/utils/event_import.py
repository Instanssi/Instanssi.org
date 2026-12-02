"""Time handling for the import-from-event admin actions."""

from datetime import datetime, timedelta

from django.utils import timezone


def shift_datetime(value: datetime, offset: timedelta) -> datetime:
    """Move a datetime by the offset in local wall-clock time.

    Adding a timedelta to an aware datetime with a ZoneInfo timezone keeps the
    wall-clock time and recomputes the UTC offset, so e.g. 18:00 in winter
    stays 18:00 when moved to summer.
    """
    return timezone.localtime(value) + offset
