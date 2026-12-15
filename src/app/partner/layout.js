export const metadata = {
  title: { default: "Partner", template: "%s · YaadiGo Partner" },
  robots: { index: false, follow: false },
};

export const viewport = {
  themeColor: "#0d0c12",
};

export default function PartnerRoot({ children }) {
  return <div data-surface="partner" className="min-h-dvh flex-1 bg-mist text-graphite">{children}</div>;
}
