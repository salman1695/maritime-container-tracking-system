import type { Metadata } from "next";
import "./globals.css";
import Sidebar from "@/components/Sidebar";

export const metadata: Metadata = {
  title: "Admire Global Logistics | Maritime & Container Tracking ERP",
  description:
    "Enterprise shipment tracking, 8-step journey milestones, deduplicated search history, and SafeCube webhook alerts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-[#F4F6FA] text-slate-900 antialiased">
        <div className="flex min-h-screen">
          <Sidebar />
          <main className="flex-1 min-w-0 px-6 py-6 lg:px-8 overflow-x-hidden">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
