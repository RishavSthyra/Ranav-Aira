"use client";

import { useCallback, useEffect, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";

type HeroSectionProps = {
  heroImageSrc: string;
  onHeroReadyChange?: (ready: boolean) => void;
};

export default function HeroSection({
  heroImageSrc,
  onHeroReadyChange,
}: HeroSectionProps) {
  const router = useRouter();
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrollLockRef = useRef(false);

  const handleImageLoad = useCallback(() => {
    onHeroReadyChange?.(true);
  }, [onHeroReadyChange]);

  useEffect(() => {
    router.prefetch("/master-plan");
  }, [router]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY <= 20 || scrollLockRef.current) return;
      event.preventDefault();
      scrollLockRef.current = true;
      router.push("/project-overview");
    };

    section.addEventListener("wheel", handleWheel, { passive: false });
    return () => section.removeEventListener("wheel", handleWheel);
  }, [router]);

  return (
    <section
      ref={sectionRef}
      className="relative app-screen w-full overflow-hidden bg-black text-white"
    >
      <Image
        src={heroImageSrc}
        alt="AIRA residential tower framed by flowering trees"
        fill
        sizes="100vw"
        preload
        unoptimized
        className="object-cover object-center"
        onLoad={handleImageLoad}
      />
    </section>
  );
}
