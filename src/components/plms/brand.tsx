/**
 * The company logo.
 *
 * Shipped as WebP at 840px wide: the source was a 1080x720 photo on a black field, so the
 * background was lifted to white and the surrounding margin trimmed. Width and height are set
 * on the element so the surrounding layout does not jump while the file loads.
 *
 * The artwork carries its own white background, which is why it sits in a white panel on the
 * dark sidebar rather than floating on it.
 */
export function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <img
      src="/logo.webp"
      alt="Yorkay78 Holdings Ghana Limited — micro credit company"
      width={840}
      height={350}
      className={`block h-auto w-full bg-white ${className}`}
    />
  );
}
