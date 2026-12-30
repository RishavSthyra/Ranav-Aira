import FlipBookDeck from "@/components/deck/FlipBookDeck";
import {
  BROCHURE_PRIORITY_PAGE_SRCS,
} from "@/lib/brochure-pages";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({
  title: "Project Overview",
  description:
    "Discover AIRA by Ranav through the project overview, with highlights of its residences, architecture, and amenities.",
  keywords: [
    "project overview",
    "real estate presentation",
    "AIRA by Ranav project overview",
    "project highlights",
  ],
});

export default function DeckPage() {
  return (
    <>
      {BROCHURE_PRIORITY_PAGE_SRCS.map((src) => (
        <link key={src} rel="preload" as="image" href={src} type="image/avif" fetchPriority="high" />
      ))}
      <FlipBookDeck />
    </>
  );
}
