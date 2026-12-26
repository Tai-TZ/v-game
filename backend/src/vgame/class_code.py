"""The class code (docs/content/scenarios/daily-shift.md §3.4): one code a whole class shares, in
front of everything that can spend the class's AI calls or hold the server's one run slot.

It says "someone from the class", never who: there are no accounts before T2.

ponytail: wrong codes are not counted or slowed down. Locking a code everyone shares would let one
stranger lock the class out, and slowing only the wrong ones still tells a guesser which one is
right. What stops guessing is the code itself: 8 random characters (docs/deploy.md makes one).
"""

import hmac
import re
from typing import Final, Literal

from pydantic import SecretStr

Refusal = Literal["class_code_missing", "class_code_wrong"]

REFUSED_VI: Final[dict[Refusal, str]] = {
    "class_code_missing": "Cần mã lớp để chạy AI. Nhập mã giảng viên đưa cho lớp.",
    "class_code_wrong": "Mã lớp chưa khớp. Xem lại từng ký tự, hoặc hỏi giảng viên mã đang dùng.",
}
# What the setting must be once `normal`: typed on any keyboard, sent in any header.
USABLE: Final = re.compile(r"[a-z0-9]{8,32}")
# The header as typed, spaces and hyphens included.
MAX_TYPED: Final = 64


def normal(code: str) -> str:
    """The code as it is compared: capitals, spaces and hyphens only help a person read it."""
    return re.sub(r"[\s-]", "", code).lower()


def refusal(expected: SecretStr | None, typed: str | None) -> Refusal | None:
    """Why a request may not go on; None when it may, because no code is set or this is it."""
    if expected is None:
        return None
    given = normal(typed or "")
    if not given:
        return "class_code_missing"
    right = hmac.compare_digest(given.encode(), expected.get_secret_value().encode())
    return None if right else "class_code_wrong"
