import {
  AnonymousFitNote,
  CatalogItem,
  CommunityCoOccurrenceCluster,
  CommunitySignal,
  FitRecommendation,
  GarmentCategory,
  SizeMeasurementSpec,
  UserProfile,
  WardrobeItem,
} from '../types';

export type AthleticFocusFilter =
  | 'all'
  | 'athletic-quads'
  | 'broad-shoulders'
  | 'high-compression';

const ALPHA_TO_WAIST: Record<string, number> = {
  XXS: 23,
  XS: 24.5,
  S: 26.5,
  M: 28.8,
  L: 31.2,
  XL: 34,
  XXL: 36.5,
  '2X': 37,
};

const NUMERIC_US_TO_WAIST: Record<string, number> = {
  '00': 23.5,
  '0': 24.5,
  '2': 25.5,
  '4': 26.5,
  '6': 27.8,
  '8': 29.2,
  '10': 30.8,
  '12': 32.5,
  '14': 34.5,
  '16': 36.5,
};

const LULU_TO_WAIST: Record<string, number> = {
  '0': 22.5,
  '2': 23.5,
  '4': 25,
  '6': 26.8,
  '8': 28.5,
  '10': 30.5,
  '12': 33,
  '14': 35,
};

export function normalizeClosetToken(
  brand: string,
  category: GarmentCategory,
  size: string
): string {
  return `${brand.trim().toLowerCase()}|${category}|${size.trim().toUpperCase()}`;
}

function normalizeTokenLower(token: string): string {
  return token.trim().toLowerCase();
}

function parseWaistEquivalent(item: WardrobeItem): number | null {
  const raw = item.size.trim().toUpperCase();
  const num = Number(raw);
  if (!Number.isNaN(num)) {
    if (num >= 22 && num <= 40) {
      // Denim waist size
      let adjusted = num;
      if (item.fitFeel === 'runs-small') adjusted -= 1;
      if (item.fitFeel === 'runs-large') adjusted += 0.8;
      return adjusted;
    }
    if (item.brand.toLowerCase().includes('lulu') && LULU_TO_WAIST[raw]) {
      return LULU_TO_WAIST[raw];
    }
    if (NUMERIC_US_TO_WAIST[raw]) {
      return NUMERIC_US_TO_WAIST[raw];
    }
  }
  if (ALPHA_TO_WAIST[raw]) {
    let adjusted = ALPHA_TO_WAIST[raw];
    if (item.fitFeel === 'runs-small') adjusted -= 0.8;
    if (item.fitFeel === 'runs-large') adjusted += 0.8;
    return adjusted;
  }
  return null;
}

function closestSizeByWaist(
  targetItem: CatalogItem,
  targetWaist: number
): string {
  if (targetItem.sizeSpecs.length > 0) {
    let bestSize = targetItem.availableSizes[0] || 'M';
    let bestDist = Number.POSITIVE_INFINITY;
    for (const spec of targetItem.sizeSpecs) {
      if (!spec.waistIn) continue;
      const mid = (spec.waistIn[0] + spec.waistIn[1]) / 2;
      const dist = Math.abs(mid - targetWaist);
      if (dist < bestDist) {
        bestDist = dist;
        bestSize = spec.size;
      }
    }
    return bestSize;
  }

  return targetItem.availableSizes[Math.floor(targetItem.availableSizes.length / 2)] || 'M';
}

function stepSize(item: CatalogItem, currentSize: string, steps: number): string {
  const idx = item.availableSizes.indexOf(currentSize);
  if (idx === -1) return currentSize;
  const nextIdx = Math.max(0, Math.min(item.availableSizes.length - 1, idx + steps));
  return item.availableSizes[nextIdx];
}

function scoreMeasurementFit(
  spec: SizeMeasurementSpec,
  profile: UserProfile,
  item: CatalogItem
): { distance: number; note?: string } {
  let totalPenalty = 0;
  let comparisons = 0;
  const notes: string[] = [];

  if (profile.waistIn && spec.waistIn) {
    comparisons++;
    const [minW, maxW] = spec.waistIn;
    if (profile.waistIn < minW) totalPenalty += (minW - profile.waistIn) * 1.1;
    else if (profile.waistIn > maxW) totalPenalty += (profile.waistIn - maxW) * 1.3;
  }

  if (profile.hipIn && spec.hipIn) {
    comparisons++;
    const [minH, maxH] = spec.hipIn;
    if (profile.hipIn < minH) totalPenalty += (minH - profile.hipIn) * 0.9;
    else if (profile.hipIn > maxH) totalPenalty += (profile.hipIn - maxH) * 1.35;
  }

  if (profile.thighIn && spec.thighIn) {
    comparisons++;
    const [minT, maxT] = spec.thighIn;
    if (profile.thighIn > maxT) {
      totalPenalty += (profile.thighIn - maxT) * 1.5;
      if (item.stretchLevel === 'rigid') {
        notes.push('Rigid weave near upper thigh — sizing up eases quad pull');
      }
    } else if (profile.thighIn < minT) {
      totalPenalty += (minT - profile.thighIn) * 0.5;
    }
  }

  if (profile.bustIn && spec.bustIn) {
    comparisons++;
    const [minB, maxB] = spec.bustIn;
    if (profile.bustIn < minB) totalPenalty += (minB - profile.bustIn) * 0.9;
    else if (profile.bustIn > maxB) totalPenalty += (profile.bustIn - maxB) * 1.4;
  }

  if (comparisons === 0) {
    return { distance: 999 };
  }

  if (profile.inseamIn && spec.inseamIn && Math.abs(profile.inseamIn - spec.inseamIn) >= 2.5) {
    if (spec.inseamIn > profile.inseamIn + 2) {
      notes.push(`${spec.inseamIn}" inseam runs long vs. your ${profile.inseamIn}" inseam`);
    } else if (spec.inseamIn < profile.inseamIn - 2 && item.category !== 'activewear') {
      notes.push(`${spec.inseamIn}" ankle length hits slightly cropped on a ${profile.inseamIn}" inseam`);
    }
  }

  return {
    distance: totalPenalty / comparisons,
    note: notes[0],
  };
}

function computeQueryRelevance(item: CatalogItem, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 1;

  const haystack = [
    item.brand,
    item.styleName,
    item.category,
    item.washOrColor,
    item.riseOrCut,
    item.fabricSummary,
    item.description,
    ...item.athleticTags,
  ]
    .join(' ')
    .toLowerCase();

  // Synonym expansion for natural-language requests
  const normalizedQuery = q
    .replace(/\bjean\b/g, 'jeans')
    .replace(/\bdenim\b/g, 'jeans denim')
    .replace(/\blegging\b/g, 'leggings activewear')
    .replace(/\bpant\b/g, 'trousers pant')
    .replace(/\bpants\b/g, 'trousers pants')
    .replace(/\bquad\b/g, 'quads thigh athletic')
    .replace(/\bshoulders\b/g, 'shoulder lats')
    .replace(/\brun\b/g, 'running sprint track')
    .replace(/\blift\b/g, 'lifting squat athletic')
    .replace(/\bwork\b/g, 'trousers blazer tailored');

  const tokens = normalizedQuery
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !['for', 'the', 'and', 'with', 'that', 'need', 'want', 'find', 'me', 'good', 'best', 'some'].includes(t));

  if (tokens.length === 0) return 1;

  let hits = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) {
      hits += item.brand.toLowerCase().includes(token) || item.category.includes(token) ? 1.5 : 1;
    }
  }

  return hits / tokens.length;
}

export function generateFitRecommendations(params: {
  catalog: CatalogItem[];
  closet: WardrobeItem[];
  profile: UserProfile;
  baselineClusters: CommunityCoOccurrenceCluster[];
  liveSignals: CommunitySignal[];
  communityNotes: AnonymousFitNote[];
  query: string;
  categoryFilter: 'all' | GarmentCategory;
  athleticFilter: AthleticFocusFilter;
}): FitRecommendation[] {
  const {
    catalog,
    closet,
    profile,
    baselineClusters,
    liveSignals,
    communityNotes,
    query,
    categoryFilter,
    athleticFilter,
  } = params;

  const ownedTokens = new Set<string>();
  const tokenToClosetItem = new Map<string, WardrobeItem>();
  for (const piece of closet) {
    const t = normalizeTokenLower(
      normalizeClosetToken(piece.brand, piece.category, piece.size)
    );
    ownedTokens.add(t);
    tokenToClosetItem.set(t, piece);
  }

  const recommendations: FitRecommendation[] = [];

  for (const item of catalog) {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) {
      continue;
    }

    if (athleticFilter === 'athletic-quads') {
      const tagsText = `${item.athleticTags.join(' ')} ${item.riseOrCut} ${item.description}`.toLowerCase();
      if (!/(quad|thigh|curve|split-hem|pleat|squat|athletic)/.test(tagsText)) {
        continue;
      }
    } else if (athleticFilter === 'broad-shoulders') {
      const tagsText = `${item.athleticTags.join(' ')} ${item.riseOrCut} ${item.description}`.toLowerCase();
      if (!/(shoulder|lat|armhole|bust|halter|smocked)/.test(tagsText)) {
        continue;
      }
    } else if (athleticFilter === 'high-compression') {
      if (item.stretchLevel !== 'high-compression') {
        continue;
      }
    }

    const relevanceScore = computeQueryRelevance(item, query);
    if (query.trim().length > 0 && relevanceScore < 0.25) {
      continue;
    }

    // 1. Collaborative filtering votes from baseline community clusters + live Firestore signals
    const sizeVotes = new Map<string, number>();
    let bestClusterMatch: {
      cluster: CommunityCoOccurrenceCluster;
      matchedItems: WardrobeItem[];
    } | null = null;
    let totalCommunitySupport = 0;

    for (const cluster of baselineClusters) {
      if (cluster.targetItemId !== item.id) continue;
      const required = cluster.requiredOwnedTokens.map(normalizeTokenLower);
      const matchedTokens = required.filter((t) => ownedTokens.has(t));
      if (matchedTokens.length === 0) continue;

      const coverage = matchedTokens.length / required.length;
      const weight = coverage * cluster.matchRatePct * (1 + matchedTokens.length * 0.65);
      sizeVotes.set(cluster.targetSize, (sizeVotes.get(cluster.targetSize) || 0) + weight);
      totalCommunitySupport += Math.round(cluster.sampleSize * (cluster.matchRatePct / 100));

      if (
        !bestClusterMatch ||
        matchedTokens.length > bestClusterMatch.matchedItems.length ||
        (matchedTokens.length === bestClusterMatch.matchedItems.length &&
          cluster.matchRatePct > bestClusterMatch.cluster.matchRatePct)
      ) {
        bestClusterMatch = {
          cluster,
          matchedItems: matchedTokens
            .map((t) => tokenToClosetItem.get(t))
            .filter((x): x is WardrobeItem => Boolean(x)),
        };
      }
    }

    // Blend live Firestore anonymous community signals
    let liveSignalBoostCount = 0;
    for (const sig of liveSignals) {
      const sameBrandAndCat =
        sig.brand.toLowerCase() === item.brand.toLowerCase() &&
        sig.category === item.category;
      if (!sameBrandAndCat) continue;

      const exactOrCutMatch =
        sig.styleName.toLowerCase() === item.styleName.toLowerCase() ||
        sig.riseOrCut.toLowerCase().includes(item.riseOrCut.split('·')[0].trim().toLowerCase());

      const sigTokens = sig.pairedKeys.map(normalizeTokenLower);
      const overlapCount = sigTokens.filter((t) => ownedTokens.has(t)).length;
      if (overlapCount > 0 && item.availableSizes.includes(sig.size)) {
        const signalWeight = exactOrCutMatch ? overlapCount * 42 : overlapCount * 18;
        sizeVotes.set(sig.size, (sizeVotes.get(sig.size) || 0) + signalWeight);
        liveSignalBoostCount++;
        totalCommunitySupport++;
      }
    }

    // 1b. Small intra-brand weight: current sizing within the same brand informs other clothes in that brand
    const targetBrandLower = item.brand.trim().toLowerCase();
    const sameBrandItems = closet.filter(
      (piece) => piece.brand.trim().toLowerCase() === targetBrandLower
    );
    const sameBrandSameCategory = sameBrandItems.some((p) => p.category === item.category);

    for (const brandPiece of sameBrandItems) {
      const directSize = brandPiece.size.trim().toUpperCase();
      let mappedSize: string | null = null;

      if (
        brandPiece.category === item.category &&
        item.availableSizes.includes(directSize)
      ) {
        mappedSize = directSize;
        if (brandPiece.fitFeel === 'runs-small') {
          mappedSize = stepSize(item, mappedSize, -1);
        } else if (brandPiece.fitFeel === 'runs-large') {
          mappedSize = stepSize(item, mappedSize, 1);
        }
      } else {
        const estWaist = parseWaistEquivalent(brandPiece);
        if (estWaist !== null) {
          mappedSize = closestSizeByWaist(item, estWaist + item.sizingOffset * 0.45);
        }
      }

      if (mappedSize && item.availableSizes.includes(mappedSize)) {
        const intraBrandVote = brandPiece.category === item.category ? 24 : 16;
        sizeVotes.set(mappedSize, (sizeVotes.get(mappedSize) || 0) + intraBrandVote);
      }
    }

    // 2. Closet inference via waist-equivalent translation across categories
    const waistEstimates: { value: number; item: WardrobeItem; priority: number }[] = [];
    for (const piece of closet) {
      const est = parseWaistEquivalent(piece);
      if (est !== null) {
        const sameCategory = piece.category === item.category ? 2 : 1;
        const sameBrand = piece.brand.trim().toLowerCase() === targetBrandLower ? 0.85 : 0;
        waistEstimates.push({
          value: est,
          item: piece,
          priority: sameCategory + sameBrand,
        });
      }
    }

    let predictedSize: string | null = null;
    let matchMethod: FitRecommendation['matchMethod'] = 'baseline-guide';
    let confidencePct: number | null = null;
    let matchHeadline = 'Community sizing baseline';
    const matchDetails: string[] = [];
    let matchedClosetItems: WardrobeItem[] = [];

    if (sizeVotes.size > 0 && bestClusterMatch) {
      // Highest weighted vote wins (community co-ownership + small intra-brand signal)
      let topSize = bestClusterMatch.cluster.targetSize;
      let topVote = -1;
      for (const [size, vote] of sizeVotes.entries()) {
        if (vote > topVote) {
          topVote = vote;
          topSize = size;
        }
      }
      predictedSize = topSize;
      matchMethod = 'community-overlap';
      matchedClosetItems = bestClusterMatch.matchedItems;
      const basePct = bestClusterMatch.cluster.matchRatePct;
      const intraBrandConfidenceBoost = sameBrandItems.length > 0 ? 2 : 0;
      confidencePct = Math.min(
        96,
        basePct + Math.min(12, liveSignalBoostCount * 3) + intraBrandConfidenceBoost
      );

      const ownedSummary = matchedClosetItems
        .map((m) => `${m.brand} ${m.size}`)
        .join(' + ');
      matchHeadline = `${confidencePct}% overlap with ${ownedSummary}`;
      matchDetails.push(
        `${bestClusterMatch.cluster.matchRatePct}% of ${bestClusterMatch.cluster.sampleSize} community members who own ${ownedSummary} wear size ${predictedSize} here.`
      );
      if (sameBrandItems.length > 0) {
        matchDetails.push(
          `Also weighted by your ${sameBrandItems[0].brand} (${sameBrandItems[0].size}) fit within the same brand.`
        );
      }
      if (bestClusterMatch.cluster.buildLabel) {
        matchDetails.push(`Strong community fit cluster for ${bestClusterMatch.cluster.buildLabel.toLowerCase()}.`);
      }
    } else if (sizeVotes.size > 0 && liveSignalBoostCount > 0) {
      let topSize = item.availableSizes[Math.floor(item.availableSizes.length / 2)] || 'M';
      let topVote = -1;
      for (const [size, vote] of sizeVotes.entries()) {
        if (vote > topVote) {
          topVote = vote;
          topSize = size;
        }
      }
      predictedSize = topSize;
      matchMethod = 'community-overlap';
      matchedClosetItems = closet.slice(0, 2);
      confidencePct = Math.min(93, 76 + Math.min(12, liveSignalBoostCount * 4) + (sameBrandItems.length > 0 ? 3 : 0));
      matchHeadline = `Community fit overlap (${confidencePct}% confidence)`;
      matchDetails.push(
        `Matched from anonymous community closet pairings for ${item.brand} ${item.category}.`
      );
      if (sameBrandItems.length > 0) {
        matchDetails.push(
          `Also weighted by your ${sameBrandItems[0].brand} (${sameBrandItems[0].size}) fit within the same brand.`
        );
      }
    } else if (sizeVotes.size > 0 && sameBrandItems.length > 0) {
      let topSize = item.availableSizes[Math.floor(item.availableSizes.length / 2)] || 'M';
      let topVote = -1;
      for (const [size, vote] of sizeVotes.entries()) {
        if (vote > topVote) {
          topVote = vote;
          topSize = size;
        }
      }
      predictedSize = topSize;
      matchMethod = 'closet-inference';
      matchedClosetItems = sameBrandItems.slice(0, 2);
      confidencePct = sameBrandSameCategory ? 84 : 79;
      matchHeadline = `Matched from your ${sameBrandItems[0].brand} ${sameBrandItems[0].size} sizing`;
      matchDetails.push(
        `Weighted from your current ${sameBrandItems[0].brand} (${sameBrandItems[0].size}) piece within the same brand.`
      );
    } else if (waistEstimates.length > 0) {
      let weightedSum = 0;
      let totalWeight = 0;
      for (const est of waistEstimates) {
        weightedSum += est.value * est.priority;
        totalWeight += est.priority;
      }
      const avgWaist = weightedSum / totalWeight + item.sizingOffset * 0.6;
      predictedSize = closestSizeByWaist(item, avgWaist);
      matchMethod = 'closet-inference';
      matchedClosetItems = waistEstimates
        .sort((a, b) => b.priority - a.priority)
        .slice(0, 2)
        .map((e) => e.item);
      confidencePct =
        (matchedClosetItems[0].category === item.category ? 82 : 74) +
        (sameBrandItems.length > 0 ? 3 : 0);
      matchHeadline = `Translated from ${matchedClosetItems.map((m) => `${m.brand} ${m.size}`).join(' & ')}`;
      matchDetails.push(
        `Matched across brands using your ${matchedClosetItems[0].brand} (${matchedClosetItems[0].size}) fit baseline and garment stretch profile.`
      );
    }

    // 3. Measurement & Athletic Proportion Calibration
    let measurementNote: string | undefined;
    if (
      item.sizeSpecs.length > 0 &&
      (profile.waistIn || profile.hipIn || profile.thighIn || profile.bustIn)
    ) {
      let bestSpecSize =
        predictedSize ?? (item.availableSizes[Math.floor(item.availableSizes.length / 2)] || 'M');
      let bestDist = Number.POSITIVE_INFINITY;
      let bestNote: string | undefined;

      for (const spec of item.sizeSpecs) {
        const res = scoreMeasurementFit(spec, profile, item);
        if (res.distance < bestDist) {
          bestDist = res.distance;
          bestSpecSize = spec.size;
          bestNote = res.note;
        }
      }

      if (bestDist < 900) {
        if (matchMethod === 'baseline-guide') {
          predictedSize = bestSpecSize;
          matchMethod = 'measurement-profile';
          confidencePct = bestDist < 0.8 ? 88 : 79;
          matchHeadline = 'Calibrated from your body measurements';
          matchDetails.push(`Aligned with your saved waist, hip, thigh, and bust measurements.`);
        } else if (predictedSize && bestSpecSize !== predictedSize && bestDist < 0.7) {
          // Slight nudge if measurements strongly prefer adjacent size
          matchDetails.push(
            `Your saved measurements sit closest to size ${bestSpecSize} (community predicts ${predictedSize}).`
          );
          if (profile.preferredFit === 'relaxed' || profile.athleteProfile) {
            predictedSize = bestSpecSize;
          }
        } else {
          confidencePct = Math.min(97, (confidencePct ?? 75) + 5);
          matchDetails.push('Confirmed by your saved body measurements.');
        }
        if (bestNote) measurementNote = bestNote;
      }
    }

    // Athletic & preference adjustments
    if (profile.athleteProfile && predictedSize) {
      if (
        item.category === 'outerwear' &&
        profile.shoulderFit === 'broad' &&
        !matchDetails.some((d) => d.includes('shoulder'))
      ) {
        const nudged = stepSize(item, predictedSize, 1);
        if (nudged !== predictedSize) {
          matchDetails.push(
            `Broad-shoulder athlete tip: size ${nudged} prevents upper-back pull over ${predictedSize}.`
          );
          predictedSize = nudged;
        }
      }
      if (
        item.stretchLevel === 'high-compression' &&
        profile.preferredFit === 'relaxed'
      ) {
        const nudged = stepSize(item, predictedSize, 1);
        if (nudged !== predictedSize) {
          matchDetails.push(`Sized up to ${nudged} for less compression across quads & glutes.`);
          predictedSize = nudged;
        }
      }
    }

    if (matchDetails.length === 0) {
      matchDetails.push(
        `Log pieces you already own in My Closet Data to replace the baseline guide with personalized cross-brand overlap.`
      );
    }

    // 4. Select relevant anonymous one-off community fit notes (never numbered, zero usernames)
    const itemNotes = communityNotes.filter((n) => n.itemId === item.id);
    const prioritizedNotes = [...itemNotes].sort((a, b) => {
      if (!predictedSize) return 0;
      const aMatch = a.sizeWorn.toUpperCase() === predictedSize.toUpperCase() ? 1 : 0;
      const bMatch = b.sizeWorn.toUpperCase() === predictedSize.toUpperCase() ? 1 : 0;
      return bMatch - aMatch;
    });

    const intraBrandRankBoost =
      sameBrandItems.length > 0 ? (sameBrandSameCategory ? 8 : 6) : 0;

    const sortScore =
      relevanceScore * 100 +
      (matchMethod === 'community-overlap' ? 30 : matchMethod === 'closet-inference' ? 18 : 8) +
      (confidencePct ?? 50) * 0.25 +
      intraBrandRankBoost;

    recommendations.push({
      item,
      predictedSize,
      confidencePct,
      relevanceScore: sortScore,
      matchMethod,
      matchHeadline,
      matchDetails,
      matchedClosetItems,
      communitySupportCount: Math.max(totalCommunitySupport, itemNotes.length * 14),
      relevantNotes: prioritizedNotes.slice(0, 3),
      measurementNote,
    });
  }

  return recommendations.sort((a, b) => b.relevanceScore - a.relevanceScore);
}
