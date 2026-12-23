'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PenLine } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { socialApi } from '@/lib/api/social';
import { authorName, formatRatingAverage, relativeTime } from '@/lib/community/rules';
import { loginHref } from '@/lib/community/login';
import type { PlaceRating, SocialPost } from '@/types/social';
import { StarsDisplay } from './Stars';

const PREVIEW_POSTS = 3;

type Loaded = { placeId: string; rating: PlaceRating | null; posts: SocialPost[]; failed: boolean };

export default function PlaceCommunitySummary({ placeId, placeName }: { placeId: string; placeName: string }) {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let current = true;
    Promise.allSettled([socialApi.placeRating(placeId), socialApi.feed({ placeId, limit: PREVIEW_POSTS })]).then(([rating, feed]) => {
      if (!current) return;
      setLoaded({
        placeId,
        rating: rating.status === 'fulfilled' ? rating.value : null,
        posts: feed.status === 'fulfilled' ? feed.value.items : [],
        failed: feed.status === 'rejected',
      });
    });
    return () => { current = false; };
  }, [placeId]);

  const data = loaded?.placeId === placeId ? loaded : null;
  const average = formatRatingAverage(data?.rating?.average ?? null);
  const composePath = `/community/new?placeId=${encodeURIComponent(placeId)}&placeName=${encodeURIComponent(placeName)}`;

  return (
    <section className="space-y-3" aria-label="Đánh giá của cộng đồng Checkinn" data-testid="place-community">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div>
          <h4 className="text-base font-bold text-gray-900">Đánh giá của cộng đồng Checkinn</h4>
          {average && data?.rating && (
            <p className="mt-1 flex items-center gap-2 text-sm text-gray-600">
              <span className="font-semibold text-gray-900">{average}</span>
              <StarsDisplay value={data.rating.average ?? 0} />
              ({data.rating.count} lượt)
            </p>
          )}
        </div>
        <Link href={user ? composePath : loginHref(composePath)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">
          <PenLine className="h-3.5 w-3.5" />
          {user ? 'Viết đánh giá' : 'Đăng nhập để đánh giá'}
        </Link>
      </div>
      {!data ? (
        <div className="h-20 animate-pulse rounded-xl bg-gray-100" aria-busy="true" />
      ) : data.posts.length > 0 ? (
        <>
          <ul className="space-y-3">
            {data.posts.map(post => (
              <li key={post.id} className="rounded-xl bg-gray-50 p-3">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-gray-900">{authorName(post.author)}</span>
                  {post.rating !== null && <StarsDisplay value={post.rating} size={14} />}
                  <span className="text-xs text-gray-400">{relativeTime(post.createdAt)}</span>
                </p>
                <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm text-gray-600">{post.body}</p>
              </li>
            ))}
          </ul>
          <Link href={`/places/${encodeURIComponent(placeId)}`} className="inline-block text-sm font-semibold text-blue-600 hover:text-blue-700">
            Xem tất cả bài viết
          </Link>
        </>
      ) : (
        <p className="rounded-xl bg-gray-50 p-4 text-center text-sm text-gray-500">
          {data.failed ? 'Chưa tải được đánh giá lúc này.' : 'Chưa có đánh giá. Hãy là người đầu tiên chia sẻ trải nghiệm.'}
        </p>
      )}
    </section>
  );
}
