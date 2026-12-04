import hmac
from dataclasses import dataclass
from typing import Annotated

from fastapi import Header, HTTPException, status


@dataclass(frozen=True)
class WorkspacePrincipal:
    workspace_id: str
    key_id: str


@dataclass(frozen=True)
class RegisteredModel:
    model_id: str
    owner_workspace_id: str
    is_public: bool = False


# Temporary in-memory stores for the first vertical slice (replaced by PostgreSQL later).
_API_KEYS: dict[str, WorkspacePrincipal] = {
    "rmm_ws_alpha_key": WorkspacePrincipal(workspace_id="ws-alpha", key_id="key-alpha-1"),
    "rmm_ws_beta_key": WorkspacePrincipal(workspace_id="ws-beta", key_id="key-beta-1"),
}

_MODELS: dict[str, RegisteredModel] = {
    "private-echo-v1": RegisteredModel(
        model_id="private-echo-v1",
        owner_workspace_id="ws-alpha",
        is_public=False,
    ),
}


def require_workspace(
    authorization: Annotated[str | None, Header()] = None,
) -> WorkspacePrincipal:
    """Validate Bearer API key and return the owning workspace principal."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = authorization.removeprefix("Bearer ").strip()
    for stored_key, principal in _API_KEYS.items():
        if hmac.compare_digest(token, stored_key):
            return principal

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid workspace API key",
        headers={"WWW-Authenticate": "Bearer"},
    )


def authorize_model_access(model_id: str, principal: WorkspacePrincipal) -> RegisteredModel:
    """Enforce workspace ownership on private models before inference runs."""
    model = _MODELS.get(model_id)
    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_id}' not found",
        )

    if not model.is_public and model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Workspace does not have access to this private model",
        )

    return model