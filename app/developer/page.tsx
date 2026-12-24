import DeveloperDashboard from "@/components/developer/DeveloperDashboard";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({
  title: "Developer Configuration",
  description: "Manage the AIRA by Ranav website configuration.",
  robots: { index: false, follow: false },
});

export default function DeveloperPage() {
  return <DeveloperDashboard />;
}
