"use client";

import { useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Button,
  Drawer as MakoDrawer,
  DrawerContent,
  DrawerTitle,
} from "@bruceblay/materia-ui";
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
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  function requestClose() {
    if (dirty) {
      setConfirmDiscard(true);
    } else {
      onClose();
    }
  }

  return (
    <>
      <MakoDrawer
        open
        side="right"
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DrawerContent>
          <div className="drawer-head">
            <DrawerTitle>{title}</DrawerTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="icon-button"
              aria-label="Close panel"
              onClick={requestClose}
            >
              <Icon name="close" size={18} />
            </Button>
          </div>
          <div className="sheet-body">{children}</div>
        </DrawerContent>
      </MakoDrawer>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
          <AlertDialogDescription>
            You have unsubmitted changes in this form. Closing now will discard
            them.
          </AlertDialogDescription>
          <div className="sheet-actions">
            <AlertDialogCancel onClick={() => setConfirmDiscard(false)}>
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDiscard(false);
                onClose();
              }}
            >
              Discard
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
