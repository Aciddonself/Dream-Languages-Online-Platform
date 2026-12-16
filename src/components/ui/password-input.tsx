"use client";

import { useState, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type PasswordInputProps = InputHTMLAttributes<HTMLInputElement> & {
  wrapperClassName?: string;
  toggleClassName?: string;
};

export function PasswordInput({ className, wrapperClassName, toggleClassName, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={cn("relative w-full", wrapperClassName)}>
      <input
        {...props}
        type={visible ? "text" : "password"}
        className={cn(
          "glass w-full px-4 py-2.5 pr-16 outline-none focus:ring-2 focus:ring-[var(--brand-accent)]",
          className,
        )}
      />
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className={cn(
          "absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded px-1 py-1 text-xs font-semibold text-[var(--brand-primary)] hover:underline focus-visible:outline focus-visible:outline-2",
          toggleClassName,
        )}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}
