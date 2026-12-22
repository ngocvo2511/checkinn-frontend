import type { NearbyPlace } from "@/types/place";

function sourceOf(url: string): { name: string; shareAlike: boolean } | null {
  try {
    const { hostname, protocol } = new URL(url);
    if (protocol !== "https:" && protocol !== "http:") return null;
    if (hostname.endsWith(".wikipedia.org")) return { name: "Wikipedia", shareAlike: true };
    if (hostname.endsWith(".wikivoyage.org")) return { name: "Wikivoyage", shareAlike: true };
    return { name: `website của địa điểm (${hostname.replace(/^www\./, "")})`, shareAlike: false };
  } catch {
    return null;
  }
}

/** Excerpt with its source; Wikipedia and Wikivoyage also require the CC BY-SA license link. */
export default function PlaceDescription({ place, className = "" }: { place: NearbyPlace; className?: string }) {
  const source = place.descriptionUrl ? sourceOf(place.descriptionUrl) : null;
  if (!place.description || !place.descriptionUrl || !source) return null;
  const foreign = place.descriptionLang && place.descriptionLang !== "vi";
  return (
    <section className={className} aria-label="Giới thiệu địa điểm" data-testid="place-description">
      <p className="text-sm leading-6 text-gray-700" lang={place.descriptionLang ?? undefined}>{place.description}</p>
      <p className="mt-1 text-xs text-gray-500">
        Trích từ{" "}
        <a href={place.descriptionUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
          {source.name}{foreign ? " (tiếng Anh)" : ""}
        </a>
        {source.shareAlike && (
          <>
            {" · "}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.vi" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
              CC BY-SA 4.0
            </a>
          </>
        )}
      </p>
    </section>
  );
}
