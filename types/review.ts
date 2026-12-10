export interface ReviewInput {
  rating: number;
  title: string | null;
  content: string;
}

export interface AuthorReview {
  id: string;
  orderLegId: string;
  routeId?: string;
  tourId?: string;
  rating: number;
  title: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicReview {
  id: string;
  rating: number;
  title: string | null;
  content: string;
  createdAt: string;
  label: 'VERIFIED_TRAVELLER';
}

export interface ReviewPage {
  items: PublicReview[];
  count: number;
  averageRating: number | null;
  page: number;
  size: number;
  totalPages: number;
}

export interface LegReviewStatus {
  eligible: boolean;
  review: AuthorReview | null;
}
