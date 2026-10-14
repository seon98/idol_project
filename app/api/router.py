from fastapi import APIRouter

from app.api.routes import (
    account,
    admin,
    auth,
    community,
    events,
    experiences,
    health,
    media,
    moderation,
    notifications,
    users,
)

api_router = APIRouter()


api_router.include_router(
    health.router,
    prefix="/health",
    tags=["Health"],
)


api_router.include_router(
    auth.router,
    prefix="/auth",
    tags=["Authentication"],
)

api_router.include_router(users.router, prefix="/users", tags=["Users"])

api_router.include_router(community.router)

api_router.include_router(media.router)
api_router.include_router(notifications.router)
api_router.include_router(events.router)

api_router.include_router(experiences.router)

api_router.include_router(admin.router)

api_router.include_router(moderation.router)

api_router.include_router(account.router)
