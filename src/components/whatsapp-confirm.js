import { WhatsAppIcon } from "@/components/icons";

/**
 * "Message us on WhatsApp", after a booking or an enquiry. The traveller's
 * own WhatsApp opens on YaadiGo's number with their details typed in, and
 * they press Send. No WhatsApp API is needed, and because they wrote first
 * the desk can answer from the ordinary app.
 */
export default function WhatsAppConfirm({ href, label = "Send us this on WhatsApp", className = "" }) {
  if (!href) return null;
  return (
    <div className={className}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-5 py-3.5 text-[15px] font-bold text-[#06290f] transition-transform active:scale-[0.99]"
      >
        <WhatsAppIcon size={18} /> {label}
      </a>
      <p className="mt-1.5 text-center text-[12px] opacity-75">Your details are already typed. Just press Send.</p>
    </div>
  );
}
