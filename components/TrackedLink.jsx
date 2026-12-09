import Link from "next/link";

export default function TrackedLink({
  href,
  eventName = "cta_click",
  eventParams = {},
  children,
  // Off by default: prefetching a public page also downloads its stylesheet,
  // which made the homepage miss its CSS budget. Pages still open instantly
  // enough on click; pass prefetch to opt back in.
  prefetch = false,
  ...props
}) {
  const destination = typeof href === "string" ? href : "";
  const params = JSON.stringify({ destination, ...eventParams });

  return (
    <Link
      href={href}
      prefetch={prefetch}
      data-track-event={eventName}
      data-track-params={params}
      {...props}
    >
      {children}
    </Link>
  );
}
