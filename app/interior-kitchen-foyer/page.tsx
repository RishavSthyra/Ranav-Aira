import UnitInteriorWalkthroughPage, { type WalkthroughPageProps } from "@/components/tour/UnitInteriorWalkthroughPage";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({
  title: "Kitchen and Foyer Interior Walkthrough",
  description:
    "Explore the AIRA by Ranav kitchen and foyer through an interactive panoramic walkthrough.",
  keywords: [
    "AIRA interior walkthrough",
    "kitchen panorama",
    "foyer panorama",
  ],
});

export default function InteriorKitchenFoyerPage(props: WalkthroughPageProps) {
  return <UnitInteriorWalkthroughPage {...props} />;
}
