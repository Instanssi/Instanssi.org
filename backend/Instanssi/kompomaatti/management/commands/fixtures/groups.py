"""Permissions are `app_label.codename` patterns in fnmatch syntax."""

from typing import Any

_COMPO_MODELS = [
    "compo",
    "entry",
    "alternateentryfile",
    "competition",
    "competitionparticipation",
    "vote",
    "votegroup",
    "ticketvotecode",
    "votecoderequest",
    "livevotingstate",
]

groups: list[dict[str, Any]] = [
    {
        "name": "Viewers",
        "permissions": ["*.view_*"],
    },
    {
        "name": "Compo organizers",
        "permissions": [
            "kompomaatti.view_event",
            *[f"kompomaatti.*_{model}" for model in _COMPO_MODELS],
            "arkisto.view_*",
            "ext_programme.view_programmeevent",
        ],
    },
    {
        "name": "Store managers",
        "permissions": ["kompomaatti.view_event", "store.*"],
    },
    {
        "name": "Programme editors",
        "permissions": [
            "kompomaatti.view_event",
            "kompomaatti.view_compo",
            "kompomaatti.view_competition",
            "ext_programme.*",
            "ext_blog.*",
            "admin_upload.*",
        ],
    },
    {
        "name": "Infodesk",
        "permissions": [
            "kompomaatti.view_event",
            "kompomaatti.view_compo",
            "kompomaatti.view_competition",
            "ext_programme.view_programmeevent",
            "infodesk.*_infodeskaccess",
            "store.view_storeitem",
            "store.view_storeitemvariant",
            "store.view_storetransaction",
            "store.view_transactionitem",
        ],
    },
]
