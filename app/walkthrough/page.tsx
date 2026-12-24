import UnitInteriorWalkthroughPage, { type WalkthroughPageProps } from "@/components/tour/UnitInteriorWalkthroughPage";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({
  title: "Interior Walkthrough",
  description:
    "Browse AIRA by Ranav interiors with a room-by-room panoramic walkthrough, minimap navigation, and furnished or bare-shell viewing modes.",
  keywords: [
    "interior walkthrough",
    "panoramic apartment tour",
    "room by room tour",
    "AIRA by Ranav interiors",
  ],
});

export default function Page(props: WalkthroughPageProps) {
  return <UnitInteriorWalkthroughPage {...props} />;
}
