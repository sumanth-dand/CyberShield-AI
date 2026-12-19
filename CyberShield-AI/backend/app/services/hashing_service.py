import hashlib
import json
from typing import Any, Dict, Tuple


def compute_canonical_sha256(
    case_id: str,
    comment_id: int,
    post_id: int,
    public_username: str,
    comment_snapshot: str,
    category: str,
    confidence: float,
    evidence_timestamp: str,
) -> Tuple[Dict[str, Any], str]:
    canonical_obj = {
        "case_id": case_id,
        "category": category,
        "comment_id": comment_id,
        "comment_snapshot": comment_snapshot,
        "confidence": round(float(confidence), 4),
        "evidence_timestamp": evidence_timestamp,
        "post_id": post_id,
        "public_username": public_username,
    }
    serialized = json.dumps(canonical_obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()
    return canonical_obj, digest
