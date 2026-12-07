"use client";

import type { ComponentProps } from "react";

/** Submit button that asks for confirmation before submitting its form. */
export function ConfirmButton({
  message,
  ...props
}: ComponentProps<"button"> & { message: string }) {
  return (
    <button
      {...props}
      type="submit"
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
