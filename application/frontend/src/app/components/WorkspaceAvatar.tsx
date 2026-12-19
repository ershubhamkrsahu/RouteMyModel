"use client";

import { useState } from "react";
import { stableHash } from "../lib/visual";

/** Stable geometric workspace artwork generated locally from DiceBear Shapes. */
export default function WorkspaceAvatar({
  workspaceId,
  workspaceName,
  className = "",
}: {
  workspaceId: string;
  workspaceName: string;
  className?: string;
}) {
  const file = `/avatars/shapes-${
    (stableHash(`avatar:${workspaceId}`) % 6) + 1
  }.svg`;
  const [failedFile, setFailedFile] = useState("");
  const initials = (workspaceName || "Workspace").slice(0, 2).toUpperCase();

  if (failedFile === file) {
    return (
      <span className={`avatar ${className}`.trim()} aria-hidden="true">
        {initials}
      </span>
    );
  }
  return (
    <img
      className={`avatar avatar-img ${className}`.trim()}
      src={file}
      alt=""
      aria-hidden="true"
      width={40}
      height={40}
      draggable={false}
      onError={() => setFailedFile(file)}
    />
  );
}
