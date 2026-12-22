import type { PlacePhoto } from "@/types/place";

/** Attribution required by the Creative Commons licenses of the catalog photos. */
export default function PhotoCredit({ photo, className = "" }: { photo?: PlacePhoto | null; className?: string }) {
  if (!photo?.license) return null;
  return (
    <p className={`text-xs text-gray-500 ${className}`} data-testid="photo-credit">
      Ảnh:{" "}
      {photo.sourceUrl ? (
        <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
          {photo.author || "Wikimedia Commons"}
        </a>
      ) : (photo.author || "Wikimedia Commons")}
      {" · "}
      {photo.licenseUrl ? (
        <a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
          {photo.license}
        </a>
      ) : photo.license}
    </p>
  );
}
