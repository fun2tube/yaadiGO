import AdminFont from "@/components/cms/admin-font";

export const metadata = {
  title: { default: "Partner", template: "%s · YaadiGo Partner" },
  robots: { index: false, follow: false },
  manifest: "/partner/manifest.webmanifest",
};

export const viewport = {
  themeColor: "#06290f",
};

export default function PartnerRoot({ children }) {
  return (
    <div data-surface="partner" className="min-h-dvh flex-1 bg-mist text-graphite">
      <AdminFont />
      {children}
    </div>
  );
}
