import type { NearbyPlace } from "@/types/place";

/** Wikipedia excerpt with the source and license link that CC BY-SA requires. */
export default function PlaceDescription({ place, className = "" }: { place: NearbyPlace; className?: string }) {
  if (!place.description || !place.descriptionUrl) return null;
  const foreign = place.descriptionLang && place.descriptionLang !== "vi";
  return (
    <section className={className} aria-label="Giới thiệu địa điểm" data-testid="place-description">
      <p className="text-sm leading-6 text-gray-700" lang={place.descriptionLang ?? undefined}>{place.description}</p>
      <p className="mt-1 text-xs text-gray-500">
        Trích từ{" "}
        <a href={place.descriptionUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
          Wikipedia{foreign ? " tiếng Anh" : ""}
        </a>
        {" · "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.vi" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
          CC BY-SA 4.0
        </a>
      </p>
    </section>
  );
}
