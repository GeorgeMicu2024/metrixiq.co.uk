"use client";

import Link from "next/link";
import MobileMenu from "./MobileMenu";
import TrackedLink from "./TrackedLink";
import { LandingAuthTrigger } from "./LandingAuth";

// The homepage header links are hidden below 1000px, so this is the only way to reach Sign in there.
export default function LandingMobileMenu({ demoHref, demoProps = {} }) {
  return (
    <MobileMenu className="mk-mobile-menu">
      <LandingAuthTrigger mode="signin" fallbackHref="/login" ctaLocation="homepage_mobile_menu">Sign in</LandingAuthTrigger>
      <a href="#features">Features</a>
      <Link prefetch={false} href="/solutions">Solutions</Link>
      <Link prefetch={false} href="/pricing">Pricing</Link>
      <Link prefetch={false} href="/resources">Resources</Link>
      <Link prefetch={false} href="/about">About</Link>
      <TrackedLink href={demoHref} {...demoProps} eventParams={{ cta_label: "Book a demo", cta_location: "homepage_mobile_menu" }}>Book a demo</TrackedLink>
    </MobileMenu>
  );
}
