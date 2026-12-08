import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  ExternalLink,
  Globe,
  Link2,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CatalogItem,
  FitRecommendation,
  FitTag,
  GarmentCategory,
  UserProfile,
  WardrobeItem,
} from '../types';
import { AthleticFocusFilter } from '../engine/fitMatcher';
import { GarmentVisual } from './GarmentVisual';
import { IntegratedStorefront } from './IntegratedStorefront';

interface ShopViewProps {
  recommendations: FitRecommendation[];
  closet: WardrobeItem[];
  profile: UserProfile;
  query: string;
  onQueryChange: (q: string) => void;
  categoryFilter: 'all' | GarmentCategory;
  onCategoryChange: (c: 'all' | GarmentCategory) => void;
  athleticFilter: AthleticFocusFilter;
  onAthleticFilterChange: (f: AthleticFocusFilter) => void;
  isSignedIn: boolean;
  onOpenClosetTab: () => void;
  onLoadSampleCloset: (preset: 'denim' | 'athlete') => Promise<void>;
  onToggleSave: (itemId: string) => void;
  onLogToCloset: (itemId: string, size: string) => Promise<void>;
  onAddAnonymousNote: (payload: {
    itemId: string;
    brand: string;
    styleName: string;
    sizeWorn: string;
    fitTag: FitTag;
    noteText: string;
    buildTag?: string;
  }) => Promise<void>;
  onImportProductUrl: (url: string) => Promise<CatalogItem>;
  onDiscoverItems: (query: string, category: 'all' | GarmentCategory) => Promise<CatalogItem[]>;
  onSyncLiveFeeds: () => Promise<number>;
  onRequestSignIn: () => void;
}

const CATEGORIES: Array<{ id: 'all' | GarmentCategory; label: string }> = [
  { id: 'all', label: 'All Pieces' },
  { id: 'jeans', label: 'Jeans' },
  { id: 'activewear', label: 'Activewear' },
  { id: 'tops', label: 'Tops & Bras' },
  { id: 'trousers', label: 'Trousers' },
  { id: 'dresses', label: 'Dresses' },
  { id: 'outerwear', label: 'Outerwear' },
];

const QUICK_PROMPTS = [
  'Low rise light wash jeans',
  'Squat-proof leggings for lifters',
  'Running shorts for athletic quads',
  'Blazer for broad shoulders',
];

export function ShopView({
  recommendations,
  closet,
  profile,
  query,
  onQueryChange,
  categoryFilter,
  onCategoryChange,
  athleticFilter,
  onAthleticFilterChange,
  isSignedIn,
  onOpenClosetTab,
  onLoadSampleCloset,
  onToggleSave,
  onLogToCloset,
  onAddAnonymousNote,
  onImportProductUrl,
  onDiscoverItems,
  onSyncLiveFeeds,
  onRequestSignIn,
}: ShopViewProps) {
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [activeStorefrontItemId, setActiveStorefrontItemId] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState<'denim' | 'athlete' | null>(null);
  const [showUrlImporter, setShowUrlImporter] = useState(false);
  const [importUrlInput, setImportUrlInput] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [discoveringStores, setDiscoveringStores] = useState(false);
  const [syncingFeeds, setSyncingFeeds] = useState(false);
  const [catalogStatusMsg, setCatalogStatusMsg] = useState<string | null>(null);
  const [catalogErrorMsg, setCatalogErrorMsg] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(24);

  const availableBrands = useMemo(() => {
    const brands = Array.from(new Set(recommendations.map((r) => r.item.brand)));
    return brands.sort((a, b) => a.localeCompare(b));
  }, [recommendations]);

  const filteredRecommendations = useMemo(() => {
    if (selectedBrand === 'all') return recommendations;
    const target = selectedBrand.toLowerCase();
    return recommendations.filter((r) => r.item.brand.toLowerCase() === target);
  }, [recommendations, selectedBrand]);

  const displayedRecommendations = useMemo(() => {
    if (selectedBrand !== 'all' || query.trim().length > 0) {
      return filteredRecommendations;
    }
    return filteredRecommendations.slice(0, visibleLimit);
  }, [filteredRecommendations, selectedBrand, query, visibleLimit]);

  const activeRecommendation = useMemo(() => {
    if (!activeStorefrontItemId) return null;
    return recommendations.find((r) => r.item.id === activeStorefrontItemId) || null;
  }, [recommendations, activeStorefrontItemId]);

  const handleLoadSample = async (preset: 'denim' | 'athlete') => {
    setLoadingSample(preset);
    try {
      await onLoadSampleCloset(preset);
    } finally {
      setLoadingSample(null);
    }
  };

  const runUrlImport = async (rawUrl: string) => {
    const clean = rawUrl.trim();
    if (!clean) return;
    setImportingUrl(true);
    setCatalogErrorMsg(null);
    setCatalogStatusMsg(null);
    try {
      const imported = await onImportProductUrl(clean);
      setImportUrlInput('');
      setShowUrlImporter(false);
      setSelectedBrand('all');
      onCategoryChange('all');
      setActiveStorefrontItemId(imported.id);
      setCatalogStatusMsg(`Added ${imported.brand} ${imported.styleName} to the shared catalog.`);
    } catch (err) {
      setCatalogErrorMsg(
        err instanceof Error ? err.message : 'Could not import product details from that URL.'
      );
    } finally {
      setImportingUrl(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runUrlImport(importUrlInput);
  };

  const handleDiscoverLive = async () => {
    const q = query.trim();
    if (q.length < 2) return;
    setDiscoveringStores(true);
    setCatalogErrorMsg(null);
    setCatalogStatusMsg(null);
    try {
      const found = await onDiscoverItems(q, categoryFilter);
      if (found.length === 0) {
        setCatalogErrorMsg(
          `No additional live products found for "${q}". Try pasting the exact product URL instead.`
        );
      } else {
        setSelectedBrand('all');
        setCatalogStatusMsg(
          `Added ${found.length} live ${found.length === 1 ? 'item' : 'items'} matching "${q}" to the catalog.`
        );
      }
    } catch (err) {
      setCatalogErrorMsg(
        err instanceof Error ? err.message : 'Live store discovery failed.'
      );
    } finally {
      setDiscoveringStores(false);
    }
  };

  const handleDiscoverBrand = async (brandName: string) => {
    setDiscoveringStores(true);
    setCatalogErrorMsg(null);
    setCatalogStatusMsg(null);
    try {
      const found = await onDiscoverItems(brandName, categoryFilter);
      if (found.length === 0) {
        setCatalogErrorMsg(
          `No additional live items returned for ${brandName}. Try pasting a product URL from ${brandName} above.`
        );
      } else {
        setCatalogStatusMsg(
          `Added ${found.length} more ${brandName} ${found.length === 1 ? 'piece' : 'pieces'} to your recommendations.`
        );
      }
    } catch (err) {
      setCatalogErrorMsg(
        err instanceof Error ? err.message : `Unable to load more ${brandName} items right now.`
      );
    } finally {
      setDiscoveringStores(false);
    }
  };

  const handleSyncFeeds = async () => {
    setSyncingFeeds(true);
    setCatalogErrorMsg(null);
    setCatalogStatusMsg(null);
    try {
      const addedCount = await onSyncLiveFeeds();
      setCatalogStatusMsg(
        addedCount > 0
          ? `Synced ${addedCount} live drops directly into your recommendations.`
          : 'Live partner store drops are already synced.'
      );
    } catch (err) {
      setCatalogErrorMsg(
        err instanceof Error ? err.message : 'Unable to sync live brand feeds.'
      );
    } finally {
      setSyncingFeeds(false);
    }
  };

  const queryLooksLikeUrl = /^https?:\/\/\S+/i.test(query.trim());

  // If a brand storefront is active inside Shopping, render it seamlessly in place
  if (activeRecommendation) {
    const isSaved = profile.savedItemIds.includes(activeRecommendation.item.id);
    const isOwned = closet.some(
      (c) =>
        c.catalogItemId === activeRecommendation.item.id ||
        (c.brand.toLowerCase() === activeRecommendation.item.brand.toLowerCase() &&
          c.styleName.toLowerCase() === activeRecommendation.item.styleName.toLowerCase())
    );

    return (
      <div className="space-y-6">
        <IntegratedStorefront
          recommendation={activeRecommendation}
          isSaved={isSaved}
          isOwned={isOwned}
          isSignedIn={isSignedIn}
          onClose={() => setActiveStorefrontItemId(null)}
          onToggleSave={onToggleSave}
          onLogToCloset={onLogToCloset}
          onAddAnonymousNote={onAddAnonymousNote}
          onRequestSignIn={onRequestSignIn}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Fit Finder Hero + Query Bar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-8 bg-white border border-[#E7DFDB] rounded-xl p-6 lg:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[#A4031F]">
              Cross-brand fit finder · Everyday &amp; athletic sizing
            </p>
            <h1 className="text-3xl lg:text-4xl font-semibold text-[#3A445D] tracking-tight text-balance leading-[1.15]">
              Shop brands in the size that already fits your build.
            </h1>
            <p className="text-sm lg:text-base text-[#3A445D]/75 max-w-2xl leading-relaxed">
              Ask for any piece below. Our community fit graph translates the clothes you own
              plus optional measurements into exact sizes—then opens each brand&apos;s storefront
              right here.
            </p>
          </div>

          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#3A445D]/50 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Ask for recommendations (e.g. low rise light wash jeans, squat-proof leggings, running shorts)..."
                aria-label="Ask for clothing fit recommendations"
                className="w-full h-12 pl-10 pr-24 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] placeholder:text-[#3A445D]/45 focus:outline-none focus:border-[#3A445D]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQueryChange('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#3A445D]/65 hover:text-[#3A445D] cursor-pointer px-2 py-1"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#3A445D]/60 mr-1">Try:</span>
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onQueryChange(prompt)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    query.toLowerCase() === prompt.toLowerCase()
                      ? 'bg-[#3A445D] text-white'
                      : 'bg-[#FBF7F5] text-[#3A445D] border border-[#E7DFDB] hover:border-[#3A445D]/40'
                  }`}
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Live Catalog Expansion Controls */}
            <div className="pt-2 border-t border-[#E7DFDB] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUrlImporter((v) => !v);
                      setCatalogErrorMsg(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#3A445D] bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/45 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Link2 className="w-3.5 h-3.5 text-[#A4031F]" />
                    <span>{showUrlImporter ? 'Hide URL importer' : 'Paste any product URL'}</span>
                  </button>

                  {queryLooksLikeUrl ? (
                    <button
                      type="button"
                      onClick={() => runUrlImport(query)}
                      disabled={importingUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{importingUrl ? 'Importing...' : 'Check fit for pasted URL'}</span>
                    </button>
                  ) : query.trim().length >= 2 ? (
                    <button
                      type="button"
                      onClick={handleDiscoverLive}
                      disabled={discoveringStores}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#3A445D] rounded-lg hover:bg-[#2B3347] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>
                        {discoveringStores
                          ? 'Searching live stores...'
                          : `Search live stores for "${query.trim().slice(0, 28)}"`}
                      </span>
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={handleSyncFeeds}
                  disabled={syncingFeeds}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3A445D]/75 hover:text-[#A4031F] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingFeeds ? 'animate-spin' : ''}`} />
                  <span>{syncingFeeds ? 'Syncing live stores...' : 'Sync live store drops'}</span>
                </button>
              </div>

              {showUrlImporter && (
                <form onSubmit={handleUrlSubmit} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    required
                    value={importUrlInput}
                    onChange={(e) => setImportUrlInput(e.target.value)}
                    placeholder="https://... (paste any clothing product link from any brand)"
                    aria-label="Paste product URL to import"
                    className="flex-1 h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] placeholder:text-[#3A445D]/45 focus:outline-none focus:border-[#3A445D]"
                  />
                  <button
                    type="submit"
                    disabled={importingUrl || !importUrlInput.trim()}
                    className="h-10 px-4 text-xs font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {importingUrl ? 'Importing item...' : 'Import & Predict Size'}
                  </button>
                </form>
              )}

              {catalogStatusMsg && (
                <p className="text-xs font-medium text-[#3A445D] bg-[#C0E8F9]/40 border border-[#C0E8F9] rounded-lg px-3 py-2">
                  {catalogStatusMsg}
                </p>
              )}
              {catalogErrorMsg && (
                <p className="text-xs font-medium text-[#A4031F] bg-[#FFD4CA]/45 border border-[#D33F49]/40 rounded-lg px-3 py-2">
                  {catalogErrorMsg}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right Hero Anchor: Closet Baseline Summary / Quick Calibration */}
        <div className="lg:col-span-4 bg-[#FFD4CA]/35 border border-[#FFD4CA] rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#3A445D]">
                Your Fit Baseline
              </span>
              <span className="text-xs font-medium text-[#A4031F] tabular-nums">
                {closet.length} {closet.length === 1 ? 'piece' : 'pieces'} logged
              </span>
            </div>

            {closet.length === 0 ? (
              <div className="space-y-3 pt-1">
                <p className="text-sm text-[#3A445D] leading-relaxed">
                  Add clothes you already own that fit well—or load a sample pair below to see
                  how community overlap predicts your size.
                </p>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadSample('denim')}
                    disabled={loadingSample !== null}
                    className="w-full px-3.5 py-2 text-xs font-medium text-left bg-white border border-[#E7DFDB] rounded-lg hover:border-[#A4031F] transition-colors cursor-pointer flex items-center justify-between"
                  >
                    <span>Test Denim Pair: Hollister 24 + Gap 26</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#A4031F] shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSample('athlete')}
                    disabled={loadingSample !== null}
                    className="w-full px-3.5 py-2 text-xs font-medium text-left bg-white border border-[#E7DFDB] rounded-lg hover:border-[#A4031F] transition-colors cursor-pointer flex items-center justify-between"
                  >
                    <span>Test Athlete Pair: Align 6 + Nike Pro M</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#A4031F] shrink-0" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                <p className="text-xs text-[#3A445D]/75">
                  Active pieces powering your size predictions:
                </p>
                <ul className="space-y-1.5">
                  {closet.slice(0, 3).map((item) => (
                    <li
                      key={item.id}
                      className="text-xs text-[#3A445D] bg-white/80 border border-[#E7DFDB] rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="truncate font-medium">
                        {item.brand} · {item.styleName}
                      </span>
                      <span className="font-semibold text-[#A4031F] tabular-nums shrink-0">
                        {item.size}
                      </span>
                    </li>
                  ))}
                </ul>
                {closet.length > 3 && (
                  <p className="text-xs text-[#3A445D]/65 tabular-nums">
                    +{closet.length - 3} more in My Closet Data
                  </p>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenClosetTab}
            className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] transition-colors cursor-pointer whitespace-nowrap"
          >
            {closet.length === 0 ? 'Add My Own Clothes' : 'Manage My Closet Data'}
          </button>
        </div>
      </section>

      {/* Filter Bar: Categories + Athletic Build Focus + Partner Brands */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Category Segmented Controls */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F2EAE5] rounded-lg">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onCategoryChange(cat.id);
                  setSelectedBrand('all');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === cat.id
                    ? 'bg-white text-[#3A445D] shadow-xs'
                    : 'text-[#3A445D]/70 hover:text-[#3A445D]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Athlete / Build Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs text-[#3A445D]/70">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Build fit:</span>
            </span>
            {(
              [
                { id: 'all', label: 'All Builds' },
                { id: 'athletic-quads', label: 'Athletic Quads' },
                { id: 'broad-shoulders', label: 'Broad Shoulders' },
                { id: 'high-compression', label: 'High Compression' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onAthleticFilterChange(f.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  athleticFilter === f.id
                    ? 'bg-[#C0E8F9]/60 border-[#3A445D]/40 text-[#3A445D]'
                    : 'bg-white border-[#E7DFDB] text-[#3A445D]/75 hover:text-[#3A445D]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Partner Brand Filter Strip */}
        {availableBrands.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#3A445D]/60">Storefront:</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedBrand('all');
                  setVisibleLimit(24);
                }}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                  selectedBrand === 'all'
                    ? 'bg-[#3A445D] text-white'
                    : 'text-[#3A445D]/75 hover:bg-white'
                }`}
              >
                All Brands ({recommendations.length})
              </button>
              {availableBrands.map((brand) => (
                <button
                  key={brand}
                  type="button"
                  onClick={() => setSelectedBrand(brand)}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    selectedBrand === brand
                      ? 'bg-[#3A445D] text-white'
                      : 'text-[#3A445D]/75 hover:bg-white'
                  }`}
                >
                  {brand}
                </button>
              ))}
            </div>

            {selectedBrand !== 'all' && (
              <button
                type="button"
                onClick={() => handleDiscoverBrand(selectedBrand)}
                disabled={discoveringStores}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A4031F] hover:underline disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>
                  {discoveringStores
                    ? `Finding more ${selectedBrand}...`
                    : `Load more ${selectedBrand} pieces`}
                </span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Recommendations Grid */}
      {filteredRecommendations.length === 0 ? (
        <div className="bg-white border border-[#E7DFDB] rounded-xl p-10 text-center space-y-4">
          <p className="text-base font-medium text-[#3A445D]">
            No local matches yet for &ldquo;{query}&rdquo; with the current filters.
          </p>
          <p className="text-sm text-[#3A445D]/70 max-w-lg mx-auto">
            Search live partner storefronts and brands online to add matching items directly into
            the catalog, or paste a specific product URL above.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {query.trim().length >= 2 && !queryLooksLikeUrl && (
              <button
                type="button"
                onClick={handleDiscoverLive}
                disabled={discoveringStores}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>
                  {discoveringStores
                    ? 'Searching live stores...'
                    : `Search Live Stores for "${query.trim()}"`}
                </span>
              </button>
            )}
            {queryLooksLikeUrl && (
              <button
                type="button"
                onClick={() => runUrlImport(query)}
                disabled={importingUrl}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 cursor-pointer"
              >
                <Link2 className="w-4 h-4" />
                <span>{importingUrl ? 'Importing...' : 'Import Pasted Product URL'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                onCategoryChange('all');
                onAthleticFilterChange('all');
                setSelectedBrand('all');
              }}
              className="px-4 py-2 text-sm font-medium text-[#3A445D] bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/40 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedRecommendations.map((rec) => {
            const { item, predictedSize, confidencePct, matchHeadline, relevantNotes } = rec;
            const isSaved = profile.savedItemIds.includes(item.id);
            const leadNote = relevantNotes[0];

            return (
              <article
                key={item.id}
                className="bg-white border border-[#E7DFDB] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
              >
                {/* Garment Visual */}
                <button
                  type="button"
                  onClick={() => setActiveStorefrontItemId(item.id)}
                  className="aspect-[4/3] w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#3A445D]"
                >
                  <GarmentVisual
                    silhouette={item.silhouetteType}
                    colorHex={item.colorHex}
                    secondaryHex={item.secondaryHex}
                    brand={item.brand}
                    styleName={item.styleName}
                    remoteImageUrl={item.remoteImageUrl}
                    imageUrl={item.imageUrl}
                    imageFocusClass={item.imageFocusClass}
                    imageFilterClass={item.imageFilterClass}
                    imageFitMode={item.imageFitMode}
                    className="w-full h-full"
                  />
                </button>

                {/* Card Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    {/* Clean unboxed metadata (Zero-Pill Discipline) */}
                    <div className="flex items-center justify-between gap-2 text-xs text-[#3A445D]/70">
                      <span className="truncate">
                        <span className="font-semibold text-[#3A445D]">{item.brand}</span>
                        {' · '}
                        {item.washOrColor}
                      </span>
                      <span className="font-semibold text-[#3A445D] tabular-nums shrink-0">
                        ${item.priceUsd}
                      </span>
                    </div>

                    <h3 className="text-base font-semibold text-[#3A445D] leading-snug">
                      <a
                        href={item.retailerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-[#A4031F] hover:underline underline-offset-4 transition-colors"
                      >
                        {item.styleName}
                        <ExternalLink
                          className="w-3.5 h-3.5 inline-block ml-1.5 -mt-0.5 text-[#3A445D]/45"
                          aria-hidden="true"
                        />
                      </a>
                    </h3>

                    <p className="text-xs text-[#3A445D]/65">{item.riseOrCut}</p>

                    {/* Predicted Size Strip */}
                    <div className="bg-[#FFD4CA]/35 rounded-lg px-3.5 py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#3A445D] tabular-nums">
                          {rec.matchMethod !== 'baseline-guide' && predictedSize
                            ? `Your fit: Size ${predictedSize}`
                            : ''}
                        </span>
                        <span className="text-xs font-medium text-[#A4031F] tabular-nums">
                          {rec.matchMethod === 'baseline-guide' || confidencePct === null
                            ? 'No data given'
                            : `${confidencePct}% confidence`}
                        </span>
                      </div>
                      <p className="text-xs text-[#3A445D]/80 leading-snug">{matchHeadline}</p>
                    </div>

                    {/* One-Off Anonymous Community Fit Note */}
                    {leadNote && (
                      <p className="text-xs text-[#3A445D]/75 leading-relaxed border-t border-[#E7DFDB] pt-2.5">
                        <span className="font-medium text-[#3A445D]">
                          Anonymous note (Size {leadNote.sizeWorn}):
                        </span>{' '}
                        &ldquo;{leadNote.noteText}&rdquo;
                      </p>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveStorefrontItemId(item.id)}
                      className="flex-1 py-2 px-3.5 text-xs font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {rec.matchMethod !== 'baseline-guide' && predictedSize
                        ? `Open Storefront · Size ${predictedSize}`
                        : 'Open Storefront'}
                    </button>

                    <a
                      href={item.retailerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Shop on ${item.brandDomain}`}
                      aria-label={`Shop ${item.brand} ${item.styleName} on ${item.brandDomain}`}
                      className="p-2 text-[#3A445D]/75 hover:text-[#3A445D] border border-[#E7DFDB] rounded-lg transition-colors shrink-0"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>

                    <button
                      type="button"
                      onClick={() => onToggleSave(item.id)}
                      aria-label={isSaved ? 'Unsave garment' : 'Save garment'}
                      className={`p-2 border rounded-lg transition-colors shrink-0 cursor-pointer ${
                        isSaved
                          ? 'bg-[#C0E8F9]/50 border-[#3A445D]/30 text-[#3A445D]'
                          : 'border-[#E7DFDB] text-[#3A445D]/70 hover:text-[#3A445D]'
                      }`}
                    >
                      <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#3A445D]' : ''}`} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
          </div>

          {displayedRecommendations.length < filteredRecommendations.length && (
            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 24)}
                className="px-5 py-2.5 text-sm font-medium text-[#3A445D] bg-white border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/45 transition-colors cursor-pointer"
              >
                Show more recommendations ({filteredRecommendations.length - displayedRecommendations.length} more)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
