import { AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY } from "@/lib/aira-masterplan-media";
import { toLocalPublicAssetPath } from "@/lib/master-plan-asset-keys";

const previewUrl = toLocalPublicAssetPath(AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY);

export default function MasterPlanLoading() {
  return (
    <section className="relative app-screen w-full overflow-hidden bg-black">
      <link rel="preload" as="image" href={previewUrl} fetchPriority="high" />
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: `url('${previewUrl}')`,
        }}
      />
    </section>
  );
}
