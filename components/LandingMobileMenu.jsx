"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import TrackedLink from "./TrackedLink";
import { LandingAuthTrigger } from "./LandingAuth";

// Phone and tablet menu. The header links are hidden below 1000px, so this is the only way
// to reach Sign in there. A native <details> still opens before the page has hydrated.
export default function LandingMobileMenu({ demoHref, demoProps = {} }) {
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
    <details className="mk-mobile-menu" ref={ref}>
      <summary>Menu</summary>
      <nav aria-label="Mobile" onClick={(event) => { if (event.target.closest("a") && ref.current) ref.current.open = false; }}>
        <LandingAuthTrigger mode="signin" fallbackHref="/login" ctaLocation="homepage_mobile_menu">Sign in</LandingAuthTrigger>
        <a href="#features">Features</a>
        <Link prefetch={false} href="/solutions">Solutions</Link>
        <Link prefetch={false} href="/pricing">Pricing</Link>
        <Link prefetch={false} href="/resources">Resources</Link>
        <Link prefetch={false} href="/about">About</Link>
        <TrackedLink href={demoHref} {...demoProps} eventParams={{ cta_label: "Book a demo", cta_location: "homepage_mobile_menu" }}>Book a demo</TrackedLink>
      </nav>
    </details>
  );
}
