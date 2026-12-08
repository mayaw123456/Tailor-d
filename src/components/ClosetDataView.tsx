import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, HelpCircle, Plus, Search, Tag, Trash2 } from 'lucide-react';
import {
  CatalogItem,
  FitFeel,
  GarmentCategory,
  PreferredFit,
  ShoulderFit,
  StretchLevel,
  UserProfile,
  WardrobeItem,
} from '../types';
import { QUICK_CLOSET_PRESETS } from '../data/catalogAndCommunity';
import { GarmentVisual } from './GarmentVisual';

interface ClosetDataViewProps {
  closet: WardrobeItem[];
  profile: UserProfile;
  catalog: CatalogItem[];
  isSignedIn: boolean;
  onAddWardrobeItem: (input: {
    brand: string;
    styleName: string;
    category: GarmentCategory;
    washOrColor: string;
    riseOrCut: string;
    size: string;
    fitFeel: FitFeel;
    stretchLevel: StretchLevel;
    catalogItemId?: string;
    anonymousNote?: string;
    sharedAnonymously: boolean;
  }) => Promise<void>;
  onRemoveWardrobeItem: (itemId: string) => Promise<void>;
  onSaveProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onDiscoverItems: (query: string, category?: GarmentCategory) => Promise<CatalogItem[]>;
  onGoToShop: () => void;
  onRequestSignIn: () => void;
}

const BRAND_SUGGESTIONS = [
  'Hollister',
  'Gap',
  'Edikted',
  'Abercrombie & Fitch',
  "Levi's",
  'AGOLDE',
  'lululemon',
  'Gymshark',
  'Nike',
  'Vuori',
  'Alo Yoga',
  'Athleta',
  'Aritzia',
  'Reformation',
  'Madewell',
  'Zara',
  'SKIMS',
];

const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  jeans: 'Jeans & Denim',
  activewear: 'Activewear & Leggings',
  tops: 'Tops & Sports Bras',
  trousers: 'Trousers & Pants',
  dresses: 'Dresses',
  outerwear: 'Outerwear & Blazers',
};

const FIT_FEEL_LABELS: Record<FitFeel, string> = {
  'true-to-size': 'True to size',
  'runs-small': 'Runs small',
  'runs-large': 'Runs large',
  'athletic-roomy': 'Roomy for athletic build',
};

export function ClosetDataView({
  closet,
  profile,
  catalog,
  isSignedIn,
  onAddWardrobeItem,
  onRemoveWardrobeItem,
  onSaveProfile,
  onDiscoverItems,
  onGoToShop,
  onRequestSignIn,
}: ClosetDataViewProps) {
  // Garment form state
  const [brand, setBrand] = useState('');
  const [styleName, setStyleName] = useState('');
  const [category, setCategory] = useState<GarmentCategory>('jeans');
  const [washOrColor, setWashOrColor] = useState('');
  const [riseOrCut, setRiseOrCut] = useState('');
  const [size, setSize] = useState('');
  const [fitFeel, setFitFeel] = useState<FitFeel>('true-to-size');
  const [stretchLevel, setStretchLevel] = useState<StretchLevel>('low-stretch');
  const [catalogItemId, setCatalogItemId] = useState<string | undefined>(undefined);
  const [anonymousNote, setAnonymousNote] = useState('');
  const [sharedAnonymously, setSharedAnonymously] = useState(true);
  const [savingItem, setSavingItem] = useState(false);
  const [itemSavedToast, setItemSavedToast] = useState<string | null>(null);

  // "Unsure style name?" helper state
  type StyleHelperMode = 'visual' | 'code' | 'photo';
  const [showStyleHelper, setShowStyleHelper] = useState(false);
  const [helperMode, setHelperMode] = useState<StyleHelperMode>('visual');
  const [visualFilter, setVisualFilter] = useState('');
  const [visualLimit, setVisualLimit] = useState(6);
  const [discoveringVisual, setDiscoveringVisual] = useState(false);

  const [styleCodeInput, setStyleCodeInput] = useState('');
  const [lookingUpCode, setLookingUpCode] = useState(false);
  const [codeResults, setCodeResults] = useState<CatalogItem[]>([]);
  const [codeMessage, setCodeMessage] = useState<string | null>(null);

  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoResult, setPhotoResult] = useState<{
    primary: {
      brand: string;
      styleName: string;
      category: GarmentCategory;
      washOrColor: string;
      riseOrCut: string;
      stretchLevel: StretchLevel;
      confidenceNote: string;
    };
    candidates: Array<{
      brand: string;
      styleName: string;
      category: GarmentCategory;
      washOrColor: string;
      riseOrCut: string;
      stretchLevel: StretchLevel;
    }>;
  } | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Profile & measurements form state
  const [athleteProfile, setAthleteProfile] = useState(profile.athleteProfile);
  const [sportOrActivity, setSportOrActivity] = useState(profile.sportOrActivity || '');
  const [preferredFit, setPreferredFit] = useState<PreferredFit>(profile.preferredFit);
  const [shoulderFit, setShoulderFit] = useState<ShoulderFit>(
    profile.shoulderFit || 'standard'
  );
  const [waistIn, setWaistIn] = useState(profile.waistIn ? String(profile.waistIn) : '');
  const [hipIn, setHipIn] = useState(profile.hipIn ? String(profile.hipIn) : '');
  const [thighIn, setThighIn] = useState(profile.thighIn ? String(profile.thighIn) : '');
  const [inseamIn, setInseamIn] = useState(profile.inseamIn ? String(profile.inseamIn) : '');
  const [bustIn, setBustIn] = useState(profile.bustIn ? String(profile.bustIn) : '');
  const [heightIn, setHeightIn] = useState(profile.heightIn ? String(profile.heightIn) : '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedToast, setProfileSavedToast] = useState(false);

  useEffect(() => {
    setAthleteProfile(profile.athleteProfile);
    setSportOrActivity(profile.sportOrActivity || '');
    setPreferredFit(profile.preferredFit);
    setShoulderFit(profile.shoulderFit || 'standard');
    setWaistIn(profile.waistIn ? String(profile.waistIn) : '');
    setHipIn(profile.hipIn ? String(profile.hipIn) : '');
    setThighIn(profile.thighIn ? String(profile.thighIn) : '');
    setInseamIn(profile.inseamIn ? String(profile.inseamIn) : '');
    setBustIn(profile.bustIn ? String(profile.bustIn) : '');
    setHeightIn(profile.heightIn ? String(profile.heightIn) : '');
  }, [profile]);

  const applyPreset = (preset: (typeof QUICK_CLOSET_PRESETS)[number]) => {
    setBrand(preset.brand);
    setStyleName(preset.styleName);
    setCategory(preset.category);
    setWashOrColor(preset.washOrColor);
    setRiseOrCut(preset.riseOrCut);
    setSize(preset.size);
    setFitFeel(preset.fitFeel);
    setStretchLevel(preset.stretchLevel);
    setCatalogItemId(preset.catalogItemId);
  };

  const applyCatalogSelection = (item: {
    brand: string;
    styleName: string;
    category: GarmentCategory;
    washOrColor: string;
    riseOrCut: string;
    stretchLevel: StretchLevel;
    id?: string;
  }) => {
    setBrand(item.brand);
    setStyleName(item.styleName);
    setCategory(item.category);
    setWashOrColor(item.washOrColor);
    setRiseOrCut(item.riseOrCut);
    setStretchLevel(item.stretchLevel);
    setCatalogItemId(item.id);
    setShowStyleHelper(false);
    setItemSavedToast(`Matched style: ${item.brand} ${item.styleName}. Enter your size worn and save.`);
  };

  const similarCatalogItems = useMemo(() => {
    const brandLower = brand.trim().toLowerCase();
    const filterLower = visualFilter.trim().toLowerCase();
    const scored = catalog
      .map((item) => {
        let score = 0;
        if (item.category === category) score += 10;
        if (brandLower && item.brand.toLowerCase().includes(brandLower)) score += 14;
        if (filterLower) {
          const hay = `${item.brand} ${item.styleName} ${item.washOrColor} ${item.riseOrCut} ${item.category}`.toLowerCase();
          if (!hay.includes(filterLower)) return null;
          score += 5;
        }
        if (item.remoteImageUrl || item.imageUrl) score += 2;
        return { item, score };
      })
      .filter((entry): entry is { item: CatalogItem; score: number } => entry !== null)
      .sort((a, b) => b.score - a.score);
    return scored.map((s) => s.item);
  }, [catalog, brand, category, visualFilter]);

  const handleVisualLiveSearch = async () => {
    const searchTerm = [brand.trim(), visualFilter.trim(), category].filter(Boolean).join(' ');
    if (!searchTerm) return;
    setDiscoveringVisual(true);
    try {
      await onDiscoverItems(searchTerm, category);
    } finally {
      setDiscoveringVisual(false);
    }
  };

  const handleStyleCodeLookup = async () => {
    const code = styleCodeInput.trim();
    if (code.length < 2) {
      setCodeMessage('Enter at least 2 characters from the inner care tag or waistband dot.');
      return;
    }
    setLookingUpCode(true);
    setCodeMessage(null);
    try {
      const resp = await fetch('/api/catalog/lookup-style-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          styleCode: code,
          brand: brand.trim() || undefined,
          category,
        }),
      });
      const data = (await resp.json()) as {
        items?: CatalogItem[];
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        setCodeResults([]);
        setCodeMessage(data.error || 'Unable to look up that code right now.');
        return;
      }
      const found = Array.isArray(data.items) ? data.items : [];
      setCodeResults(found);
      if (found.length === 0) {
        setCodeMessage(
          data.message || 'No matching styles found for that code. Try "Looks like mine" or AI Photo Match.'
        );
      }
    } catch {
      setCodeMessage('Unable to reach style-code lookup right now.');
    } finally {
      setLookingUpCode(false);
    }
  };

  const resizeImageToJpegBase64 = (file: File): Promise<{ base64: string; dataUrl: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read the selected photo.'));
      reader.onload = () => {
        const srcUrl = typeof reader.result === 'string' ? reader.result : '';
        const img = new Image();
        img.onerror = () => reject(new Error('Unsupported image format. Please choose a JPEG or PNG photo.'));
        img.onload = () => {
          const maxDim = 1024;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Unable to prepare photo for analysis.'));
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
          resolve({ base64, dataUrl });
        };
        img.src = srcUrl;
      };
      reader.readAsDataURL(file);
    });

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setPhotoResult(null);
    setAnalyzingPhoto(true);
    try {
      const { base64, dataUrl } = await resizeImageToJpegBase64(file);
      setPhotoPreviewUrl(dataUrl);
      const resp = await fetch('/api/catalog/identify-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: 'image/jpeg',
          brand: brand.trim() || undefined,
          category,
        }),
      });
      const data = (await resp.json()) as {
        primary?: {
          brand: string;
          styleName: string;
          category: GarmentCategory;
          washOrColor: string;
          riseOrCut: string;
          stretchLevel: StretchLevel;
          confidenceNote: string;
        };
        candidates?: Array<{
          brand: string;
          styleName: string;
          category: GarmentCategory;
          washOrColor: string;
          riseOrCut: string;
          stretchLevel: StretchLevel;
        }>;
        error?: string;
      };
      if (!resp.ok || !data.primary) {
        setPhotoError(data.error || 'Could not identify this photo.');
        return;
      }
      setPhotoResult({
        primary: data.primary,
        candidates: Array.isArray(data.candidates) ? data.candidates : [],
      });
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Photo identification failed.');
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  const handleItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brand.trim() || !styleName.trim() || !size.trim()) return;
    setSavingItem(true);
    setItemSavedToast(null);
    try {
      await onAddWardrobeItem({
        brand: brand.trim(),
        styleName: styleName.trim(),
        category,
        washOrColor: washOrColor.trim() || 'Classic',
        riseOrCut: riseOrCut.trim() || 'Standard Cut',
        size: size.trim(),
        fitFeel,
        stretchLevel,
        catalogItemId,
        anonymousNote: anonymousNote.trim() || undefined,
        sharedAnonymously,
      });
      setItemSavedToast(`Added ${brand.trim()} (${size.trim()}) to your fit baseline.`);
      setBrand('');
      setStyleName('');
      setWashOrColor('');
      setRiseOrCut('');
      setSize('');
      setAnonymousNote('');
      setCatalogItemId(undefined);
    } finally {
      setSavingItem(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSavedToast(false);
    try {
      const toOptionalNum = (val: string, min: number, max: number) => {
        const parsed = Number(val);
        if (!val.trim() || Number.isNaN(parsed)) return undefined;
        return Math.min(max, Math.max(min, parsed));
      };

      await onSaveProfile({
        athleteProfile,
        sportOrActivity: sportOrActivity.trim(),
        preferredFit,
        shoulderFit,
        waistIn: toOptionalNum(waistIn, 18, 65),
        hipIn: toOptionalNum(hipIn, 24, 75),
        thighIn: toOptionalNum(thighIn, 12, 45),
        inseamIn: toOptionalNum(inseamIn, 20, 40),
        bustIn: toOptionalNum(bustIn, 24, 65),
        heightIn: toOptionalNum(heightIn, 48, 84),
      });
      setProfileSavedToast(true);
      setTimeout(() => setProfileSavedToast(false), 3000);
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E7DFDB] pb-5">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-semibold text-[#3A445D] tracking-tight text-balance">
            Store your best-fitting pieces &amp; measurements
          </h1>
          <p className="text-sm text-[#3A445D]/75 max-w-2xl leading-relaxed">
            Every garment you log teaches the Fit Finder how your sizes translate across brands.
            Community contributions remain strictly anonymous with zero names or account numbers.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToShop}
          className="px-4 py-2 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          See Shop Recommendations
        </button>
      </div>

      {!isSignedIn && (
        <div className="bg-[#FFD4CA]/35 border border-[#FFD4CA] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-[#3A445D]">
            You&apos;re testing locally. Sign in with Google to persist your closet across sessions
            and contribute anonymous signals to the shared community graph.
          </p>
          <button
            type="button"
            onClick={onRequestSignIn}
            className="px-4 py-2 text-xs font-medium text-white bg-[#3A445D] rounded-lg hover:bg-[#2B3347] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Sign In to Sync
          </button>
        </div>
      )}

      {/* Main Two-Column Data Entry Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Garment Logger */}
        <section className="lg:col-span-7 bg-white border border-[#E7DFDB] rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#3A445D]">
              Log a garment you already own
            </h2>
            <p className="text-xs text-[#3A445D]/70">
              Quick-fill a common baseline piece or enter any item from your closet.
            </p>
          </div>

          {/* Quick-fill Preset Buttons */}
          <div className="flex flex-wrap gap-2">
            {QUICK_CLOSET_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="px-2.5 py-1.5 text-xs font-medium bg-[#FBF7F5] text-[#3A445D] border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/45 transition-colors cursor-pointer whitespace-nowrap"
              >
                + {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleItemSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Brand *
                </label>
                <input
                  type="text"
                  list="brand-suggestions"
                  required
                  maxLength={60}
                  placeholder="e.g. Hollister, lululemon, Gap"
                  value={brand}
                  onChange={(e) => {
                    setBrand(e.target.value);
                    setCatalogItemId(undefined);
                  }}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                />
                <datalist id="brand-suggestions">
                  {BRAND_SUGGESTIONS.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Category *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GarmentCategory)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Style name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  placeholder="e.g. Low-Rise Bootcut Jeans, Align 25&quot;"
                  value={styleName}
                  onChange={(e) => setStyleName(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                />
                <button
                  type="button"
                  onClick={() => setShowStyleHelper((v) => !v)}
                  className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#A4031F] hover:underline cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>{showStyleHelper ? 'Hide style finder' : 'Unsure style name'}</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Size worn *
                </label>
                <input
                  type="text"
                  required
                  maxLength={20}
                  placeholder="e.g. 24, 6, M"
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                />
              </div>
            </div>

            {showStyleHelper && (
              <div className="bg-[#FBF7F5] border-t border-b border-[#E7DFDB] -mx-6 px-6 py-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#3A445D]">
                    Find your garment style
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHelperMode('visual')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        helperMode === 'visual'
                          ? 'bg-[#3A445D] text-white border-[#3A445D]'
                          : 'bg-white text-[#3A445D] border-[#E7DFDB] hover:border-[#3A445D]/40'
                      }`}
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Looks like mine</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHelperMode('code')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        helperMode === 'code'
                          ? 'bg-[#3A445D] text-white border-[#3A445D]'
                          : 'bg-white text-[#3A445D] border-[#E7DFDB] hover:border-[#3A445D]/40'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>Tag / Style Code</span>
                      <span
                        className={
                          helperMode === 'code' ? 'text-[#FFD4CA]' : 'text-[#A4031F]'
                        }
                      >
                        · Most reliable
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHelperMode('photo')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        helperMode === 'photo'
                          ? 'bg-[#3A445D] text-white border-[#3A445D]'
                          : 'bg-white text-[#3A445D] border-[#E7DFDB] hover:border-[#3A445D]/40'
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>AI Photo Match</span>
                    </button>
                  </div>
                </div>

                {helperMode === 'visual' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder={`Filter ${CATEGORY_LABELS[category].toLowerCase()} by cut, wash, or brand...`}
                        value={visualFilter}
                        onChange={(e) => {
                          setVisualFilter(e.target.value);
                          setVisualLimit(6);
                        }}
                        className="flex-1 min-w-[200px] h-9 px-3 text-xs bg-white border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                      />
                      <button
                        type="button"
                        onClick={handleVisualLiveSearch}
                        disabled={discoveringVisual}
                        className="px-3.5 h-9 text-xs font-medium text-[#3A445D] bg-white border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/40 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {discoveringVisual ? 'Searching stores...' : 'Search live stores'}
                      </button>
                    </div>

                    {similarCatalogItems.length === 0 ? (
                      <p className="text-xs text-[#3A445D]/70 py-2">
                        No matching styles loaded locally yet. Click &ldquo;Search live stores&rdquo; above or switch to Tag / Style Code.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {similarCatalogItems.slice(0, visualLimit).map((item) => (
                            <div
                              key={item.id}
                              className="bg-white border border-[#E7DFDB] rounded-lg overflow-hidden flex items-stretch gap-3 p-2.5"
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
                                className="w-20 h-24 rounded-md shrink-0"
                              />
                              <div className="flex-1 min-w-0 flex flex-col justify-between">
                                <div className="space-y-0.5">
                                  <p className="text-xs text-[#3A445D]/70 truncate">
                                    <span className="font-semibold text-[#3A445D]">{item.brand}</span>
                                    {' · '}
                                    {item.washOrColor}
                                  </p>
                                  <p className="text-xs font-semibold text-[#3A445D] leading-snug line-clamp-2">
                                    {item.styleName}
                                  </p>
                                  <p className="text-[11px] text-[#3A445D]/65 truncate">
                                    {item.riseOrCut}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => applyCatalogSelection(item)}
                                  className="self-start mt-1.5 px-2.5 py-1 text-xs font-medium text-white bg-[#A4031F] rounded-md hover:bg-[#89021A] cursor-pointer whitespace-nowrap"
                                >
                                  Looks like mine
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                        {similarCatalogItems.length > visualLimit && (
                          <button
                            type="button"
                            onClick={() => setVisualLimit((v) => v + 6)}
                            className="text-xs font-medium text-[#3A445D] hover:text-[#A4031F] underline underline-offset-4 cursor-pointer"
                          >
                            Show more similar styles ({similarCatalogItems.length - visualLimit} more)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {helperMode === 'code' && (
                  <div className="space-y-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-[#3A445D]">
                        Tag &amp; Style Code Lookup{' '}
                        <span className="text-[#A4031F] font-semibold">· Most reliable</span>
                      </p>
                      <p className="text-xs text-[#3A445D]/70">
                        Check the inner care tag or waistband size dot for a style number or SKU (e.g. LW5EYAS, A056-811, 501, 31880).
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder="Enter tag or style code..."
                        value={styleCodeInput}
                        onChange={(e) => setStyleCodeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleStyleCodeLookup();
                          }
                        }}
                        className="flex-1 min-w-[180px] h-9 px-3 text-xs bg-white border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={handleStyleCodeLookup}
                        disabled={lookingUpCode}
                        className="px-4 h-9 text-xs font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {lookingUpCode ? 'Looking up...' : 'Look Up Code'}
                      </button>
                    </div>

                    {codeMessage && (
                      <p className="text-xs text-[#3A445D]/80">{codeMessage}</p>
                    )}

                    {codeResults.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {codeResults.map((item) => (
                          <div
                            key={item.id}
                            className="bg-white border border-[#E7DFDB] rounded-lg p-2.5 flex items-stretch gap-3"
                          >
                            <GarmentVisual
                              silhouette={item.silhouetteType}
                              colorHex={item.colorHex}
                              secondaryHex={item.secondaryHex}
                              brand={item.brand}
                              styleName={item.styleName}
                              remoteImageUrl={item.remoteImageUrl}
                              imageFitMode={item.imageFitMode}
                              className="w-16 h-20 rounded-md shrink-0"
                            />
                            <div className="flex-1 min-w-0 flex flex-col justify-between">
                              <div>
                                <p className="text-xs text-[#3A445D]/70 truncate">{item.brand}</p>
                                <p className="text-xs font-semibold text-[#3A445D] leading-snug line-clamp-2">
                                  {item.styleName}
                                </p>
                                <p className="text-[11px] text-[#3A445D]/65 truncate">
                                  {item.riseOrCut}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => applyCatalogSelection(item)}
                                className="self-start mt-1.5 px-2.5 py-1 text-xs font-medium text-white bg-[#3A445D] rounded-md hover:bg-[#2B3347] cursor-pointer whitespace-nowrap"
                              >
                                Use this style
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {helperMode === 'photo' && (
                  <div className="space-y-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-[#3A445D]">
                        Identify garment style from a photo
                      </p>
                      <p className="text-xs text-[#3A445D]/70">
                        Take or upload a clear photo of the full jeans/garment, waistband, or inner tag.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoSelected}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={analyzingPhoto}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>
                          {analyzingPhoto
                            ? 'Analyzing photo...'
                            : photoPreviewUrl
                            ? 'Try Another Photo'
                            : 'Take or Upload Photo'}
                        </span>
                      </button>

                      {photoPreviewUrl && (
                        <img
                          src={photoPreviewUrl}
                          alt="Uploaded garment preview"
                          className="w-12 h-12 object-cover rounded-lg border border-[#E7DFDB]"
                        />
                      )}
                    </div>

                    {photoError && (
                      <div className="space-y-1.5 text-xs text-[#A4031F]">
                        <p>{photoError}</p>
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => setHelperMode('code')}
                            className="font-medium underline cursor-pointer"
                          >
                            Switch to Tag / Style Code Lookup
                          </button>
                          <button
                            type="button"
                            onClick={() => setHelperMode('visual')}
                            className="font-medium underline cursor-pointer"
                          >
                            Browse &ldquo;Looks like mine&rdquo;
                          </button>
                        </div>
                      </div>
                    )}

                    {photoResult && (
                      <div className="space-y-2.5 bg-white border border-[#E7DFDB] rounded-lg p-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="text-xs text-[#3A445D]/70">
                              {photoResult.primary.brand} · {photoResult.primary.washOrColor}
                            </p>
                            <p className="text-sm font-semibold text-[#3A445D]">
                              {photoResult.primary.styleName}
                            </p>
                            <p className="text-xs text-[#3A445D]/75">
                              {photoResult.primary.riseOrCut} — {photoResult.primary.confidenceNote}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => applyCatalogSelection(photoResult.primary)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-[#3A445D] rounded-lg hover:bg-[#2B3347] cursor-pointer whitespace-nowrap"
                          >
                            Use this style
                          </button>
                        </div>

                        {photoResult.candidates.length > 0 && (
                          <div className="pt-2 border-t border-[#E7DFDB] space-y-1.5">
                            <p className="text-[11px] font-medium text-[#3A445D]/70">
                              Other close style matches:
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {photoResult.candidates.map((cand, idx) => (
                                <button
                                  key={`${cand.styleName}-${idx}`}
                                  type="button"
                                  onClick={() => applyCatalogSelection(cand)}
                                  className="px-2.5 py-1 text-xs bg-[#FBF7F5] border border-[#E7DFDB] rounded-md text-[#3A445D] hover:border-[#3A445D]/45 cursor-pointer"
                                >
                                  {cand.brand} {cand.styleName}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Wash or color
                </label>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Dark Wash, Light Vintage, True Navy"
                  value={washOrColor}
                  onChange={(e) => setWashOrColor(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Rise, cut, or compression
                </label>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Low Rise Straight, High Compression"
                  value={riseOrCut}
                  onChange={(e) => setRiseOrCut(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  How it fits you
                </label>
                <select
                  value={fitFeel}
                  onChange={(e) => setFitFeel(e.target.value as FitFeel)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                >
                  {Object.entries(FIT_FEEL_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Fabric stretch
                </label>
                <select
                  value={stretchLevel}
                  onChange={(e) => setStretchLevel(e.target.value as StretchLevel)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                >
                  <option value="rigid">Rigid / 100% Cotton</option>
                  <option value="low-stretch">Low stretch (1–2% elastane)</option>
                  <option value="medium-stretch">Medium stretch</option>
                  <option value="high-compression">High stretch / Athletic compression</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3A445D] mb-1">
                Optional anonymous one-off fit note
              </label>
              <textarea
                rows={2}
                maxLength={240}
                placeholder="e.g. Zero waist gap with athletic quads, or runs snug across the shoulders..."
                value={anonymousNote}
                onChange={(e) => setAnonymousNote(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#3A445D]/80 cursor-pointer">
              <input
                type="checkbox"
                checked={sharedAnonymously}
                onChange={(e) => setSharedAnonymously(e.target.checked)}
                className="mt-0.5 accent-[#A4031F]"
              />
              <span>
                Share garment pairing and fit note anonymously with the community fit graph (no
                name, email, or user number is ever attached).
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={savingItem}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{savingItem ? 'Saving...' : 'Save Piece to My Data'}</span>
              </button>

              {itemSavedToast && (
                <span className="text-xs font-medium text-[#A4031F]">{itemSavedToast}</span>
              )}
            </div>
          </form>
        </section>

        {/* Right: Optional Body & Athletic Measurements */}
        <section className="lg:col-span-5 bg-white border border-[#E7DFDB] rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#3A445D]">
              Optional measurements &amp; athlete profile
            </h2>
            <p className="text-xs text-[#3A445D]/70 leading-relaxed">
              Stored privately on your account only. Used to break ties when brand overlap is
              close or when shopping athletic proportions.
            </p>
          </div>

          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <label className="flex items-center justify-between gap-3 p-3 bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#3A445D]">
                  Athlete &amp; performance fit mode
                </p>
                <p className="text-xs text-[#3A445D]/70">
                  Accounts for muscular quads, glutes, lats, and compression gear
                </p>
              </div>
              <input
                type="checkbox"
                checked={athleteProfile}
                onChange={(e) => setAthleteProfile(e.target.checked)}
                className="w-4 h-4 accent-[#A4031F]"
              />
            </label>

            {athleteProfile && (
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Primary sport or training style (optional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Track, Lifting, Soccer, Swimming, CrossFit"
                  value={sportOrActivity}
                  onChange={(e) => setSportOrActivity(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Waist (in)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="18"
                  max="65"
                  placeholder="25.5"
                  value={waistIn}
                  onChange={(e) => setWaistIn(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Hips (in)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="24"
                  max="75"
                  placeholder="37"
                  value={hipIn}
                  onChange={(e) => setHipIn(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Upper thigh (in)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="12"
                  max="45"
                  placeholder="22.5"
                  value={thighIn}
                  onChange={(e) => setThighIn(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Inseam (in)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="20"
                  max="40"
                  placeholder="30"
                  value={inseamIn}
                  onChange={(e) => setInseamIn(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Bust / chest (in)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="24"
                  max="65"
                  placeholder="34"
                  value={bustIn}
                  onChange={(e) => setBustIn(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Height (in)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="48"
                  max="84"
                  placeholder="65"
                  value={heightIn}
                  onChange={(e) => setHeightIn(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Shoulder proportion
                </label>
                <select
                  value={shoulderFit}
                  onChange={(e) => setShoulderFit(e.target.value as ShoulderFit)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                >
                  <option value="narrow">Narrow</option>
                  <option value="standard">Standard</option>
                  <option value="broad">Broad / Athletic</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3A445D] mb-1">
                  Preferred fit feel
                </label>
                <select
                  value={preferredFit}
                  onChange={(e) => setPreferredFit(e.target.value as PreferredFit)}
                  className="w-full h-10 px-3 text-sm bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                >
                  <option value="true-to-size">True to size</option>
                  <option value="snug">Snug / Tailored</option>
                  <option value="compression">Compression</option>
                  <option value="relaxed">Relaxed / Roomy</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2.5 text-sm font-medium text-white bg-[#3A445D] rounded-lg hover:bg-[#2B3347] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {savingProfile ? 'Saving...' : 'Save Measurements'}
              </button>

              {profileSavedToast && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#A4031F]">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
            </div>
          </form>
        </section>
      </div>

      {/* Stored Baseline Pieces List (Clean, direct — no Sort Wardrobe feature) */}
      <section className="bg-white border border-[#E7DFDB] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-[#3A445D]">
            Your stored pieces ({closet.length})
          </h2>
          <span className="text-xs text-[#3A445D]/65">
            Used directly by the Shop Fit Finder
          </span>
        </div>

        {closet.length === 0 ? (
          <p className="text-sm text-[#3A445D]/70 py-4">
            No garments stored yet. Use the form or quick-fill buttons above to log at least one
            piece you already own.
          </p>
        ) : (
          <div className="divide-y divide-[#E7DFDB]">
            {closet.map((item) => (
              <div
                key={item.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-[#3A445D]">{item.brand}</span>
                    <span className="text-[#3A445D]">{item.styleName}</span>
                    <span className="font-semibold text-[#A4031F] tabular-nums">
                      Size {item.size}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#3A445D]/65">
                    <span>{CATEGORY_LABELS[item.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.washOrColor}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.riseOrCut}</span>
                    <span aria-hidden="true">·</span>
                    <span>{FIT_FEEL_LABELS[item.fitFeel]}</span>
                    {item.sharedAnonymously && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Shared anonymously</span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveWardrobeItem(item.id)}
                  aria-label={`Remove ${item.brand} ${item.styleName}`}
                  className="p-2 text-[#3A445D]/60 hover:text-[#D33F49] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
