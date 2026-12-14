from typing import Dict, List, Set
from fastapi import HTTPException, status
from ..models import RepairStatus, UserRole, VerificationStatus

# Full lifecycle specified in Section 3:
# NEW_REPORT -> AI_ANALYSED -> PENDING_VERIFICATION -> VERIFIED
# -> INSPECTION_ASSIGNED -> REPAIR_IN_PROGRESS -> REPAIR_EVIDENCE_SUBMITTED -> RESOLVED
ALLOWED_TRANSITIONS: Dict[RepairStatus, Set[RepairStatus]] = {
    RepairStatus.NEW_REPORT: {
        RepairStatus.AI_ANALYSED,
        RepairStatus.PENDING_VERIFICATION,
        RepairStatus.VERIFIED,
        RepairStatus.REJECTED,
        RepairStatus.DUPLICATE,
    },
    RepairStatus.AI_ANALYSED: {
        RepairStatus.PENDING_VERIFICATION,
        RepairStatus.VERIFIED,
        RepairStatus.REJECTED,
        RepairStatus.DUPLICATE,
    },
    RepairStatus.PENDING_VERIFICATION: {
        RepairStatus.VERIFIED,
        RepairStatus.REJECTED,
        RepairStatus.DUPLICATE,
    },
    RepairStatus.VERIFIED: {
        RepairStatus.INSPECTION_ASSIGNED,
        RepairStatus.REPAIR_IN_PROGRESS,
        RepairStatus.REJECTED,
        RepairStatus.DUPLICATE,
    },
    RepairStatus.INSPECTION_ASSIGNED: {
        RepairStatus.REPAIR_IN_PROGRESS,
        RepairStatus.REPAIR_EVIDENCE_SUBMITTED,
        RepairStatus.VERIFIED,
    },
    RepairStatus.REPAIR_IN_PROGRESS: {
        RepairStatus.REPAIR_EVIDENCE_SUBMITTED,
        RepairStatus.RESOLVED,
    },
    RepairStatus.REPAIR_EVIDENCE_SUBMITTED: {
        RepairStatus.RESOLVED,
        RepairStatus.REPAIR_IN_PROGRESS,
    },
    RepairStatus.RESOLVED: {
        RepairStatus.PENDING_VERIFICATION,  # Can be reopened if hazard recurs
    },
    RepairStatus.REJECTED: {
        RepairStatus.PENDING_VERIFICATION,
    },
    RepairStatus.DUPLICATE: set(),
}

# Role permissions for target status transitions
ROLE_ALLOWED_TARGETS: Dict[UserRole, Set[RepairStatus]] = {
    UserRole.COMMUTER: set(),
    UserRole.VOLUNTEER: {
        RepairStatus.REPAIR_IN_PROGRESS,
        RepairStatus.REPAIR_EVIDENCE_SUBMITTED,
    },
    UserRole.NGO_COORDINATOR: {
        RepairStatus.PENDING_VERIFICATION,
        RepairStatus.VERIFIED,
        RepairStatus.INSPECTION_ASSIGNED,
        RepairStatus.REPAIR_IN_PROGRESS,
        RepairStatus.REPAIR_EVIDENCE_SUBMITTED,
        RepairStatus.RESOLVED,
        RepairStatus.REJECTED,
        RepairStatus.DUPLICATE,
    },
    UserRole.ADMIN: set(RepairStatus),
}


def validate_status_transition(
    current: RepairStatus,
    target: RepairStatus,
    role: UserRole,
) -> None:
    if current == target:
        return

    allowed_next = ALLOWED_TRANSITIONS.get(current, set())
    if target not in allowed_next:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid lifecycle transition from {current.value} to {target.value}. "
            f"Allowed next states: {[s.value for s in sorted(allowed_next, key=lambda x: x.value)]}",
        )

    role_targets = ROLE_ALLOWED_TARGETS.get(role, set())
    if target not in role_targets:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role {role.value} is not authorized to transition hazard to {target.value}.",
        )


def sync_verification_from_repair(repair_status: RepairStatus) -> VerificationStatus:
    if repair_status in {
        RepairStatus.VERIFIED,
        RepairStatus.INSPECTION_ASSIGNED,
        RepairStatus.REPAIR_IN_PROGRESS,
        RepairStatus.REPAIR_EVIDENCE_SUBMITTED,
        RepairStatus.RESOLVED,
    }:
        return VerificationStatus.VERIFIED
    if repair_status == RepairStatus.REJECTED:
        return VerificationStatus.REJECTED
    if repair_status == RepairStatus.DUPLICATE:
        return VerificationStatus.DUPLICATE
    if repair_status == RepairStatus.AI_ANALYSED:
        return VerificationStatus.AI_ANALYSED
    if repair_status == RepairStatus.NEW_REPORT:
        return VerificationStatus.NEW_REPORT
    return VerificationStatus.PENDING_VERIFICATION


def get_allowed_next_statuses(current: RepairStatus, role: UserRole) -> List[str]:
    allowed = ALLOWED_TRANSITIONS.get(current, set())
    role_allowed = ROLE_ALLOWED_TARGETS.get(role, set())
    return sorted([s.value for s in allowed.intersection(role_allowed)])
