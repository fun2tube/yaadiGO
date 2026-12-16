/**
 * Manrope for the admin and agent panels: a light, open sans that stays
 * readable at 12-13px, with even-width figures for counts and money.
 * Loaded only on these panels so the public site pays nothing for it.
 * React hoists the stylesheet into <head>.
 */
export default function AdminFont() {
  return (
    // App Router layout: it stays mounted across admin pages, so the
    // pages-router warning about single-page fonts does not apply.
    // eslint-disable-next-line @next/next/no-page-custom-font
    <link
      rel="stylesheet"
      precedence="default"
      href="https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&display=swap"
    />
  );
}
