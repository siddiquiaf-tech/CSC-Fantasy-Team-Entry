import { Button } from "@/components/ui/button";
import { LogIn } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { placeholderImages } from "@/lib/placeholder-images";

export default function Home() {
  const heroImage = placeholderImages.find(p => p.id === "hero");

  return (
    <div className="flex-1 flex flex-col">
      <section className="relative w-full h-[80vh] md:h-[90vh] flex items-center justify-center text-center text-white overflow-hidden">
        {heroImage && (
          <Image
            src={heroImage.imageUrl}
            alt={heroImage.description}
            fill
            className="object-cover"
            priority
            data-ai-hint={heroImage.imageHint}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
        <div className="relative z-10 p-4 max-w-4xl mx-auto">
          <h1 className="text-4xl md:text-6xl font-headline font-bold mb-4 tracking-tight shadow-black [text-shadow:2px_2px_4px_var(--tw-shadow-color)]">
            Cricket Sirf Cricket Team Entry
          </h1>
          <p className="text-lg md:text-2xl font-body max-w-2xl mx-auto shadow-black [text-shadow:1px_1px_2px_var(--tw-shadow-color)]">
            Craft your dream team, compete with friends, and prove you're the ultimate cricket guru.
          </p>
          <Button asChild size="lg" className="mt-8 font-bold text-lg">
            <Link href="/login">
              Login to Get Started <LogIn className="ml-2" />
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
