"use client";

import { useEffect, useRef } from "react";

// Shared phone and tablet menu. A native <details> still opens before the page has hydrated.
export default function MobileMenu({ className, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const close = (event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (event.type === "keydown") {
        if (event.key !== "Escape") return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
      } else if (!menu.contains(event.target)) {
        menu.open = false;
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("click", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("click", close);
    };
  }, []);

  return (
    <details className={className} ref={ref}>
      <summary>Menu</summary>
      <nav aria-label="Mobile" onClick={(event) => { if (event.target.closest("a") && ref.current) ref.current.open = false; }}>
        {children}
      </nav>
    </details>
  );
}
