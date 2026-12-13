"""A file sliced for another model is refused for a named printer only where a Bambu Lab printer is involved."""

import pytest

from backend.app.utils.printer_models import named_printer_mismatch_message


@pytest.mark.parametrize(
    ("sliced_for", "printer"),
    [
        # Other makers' names are free text: the slicer's and the user's differ.
        ("Voron 2.4 300", "Voron 2.4"),
        ("Creality K1 Max", "K1"),
        ("X1C", "X1C"),
        ("Bambu Lab X1 Carbon", "X1C"),
        (None, "X1C"),
        ("Voron 2.4", None),
    ],
)
def test_accepted(sliced_for, printer):
    assert named_printer_mismatch_message(sliced_for, printer) is None


@pytest.mark.parametrize(
    ("sliced_for", "printer"),
    [("A1", "X1C"), ("X1C", "Voron 2.4"), ("Creality K1 Max", "P1S")],
)
def test_refused(sliced_for, printer):
    assert named_printer_mismatch_message(sliced_for, printer)
