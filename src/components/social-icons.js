/**
 * Small line marks for the social profiles set in Site settings. Drawn here
 * rather than loaded from each network, so no third-party script or font
 * loads just to show a link.
 */
const PATHS = {
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  youtube: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
      <path d="m10.5 9.3 4.5 2.7-4.5 2.7z" fill="currentColor" />
    </>
  ),
  facebook: <path d="M14 8.5h2.5V5H14a4 4 0 0 0-4 4v2H8v3.5h2V21h3.5v-6.5H16l.5-3.5h-3V9.2c0-.4.3-.7.7-.7Z" />,
  linkedin: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M8 10.5V16M8 7.8v.1M11.5 16v-5.5m0 2.5c0-1.5 1-2.6 2.4-2.6 1.4 0 2.1 1 2.1 2.6V16" strokeLinecap="round" />
    </>
  ),
  x: <path d="m5 4.5 14 15M19 4.5l-14 15" strokeLinecap="round" />,
  threads: (
    <path d="M16.5 11.2c-.6-2.4-2.3-3.4-4.3-3.4-2.7 0-4.4 2-4.4 4.6 0 2.8 1.8 4.9 4.6 4.9 2.3 0 4.1-1.4 4.1-3.4 0-1.8-1.5-2.8-3.5-2.8-1.7 0-2.7.8-2.7 1.9 0 1 .9 1.6 2 1.6 2 0 3-1.7 3-4.3M19.5 12c0 4.6-3 8-7.5 8S4.5 16.6 4.5 12 7.5 4 12 4c3.3 0 5.6 1.6 6.6 4.5" strokeLinecap="round" />
  ),
};

export default function SocialIcon({ network, size = 18, className = "" }) {
  const path = PATHS[network];
  if (!path) return null;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" className={className} aria-hidden="true">
      {path}
    </svg>
  );
}

/** A row of icon links, each named for screen readers. */
export function SocialLinks({ links, size = 18, className = "", linkClassName = "" }) {
  if (!links?.length) return null;
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {links.map((s) => (
        <a key={s.key} href={s.url} target="_blank" rel="noopener noreferrer me" aria-label={`YaadiGo on ${s.label}`} className={linkClassName}>
          <SocialIcon network={s.key} size={size} />
        </a>
      ))}
    </div>
  );
}
