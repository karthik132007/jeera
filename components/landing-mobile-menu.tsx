"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Menu } from "lucide-react";

export function LandingMobileMenu() {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div className="landing-mobile-menu" ref={container}>
      <button
        type="button"
        className="landing-mobile-toggle"
        aria-label="Open navigation"
        aria-expanded={open}
        aria-controls="landing-mobile-panel"
        onClick={() => setOpen((value) => !value)}
      >
        <Menu size={19} />
      </button>
      {open && (
        <div id="landing-mobile-panel" className="landing-mobile-panel">
          <nav aria-label="Mobile primary">
            <a href="#product" onClick={() => setOpen(false)}>
              Product
            </a>
            <a href="#workflow" onClick={() => setOpen(false)}>
              Workflow
            </a>
            <a href="#features" onClick={() => setOpen(false)}>
              Features
            </a>
          </nav>
          <div className="landing-mobile-actions">
            <Link href="/login" onClick={() => setOpen(false)}>
              Sign in
            </Link>
            <Link
              className="landing-mobile-cta"
              href="/register"
              onClick={() => setOpen(false)}
            >
              Sign up free
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
