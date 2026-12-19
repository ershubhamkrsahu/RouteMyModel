"use client";
import { useEffect, useRef, type ReactNode } from "react";
import Icon from "./Icon";

export default function Drawer({
  title,
  children,
  onClose,
  dirty = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  dirty?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  function close() {
    if (!dirty || window.confirm("Discard unsaved changes?")) onClose();
  }
  return (
    <dialog
      ref={ref}
      className="context-panel"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close panel"
          onClick={close}
        >
          <Icon name="close" size={20} />
        </button>
      </header>
      <div className="panel-body">{children}</div>
    </dialog>
  );
}
