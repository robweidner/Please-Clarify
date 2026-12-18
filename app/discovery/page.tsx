import Interview from "./interview";
import { BotIdClient } from "botid/client";
import { Manrope } from "next/font/google";
const manrope = Manrope({ subsets: ["latin"] });
const title = "If I Were Your CTO | Rob Weidner";
const description =
  "Explore one decision your team keeps waiting on. Build a 30-day AI pilot with Rob Weidner’s discovery interview.";
export const metadata = {
  title,
  description,
  applicationName: "Rob Weidner",
  robots: { index: false, follow: false },
  alternates: { canonical: "https://robweidner.com/if-i-were-your-cto/" },
  openGraph: { title, description, siteName: "Rob Weidner" },
  twitter: { title, description },
};
export const dynamic = "force-dynamic";
export default function Discovery() {
  return (
    <main
      data-answer-look="neutral"
      className={manrope.className + " min-h-screen bg-white text-[#15171a]"}
    >
      <BotIdClient protect={[{ path: "/api/discovery", method: "POST" }]} />
      <div className="mx-auto max-w-3xl px-5 pb-20 sm:px-10">
        <header className="mb-10 flex items-center justify-between border-b border-black/10 py-6 text-sm font-bold">
          <a href="https://robweidner.com">Rob Weidner</a>
          <a
            href="https://robweidner.com/if-i-were-your-cto/"
            className="text-[#856412]"
          >
            Quick assessment ↗
          </a>
        </header>
        <Interview
          enabled={
            process.env.DISCOVERY_ENABLED === "1" &&
            !!process.env.OPENROUTER_API_KEY &&
            !!process.env.DISCOVERY_MODEL
          }
        />
      </div>
    </main>
  );
}
