from typing import Optional
from sqlalchemy.orm import Session

from ..models import NGONotification


def create_ngo_notification(
    db: Session,
    *,
    event_type: str,
    title: str,
    message: str,
    hazard_id: Optional[int] = None,
    actor_user_id: Optional[int] = None,
    actor_name: str = "System",
    actor_role: str = "SYSTEM",
) -> NGONotification:
    """Record an in-app notification for NGO coordinators and administrators."""
    notif = NGONotification(
        hazard_id=hazard_id,
        actor_user_id=actor_user_id,
        actor_name=actor_name[:120],
        actor_role=actor_role[:40],
        event_type=event_type[:60],
        title=title[:200],
        message=message,
        is_read=False,
    )
    db.add(notif)
    return notif
