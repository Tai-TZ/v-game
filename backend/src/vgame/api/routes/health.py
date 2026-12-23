from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]


# HEAD: what free uptime monitors send (docs/deploy.md).
@router.head("/health", include_in_schema=False)
@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    # Content is validated at startup, so a running process is a serving process.
    return HealthResponse(status="ok")
