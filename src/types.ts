export type GarmentCategory =
  | 'jeans'
  | 'activewear'
  | 'tops'
  | 'dresses'
  | 'trousers'
  | 'outerwear';

export type FitFeel =
  | 'runs-small'
  | 'true-to-size'
  | 'runs-large'
  | 'athletic-roomy';

export type StretchLevel =
  | 'rigid'
  | 'low-stretch'
  | 'medium-stretch'
  | 'high-compression';

export type PreferredFit =
  | 'snug'
  | 'true-to-size'
  | 'relaxed'
  | 'compression';

export type ShoulderFit = 'narrow' | 'standard' | 'broad';

export type FitTag =
  | 'runs-small'
  | 'true-to-size'
  | 'runs-large'
  | 'no-waist-gap'
  | 'athletic-friendly'
  | 'long-inseam'
  | 'short-inseam';

export type SilhouetteType =
  | 'jeans-low'
  | 'jeans-straight'
  | 'jeans-flare'
  | 'leggings'
  | 'shorts'
  | 'tank-bra'
  | 'baby-tee'
  | 'dress-midi'
  | 'trouser'
  | 'jacket';

export interface UserProfile {
  uid: string;
  preferredFit: PreferredFit;
  athleteProfile: boolean;
  sportOrActivity?: string;
  waistIn?: number;
  hipIn?: number;
  thighIn?: number;
  inseamIn?: number;
  bustIn?: number;
  heightIn?: number;
  shoulderFit?: ShoulderFit;
  buildTags?: string[];
  savedItemIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WardrobeItem {
  id: string;
  ownerUid: string;
  brand: string;
  styleName: string;
  category: GarmentCategory;
  washOrColor: string;
  riseOrCut: string;
  size: string;
  fitFeel: FitFeel;
  stretchLevel?: StretchLevel;
  catalogItemId?: string;
  anonymousNote?: string;
  sharedAnonymously: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunitySignal {
  id: string;
  contributorUid?: string;
  visibility: 'anonymous-community';
  brand: string;
  styleName: string;
  category: GarmentCategory;
  riseOrCut: string;
  washOrColor: string;
  size: string;
  fitFeel: FitFeel;
  pairedKeys: string[];
  buildContext?: string;
  createdAt?: unknown;
}

export interface AnonymousFitNote {
  id: string;
  itemId: string;
  brand: string;
  styleName: string;
  sizeWorn: string;
  fitTag: FitTag;
  noteText: string;
  buildTag?: string;
  isLiveContribution?: boolean;
}

export interface SizeMeasurementSpec {
  size: string;
  waistIn?: [number, number];
  hipIn?: [number, number];
  bustIn?: [number, number];
  thighIn?: [number, number];
  inseamIn?: number;
}

export interface CatalogItem {
  id: string;
  brand: string;
  brandDomain: string;
  brandAccentColor: string;
  styleName: string;
  category: GarmentCategory;
  washOrColor: string;
  colorHex: string;
  secondaryHex: string;
  riseOrCut: string;
  stretchLevel: StretchLevel;
  availableSizes: string[];
  sizeSystem: 'denim' | 'alpha' | 'numeric-us' | 'lulu';
  sizeSpecs: SizeMeasurementSpec[];
  priceUsd: number;
  retailerUrl: string;
  athleticTags: string[];
  fabricSummary: string;
  description: string;
  silhouetteType: SilhouetteType;
  remoteImageUrl?: string;
  imageUrl?: string;
  imageFocusClass?: string;
  imageFilterClass?: string;
  imageFitMode?: 'cover' | 'contain';
  sizingOffset: number; // positive = runs small (size up), negative = runs large (size down)
  source?: 'curated' | 'live-feed' | 'url-import' | 'community-log';
  contributorUid?: string;
  visibility?: 'public-catalog';
  createdAt?: unknown;
}

export interface CommunityCoOccurrenceCluster {
  id: string;
  sampleSize: number;
  matchRatePct: number;
  targetItemId: string;
  targetSize: string;
  requiredOwnedTokens: string[];
  buildLabel?: string;
}

export interface FitRecommendation {
  item: CatalogItem;
  predictedSize: string | null;
  confidencePct: number | null;
  relevanceScore: number;
  matchMethod: 'community-overlap' | 'closet-inference' | 'measurement-profile' | 'baseline-guide';
  matchHeadline: string;
  matchDetails: string[];
  matchedClosetItems: WardrobeItem[];
  communitySupportCount: number;
  relevantNotes: AnonymousFitNote[];
  measurementNote?: string;
}
