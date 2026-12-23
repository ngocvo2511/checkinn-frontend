import type { NearbyPlace } from "@/types/place";

const CC_BY_SA = { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/deed.vi" };
const ODBL = { name: "ODbL", url: "https://www.openstreetmap.org/copyright" };

interface Source {
  verb: string;
  name: string;
  license?: { name: string; url: string };
}

function sourceOf(url: string): Source | null {
  try {
    const { hostname, protocol } = new URL(url);
    if (protocol !== "https:" && protocol !== "http:") return null;
    if (hostname.endsWith(".wikipedia.org")) return { verb: "Trích từ", name: "Wikipedia", license: CC_BY_SA };
    if (hostname.endsWith(".wikivoyage.org")) return { verb: "Trích từ", name: "Wikivoyage", license: CC_BY_SA };
    if (hostname === "www.openstreetmap.org") return { verb: "Tổng hợp từ dữ liệu", name: "OpenStreetMap", license: ODBL };
    return { verb: "Trích từ", name: `website của địa điểm (${hostname.replace(/^www\./, "")})` };
  } catch {
    return null;
  }
}

/** Description with its source; open-data sources also require a license link. */
export default function PlaceDescription({ place, className = "" }: { place: NearbyPlace; className?: string }) {
  const source = place.descriptionUrl ? sourceOf(place.descriptionUrl) : null;
  if (!place.description || !place.descriptionUrl || !source) return null;
  const foreign = place.descriptionLang && place.descriptionLang !== "vi";
  return (
    <section className={className} aria-label="Giới thiệu địa điểm" data-testid="place-description">
      <p className="text-sm leading-6 text-gray-700" lang={place.descriptionLang ?? undefined}>{place.description}</p>
      <p className="mt-1 text-xs text-gray-500">
        {source.verb}{" "}
        <a href={place.descriptionUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
          {source.name}{foreign ? " (tiếng Anh)" : ""}
        </a>
        {source.license && (
          <>
            {" · "}
            <a href={source.license.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
              {source.license.name}
            </a>
          </>
        )}
      </p>
    </section>
  );
}
