/**
 * The company logo.
 *
 * Shipped as WebP at 1031x418, keyed out of a 1080x720 photo of the logo on a black field.
 * Width and height are set on the element so the layout around it does not jump while the
 * file loads.
 *
 * Two properties of the file matter, and both are easy to undo by accident:
 *
 * 1. Alpha is binary — every pixel is either fully opaque or fully transparent, and every
 *    opaque pixel carries a colour taken from the artwork itself. Nothing is left holding a
 *    part-transparent mix of artwork and the old black field, so the logo shows its own
 *    colours and the surface's, and never a darkened blend of the two. The file must stay
 *    lossless WebP: lossy encoding smears colour across the alpha edge and puts the dark
 *    fringe straight back.
 *
 * 2. Black counts as background wherever it sits, including the enclosed counters of O, R, A
 *    and 8. Keying only the black that reaches the border leaves those holes opaque black,
 *    which reads as blobs inside the letters on any light surface.
 *
 * It is not resized here either: scaling the file down would average opaque against
 * transparent and reintroduce part-transparent pixels. The browser does that scaling instead,
 * which it does correctly.
 *
 * Nothing in this component adds a radius, padding or background. The logo is meant to sit
 * flush against whatever surface it is placed on with no edge of its own.
 */
export function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <img
      src="/logo.webp"
      alt="Yorkay78 Holdings Ghana Limited — micro credit company"
      width={1031}
      height={418}
      className={`block h-auto w-full bg-transparent ${className}`}
    />
  );
}
