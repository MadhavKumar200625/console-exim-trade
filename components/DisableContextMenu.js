"use client";

import { useEffect } from "react";

export default function DisableContextMenu() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DISABLE_CONTEXT_MENU === "false") return;

    const blockContextMenu = (event) => event.preventDefault();
    document.addEventListener("contextmenu", blockContextMenu);
    return () => document.removeEventListener("contextmenu", blockContextMenu);
  }, []);

  return null;
}
