import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { LogOut, User as UserIcon } from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeId,
  sanitizeString,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  BASELINE_ANONYMOUS_NOTES,
  CATALOG_ITEMS,
  COMMUNITY_CLUSTERS,
  QUICK_CLOSET_PRESETS,
} from './data/catalogAndCommunity';
import {
  AthleticFocusFilter,
  generateFitRecommendations,
  normalizeClosetToken,
} from './engine/fitMatcher';
import {
  AnonymousFitNote,
  CatalogItem,
  CommunitySignal,
  FitFeel,
  FitTag,
  GarmentCategory,
  SilhouetteType,
  StretchLevel,
  UserProfile,
  WardrobeItem,
} from './types';
import { BrandWordmark, AppIconTile } from './components/BrandMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ShopView } from './components/ShopView';
import { ClosetDataView } from './components/ClosetDataView';
import { HowItWorksView } from './components/HowItWorksView';

type ActiveTab = 'shop' | 'closet' | 'how-it-works';

const DEFAULT_PROFILE: UserProfile = {
  uid: 'guest',
  preferredFit: 'true-to-size',
  athleteProfile: false,
  savedItemIds: [],
};

function TailorDHub() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('shop');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // User closet, shared catalog & community state (synced to Firestore)
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [closet, setCloset] = useState<WardrobeItem[]>([]);
  const [dynamicCatalog, setDynamicCatalog] = useState<CatalogItem[]>([]);
  const [liveFeedCatalog, setLiveFeedCatalog] = useState<CatalogItem[]>([]);
  const [liveSignals, setLiveSignals] = useState<CommunitySignal[]>([]);
  const [liveNotes, setLiveNotes] = useState<AnonymousFitNote[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Shopping Fit Finder filters
  const [queryText, setQueryText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GarmentCategory>('all');
  const [athleticFilter, setAthleticFilter] = useState<AthleticFocusFilter>('all');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Automatically load live storefront drops into recommendations on startup
  useEffect(() => {
    let cancelled = false;
    async function loadLiveDrops() {
      try {
        const res = await fetch('/api/catalog/live-feeds');
        if (!res.ok) return;
        const data = (await res.json()) as { items?: CatalogItem[] };
        if (!cancelled && Array.isArray(data.items) && data.items.length > 0) {
          setLiveFeedCatalog(data.items);
        }
      } catch {
        // Non-fatal; baseline & Firestore catalog still render cleanly
      }
    }
    void loadLiveDrops();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load shared live catalog items from Firestore (public-catalog visibility)
  useEffect(() => {
    let cancelled = false;
    async function loadSharedCatalog() {
      try {
        const catQ = query(
          collection(db, 'catalogItems'),
          where('visibility', '==', 'public-catalog'),
          limit(150)
        );
        const catSnap = await getDocs(catQ);
        if (!cancelled) {
          setDynamicCatalog(catSnap.docs.map((d) => d.data() as CatalogItem));
        }
      } catch (err) {
        console.warn('Unable to load shared catalogItems:', err);
      }
    }
    void loadSharedCatalog();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(DEFAULT_PROFILE);
      setCloset([]);
      setLiveSignals([]);
      setLiveNotes([]);
      return;
    }

    let cancelled = false;
    const uid = user.uid;

    async function loadUserAndCommunityData() {
      setDataLoading(true);
      try {
        // 1. Load or initialize private user profile
        const userRef = doc(db, 'users', uid);
        let loadedProfile: UserProfile | null = null;
        try {
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            loadedProfile = snap.data() as UserProfile;
          } else {
            const initialDoc: UserProfile = {
              uid,
              preferredFit: 'true-to-size',
              athleteProfile: false,
              savedItemIds: [],
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userRef, initialDoc);
            loadedProfile = initialDoc;
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }

        // 2. Load private wardrobe items
        let loadedCloset: WardrobeItem[] = [];
        try {
          const wardrobeQ = query(
            collection(db, `users/${uid}/wardrobe`),
            where('ownerUid', '==', uid),
            limit(50)
          );
          const wardrobeSnap = await getDocs(wardrobeQ);
          loadedCloset = wardrobeSnap.docs.map((d) => d.data() as WardrobeItem);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/wardrobe`);
        }

        // 3. Load anonymous community signals & one-off notes
        let loadedSignals: CommunitySignal[] = [];
        try {
          const sigQ = query(
            collection(db, 'communitySignals'),
            where('visibility', '==', 'anonymous-community'),
            limit(250)
          );
          const sigSnap = await getDocs(sigQ);
          loadedSignals = sigSnap.docs.map((d) => d.data() as CommunitySignal);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'communitySignals');
        }

        let loadedNotes: AnonymousFitNote[] = [];
        try {
          const notesQ = query(
            collection(db, 'communityNotes'),
            where('visibility', '==', 'anonymous-community'),
            limit(250)
          );
          const notesSnap = await getDocs(notesQ);
          loadedNotes = notesSnap.docs.map((d) => ({
            ...(d.data() as Omit<AnonymousFitNote, 'isLiveContribution'>),
            isLiveContribution: true,
          }));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'communityNotes');
        }

        if (!cancelled && loadedProfile) {
          setProfile(loadedProfile);
          setCloset(loadedCloset);
          setLiveSignals(loadedSignals);
          setLiveNotes(loadedNotes);
        }
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    }

    void loadUserAndCommunityData();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in right now.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const mergedCatalog = useMemo(() => {
    const byId = new Map<string, CatalogItem>();
    const seenBrandStyle = new Set<string>();
    for (const item of [...CATALOG_ITEMS, ...dynamicCatalog, ...liveFeedCatalog]) {
      const key = `${item.brand.trim().toLowerCase()}|${item.styleName.trim().toLowerCase()}`;
      if (!byId.has(item.id) && !seenBrandStyle.has(key)) {
        byId.set(item.id, item);
        seenBrandStyle.add(key);
      }
    }
    return Array.from(byId.values());
  }, [dynamicCatalog, liveFeedCatalog]);

  const mergedNotes = useMemo(
    () => [...liveNotes, ...BASELINE_ANONYMOUS_NOTES],
    [liveNotes]
  );

  const recommendations = useMemo(
    () =>
      generateFitRecommendations({
        catalog: mergedCatalog,
        closet,
        profile,
        baselineClusters: COMMUNITY_CLUSTERS,
        liveSignals,
        communityNotes: mergedNotes,
        query: queryText,
        categoryFilter,
        athleticFilter,
      }),
    [mergedCatalog, closet, profile, liveSignals, mergedNotes, queryText, categoryFilter, athleticFilter]
  );

  const persistCatalogItemsToFirestore = async (items: CatalogItem[]) => {
    if (items.length === 0) return;

    // Always merge immediately into active session catalog
    setDynamicCatalog((prev) => {
      const nextMap = new Map<string, CatalogItem>();
      for (const existing of prev) nextMap.set(existing.id, existing);
      for (const item of items) {
        if (!nextMap.has(item.id)) nextMap.set(item.id, item);
      }
      return Array.from(nextMap.values());
    });

    if (!user || !user.emailVerified) return;
    const uid = user.uid;

    for (const item of items.slice(0, 24)) {
      const cleanId = sanitizeId(item.id);
      if (
        CATALOG_ITEMS.some((c) => c.id === cleanId) ||
        dynamicCatalog.some((c) => c.id === cleanId)
      ) {
        continue;
      }

      try {
        const ref = doc(db, 'catalogItems', cleanId);
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) continue;

        const cleanSizes = (item.availableSizes.length > 0 ? item.availableSizes : ['XS', 'S', 'M', 'L'])
          .map((s) => sanitizeString(s, 20))
          .filter(Boolean)
          .slice(0, 16);

        const validRetailerUrl = /^https?:\/\/.+/i.test(item.retailerUrl)
          ? sanitizeString(item.retailerUrl, 500)
          : `https://www.google.com/search?q=${encodeURIComponent(`${item.brand} ${item.styleName}`)}`;

        const validRemoteImg =
          item.remoteImageUrl && /^https?:\/\/.+/i.test(item.remoteImageUrl)
            ? sanitizeString(item.remoteImageUrl, 800)
            : undefined;

        const docPayload: Record<string, unknown> = {
          id: cleanId,
          contributorUid: uid,
          visibility: 'public-catalog',
          source: item.source || 'live-feed',
          brand: sanitizeString(item.brand || 'Retailer', 60),
          brandDomain: sanitizeString(item.brandDomain || 'shop.retailer.com', 120),
          brandAccentColor: sanitizeString(item.brandAccentColor || '#3A445D', 20),
          styleName: sanitizeString(item.styleName || 'Garment', 120),
          category: item.category,
          washOrColor: sanitizeString(item.washOrColor || 'Signature', 60),
          colorHex: sanitizeString(item.colorHex || '#3A445D', 20),
          secondaryHex: sanitizeString(item.secondaryHex || '#252C3D', 20),
          riseOrCut: sanitizeString(item.riseOrCut || 'Standard Fit', 80),
          stretchLevel: item.stretchLevel || 'medium-stretch',
          availableSizes: cleanSizes,
          sizeSystem: item.sizeSystem || 'alpha',
          sizeSpecs: (item.sizeSpecs || []).slice(0, 16),
          priceUsd: Math.min(5000, Math.max(0, Math.round(Number(item.priceUsd) || 0))),
          retailerUrl: validRetailerUrl,
          athleticTags: (item.athleticTags || [])
            .map((t) => sanitizeString(t, 40))
            .filter(Boolean)
            .slice(0, 10),
          fabricSummary: sanitizeString(item.fabricSummary || `${item.brand} garment`, 240),
          description: sanitizeString(
            item.description || `${item.brand} ${item.styleName}`,
            500
          ),
          silhouetteType: item.silhouetteType || 'baby-tee',
          ...(validRemoteImg ? { remoteImageUrl: validRemoteImg } : {}),
          imageFitMode: item.imageFitMode === 'contain' ? 'contain' : 'cover',
          sizingOffset: Math.min(3, Math.max(-3, Number(item.sizingOffset) || 0)),
          createdAt: serverTimestamp(),
        };

        await setDoc(ref, docPayload);
      } catch (err) {
        console.warn('Skipped persisting duplicate/invalid catalog item:', cleanId, err);
      }
    }
  };

  const handleAddWardrobeItem = async (input: {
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
  }) => {
    const itemId = sanitizeId(`piece_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    const newItem: WardrobeItem = {
      id: itemId,
      ownerUid: user?.uid || 'guest',
      brand: sanitizeString(input.brand, 60),
      styleName: sanitizeString(input.styleName, 100),
      category: input.category,
      washOrColor: sanitizeString(input.washOrColor, 60),
      riseOrCut: sanitizeString(input.riseOrCut, 60),
      size: sanitizeString(input.size, 20),
      fitFeel: input.fitFeel,
      stretchLevel: input.stretchLevel,
      ...(input.catalogItemId ? { catalogItemId: sanitizeString(input.catalogItemId, 80) } : {}),
      ...(input.anonymousNote ? { anonymousNote: sanitizeString(input.anonymousNote, 240) } : {}),
      sharedAnonymously: input.sharedAnonymously,
    };

    if (!user) {
      setCloset((prev) => [newItem, ...prev]);
      if (input.sharedAnonymously && input.anonymousNote && input.anonymousNote.length >= 4 && input.catalogItemId) {
        setLiveNotes((prev) => [
          {
            id: `local_note_${Date.now()}`,
            itemId: input.catalogItemId!,
            brand: newItem.brand,
            styleName: newItem.styleName,
            sizeWorn: newItem.size,
            fitTag: 'true-to-size',
            noteText: newItem.anonymousNote!,
            isLiveContribution: true,
          },
          ...prev,
        ]);
      }
      return;
    }

    const uid = user.uid;
    const itemPath = `users/${uid}/wardrobe/${itemId}`;
    try {
      await setDoc(doc(db, itemPath), {
        ...newItem,
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, itemPath);
    }

    setCloset((prev) => [newItem, ...prev]);

    if (input.sharedAnonymously) {
      const pairedKeys = [
        normalizeClosetToken(newItem.brand, newItem.category, newItem.size),
        ...closet
          .slice(0, 14)
          .map((c) => normalizeClosetToken(c.brand, c.category, c.size)),
      ];
      const signalId = sanitizeId(`sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const signalDoc: CommunitySignal = {
        id: signalId,
        contributorUid: uid,
        visibility: 'anonymous-community',
        brand: newItem.brand,
        styleName: newItem.styleName,
        category: newItem.category,
        riseOrCut: newItem.riseOrCut,
        washOrColor: newItem.washOrColor,
        size: newItem.size,
        fitFeel: newItem.fitFeel,
        pairedKeys,
        ...(profile.athleteProfile && profile.sportOrActivity
          ? { buildContext: sanitizeString(profile.sportOrActivity, 60) }
          : {}),
        createdAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'communitySignals', signalId), signalDoc);
        setLiveSignals((prev) => [signalDoc, ...prev]);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `communitySignals/${signalId}`);
      }

      if (input.anonymousNote && input.anonymousNote.trim().length >= 4 && input.catalogItemId) {
        await handleAddAnonymousNote({
          itemId: input.catalogItemId,
          brand: newItem.brand,
          styleName: newItem.styleName,
          sizeWorn: newItem.size,
          fitTag:
            newItem.fitFeel === 'runs-small'
              ? 'runs-small'
              : newItem.fitFeel === 'runs-large'
              ? 'runs-large'
              : newItem.fitFeel === 'athletic-roomy'
              ? 'athletic-friendly'
              : 'true-to-size',
          noteText: input.anonymousNote,
        });
      }

      // Automatically promote newly logged custom closet pieces into the shared catalog
      const alreadyInCatalog = mergedCatalog.some(
        (c) =>
          c.id === input.catalogItemId ||
          (c.brand.toLowerCase() === newItem.brand.toLowerCase() &&
            c.styleName.toLowerCase() === newItem.styleName.toLowerCase())
      );

      if (!alreadyInCatalog) {
        const sizeNum = Number(newItem.size);
        const inferredSystem: CatalogItem['sizeSystem'] =
          !Number.isNaN(sizeNum) && sizeNum >= 22
            ? 'denim'
            : newItem.brand.toLowerCase().includes('lulu')
            ? 'lulu'
            : !Number.isNaN(sizeNum)
            ? 'numeric-us'
            : 'alpha';
        const defaultSizes =
          inferredSystem === 'denim'
            ? ['23', '24', '25', '26', '27', '28', '29', '30', '31']
            : inferredSystem === 'lulu'
            ? ['0', '2', '4', '6', '8', '10', '12', '14']
            : inferredSystem === 'numeric-us'
            ? ['0', '2', '4', '6', '8', '10', '12', '14']
            : ['XXS', 'XS', 'S', 'M', 'L', 'XL'];
        const silhouetteByCat: Record<GarmentCategory, SilhouetteType> = {
          jeans: 'jeans-straight',
          activewear: 'leggings',
          tops: 'baby-tee',
          dresses: 'dress-midi',
          trousers: 'trouser',
          outerwear: 'jacket',
        };
        const promotedId = sanitizeId(
          `comm_${newItem.brand}_${newItem.styleName}`.toLowerCase().replace(/[^a-z0-9]+/g, '_')
        );
        const promotedItem: CatalogItem = {
          id: promotedId,
          brand: newItem.brand,
          brandDomain: `${newItem.brand.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`,
          brandAccentColor: '#3A445D',
          styleName: newItem.styleName,
          category: newItem.category,
          washOrColor: newItem.washOrColor,
          colorHex: '#3A445D',
          secondaryHex: '#252C3D',
          riseOrCut: newItem.riseOrCut,
          stretchLevel: newItem.stretchLevel || 'medium-stretch',
          availableSizes: defaultSizes.includes(newItem.size.toUpperCase())
            ? defaultSizes
            : [newItem.size.toUpperCase(), ...defaultSizes].slice(0, 12),
          sizeSystem: inferredSystem,
          sizeSpecs: [],
          priceUsd: 78,
          retailerUrl: `https://www.google.com/search?q=${encodeURIComponent(
            `${newItem.brand} ${newItem.styleName}`
          )}`,
          athleticTags:
            newItem.fitFeel === 'athletic-roomy'
              ? ['Athletic Friendly']
              : ['Community Logged'],
          fabricSummary: `${newItem.brand} · ${newItem.riseOrCut}`,
          description: `Added anonymously from a community member's closet baseline in size ${newItem.size}.`,
          silhouetteType: silhouetteByCat[newItem.category],
          sizingOffset:
            newItem.fitFeel === 'runs-small'
              ? 0.5
              : newItem.fitFeel === 'runs-large'
              ? -0.5
              : 0,
          source: 'community-log',
        };
        void persistCatalogItemsToFirestore([promotedItem]);
      }
    }
  };

  const handleRemoveWardrobeItem = async (itemId: string) => {
    if (!user) {
      setCloset((prev) => prev.filter((item) => item.id !== itemId));
      return;
    }
    const path = `users/${user.uid}/wardrobe/${itemId}`;
    try {
      await deleteDoc(doc(db, path));
      setCloset((prev) => prev.filter((item) => item.id !== itemId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleSaveProfile = async (updates: Partial<UserProfile>) => {
    const merged: UserProfile = {
      ...profile,
      ...updates,
    };

    if (!user) {
      setProfile(merged);
      return;
    }

    const uid = user.uid;
    const payload: Record<string, unknown> = {
      preferredFit: merged.preferredFit,
      athleteProfile: merged.athleteProfile,
      savedItemIds: merged.savedItemIds.slice(0, 50),
      updatedAt: serverTimestamp(),
    };
    if (merged.sportOrActivity !== undefined) {
      payload.sportOrActivity = sanitizeString(merged.sportOrActivity, 60);
    }
    if (merged.waistIn !== undefined) payload.waistIn = merged.waistIn;
    if (merged.hipIn !== undefined) payload.hipIn = merged.hipIn;
    if (merged.thighIn !== undefined) payload.thighIn = merged.thighIn;
    if (merged.inseamIn !== undefined) payload.inseamIn = merged.inseamIn;
    if (merged.bustIn !== undefined) payload.bustIn = merged.bustIn;
    if (merged.heightIn !== undefined) payload.heightIn = merged.heightIn;
    if (merged.shoulderFit !== undefined) payload.shoulderFit = merged.shoulderFit;

    const userPath = `users/${uid}`;
    try {
      await updateDoc(doc(db, userPath), payload);
      setProfile(merged);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  };

  const handleToggleSaveItem = async (itemId: string) => {
    const exists = profile.savedItemIds.includes(itemId);
    const nextSaved = exists
      ? profile.savedItemIds.filter((id) => id !== itemId)
      : [itemId, ...profile.savedItemIds].slice(0, 50);

    await handleSaveProfile({ savedItemIds: nextSaved });
  };

  const handleLogCatalogToCloset = async (itemId: string, size: string) => {
    const catalogItem = mergedCatalog.find((c) => c.id === itemId);
    if (!catalogItem) return;
    await handleAddWardrobeItem({
      brand: catalogItem.brand,
      styleName: catalogItem.styleName,
      category: catalogItem.category,
      washOrColor: catalogItem.washOrColor,
      riseOrCut: catalogItem.riseOrCut,
      size,
      fitFeel: 'true-to-size',
      stretchLevel: catalogItem.stretchLevel,
      catalogItemId: catalogItem.id,
      sharedAnonymously: true,
    });
  };

  const handleImportProductUrl = async (url: string): Promise<CatalogItem> => {
    const res = await fetch('/api/catalog/import-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = (await res.json()) as { item?: CatalogItem; error?: string };
    if (!res.ok || !data.item) {
      throw new Error(data.error || 'Could not import that product URL.');
    }
    await persistCatalogItemsToFirestore([data.item]);
    return data.item;
  };

  const handleDiscoverItems = async (
    queryStr: string,
    cat: 'all' | GarmentCategory
  ): Promise<CatalogItem[]> => {
    const res = await fetch('/api/catalog/discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: queryStr, category: cat }),
    });
    const data = (await res.json()) as { items?: CatalogItem[]; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to search live stores right now.');
    }
    const items = data.items || [];
    if (items.length > 0) {
      await persistCatalogItemsToFirestore(items);
    }
    return items;
  };

  const handleSyncLiveFeeds = async (): Promise<number> => {
    const res = await fetch('/api/catalog/live-feeds?refresh=1');
    const data = (await res.json()) as { items?: CatalogItem[]; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to sync live store feeds.');
    }
    const items = data.items || [];
    const existingIds = new Set(liveFeedCatalog.map((c) => c.id));
    const freshCount = items.filter((i) => !existingIds.has(i.id)).length;
    setLiveFeedCatalog(items);
    if (items.length > 0) {
      await persistCatalogItemsToFirestore(items.slice(0, 24));
    }
    return freshCount > 0 ? freshCount : items.length;
  };

  const handleAddAnonymousNote = async (payload: {
    itemId: string;
    brand: string;
    styleName: string;
    sizeWorn: string;
    fitTag: FitTag;
    noteText: string;
    buildTag?: string;
  }) => {
    if (!user) return;
    const uid = user.uid;
    const noteId = sanitizeId(`note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    const noteDoc = {
      id: noteId,
      contributorUid: uid,
      visibility: 'anonymous-community' as const,
      itemId: sanitizeString(payload.itemId, 80),
      brand: sanitizeString(payload.brand, 60),
      styleName: sanitizeString(payload.styleName, 100),
      sizeWorn: sanitizeString(payload.sizeWorn, 20),
      fitTag: payload.fitTag,
      noteText: sanitizeString(payload.noteText, 240),
      ...(payload.buildTag ? { buildTag: sanitizeString(payload.buildTag, 50) } : {}),
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'communityNotes', noteId), noteDoc);
      setLiveNotes((prev) => [
        {
          id: noteId,
          itemId: noteDoc.itemId,
          brand: noteDoc.brand,
          styleName: noteDoc.styleName,
          sizeWorn: noteDoc.sizeWorn,
          fitTag: noteDoc.fitTag,
          noteText: noteDoc.noteText,
          buildTag: payload.buildTag,
          isLiveContribution: true,
        },
        ...prev,
      ]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `communityNotes/${noteId}`);
    }
  };

  const handleLoadSampleCloset = async (preset: 'denim' | 'athlete') => {
    const picks =
      preset === 'denim'
        ? QUICK_CLOSET_PRESETS.slice(0, 2)
        : QUICK_CLOSET_PRESETS.slice(2, 4);

    for (const p of picks) {
      await handleAddWardrobeItem({
        brand: p.brand,
        styleName: p.styleName,
        category: p.category,
        washOrColor: p.washOrColor,
        riseOrCut: p.riseOrCut,
        size: p.size,
        fitFeel: p.fitFeel,
        stretchLevel: p.stretchLevel,
        catalogItemId: p.catalogItemId,
        sharedAnonymously: false,
      });
    }

    if (preset === 'athlete') {
      await handleSaveProfile({ athleteProfile: true, sportOrActivity: 'Track & Lifting' });
      setCategoryFilter('activewear');
    } else {
      setCategoryFilter('jeans');
      setQueryText('low rise light wash jeans');
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F5] text-[#3A445D] flex flex-col">
      {/* Top Bar Contract: 3 clean single-line zones */}
      <header className="bg-[#FBF7F5]/95 backdrop-blur-xs border-b border-[#E7DFDB] sticky top-0 z-30">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('shop')}
            className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <AppIconTile size={28} />
            <BrandWordmark className="text-2xl" />
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-5 sm:gap-7 text-sm font-medium"
          >
            {(
              [
                { id: 'shop', label: 'Shop Clothes' },
                { id: 'closet', label: 'My Closet Data' },
                { id: 'how-it-works', label: 'How It Works' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#A4031F] text-[#3A445D]'
                      : 'border-transparent text-[#3A445D]/65 hover:text-[#3A445D]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Account Action */}
          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                title={`Signed in as ${user.email || 'Account'}`}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#3A445D] bg-white border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserIcon className="w-3.5 h-3.5 text-[#A4031F]" />
                <span className="hidden sm:inline">Sign Out</span>
                <LogOut className="w-3.5 h-3.5 sm:hidden" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="px-4 py-2 text-xs font-medium text-white bg-[#3A445D] rounded-lg hover:bg-[#2B3347] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {authBusy ? 'Signing in...' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="bg-[#FFD4CA]/50 border border-[#D33F49]/40 rounded-lg px-4 py-2.5 text-xs text-[#3A445D]">
            {authError}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8">
        {dataLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 bg-white border border-[#E7DFDB] rounded-xl animate-pulse"
              />
            ))}
          </div>
        ) : activeTab === 'shop' ? (
          <ShopView
            recommendations={recommendations}
            closet={closet}
            profile={profile}
            query={queryText}
            onQueryChange={setQueryText}
            categoryFilter={categoryFilter}
            onCategoryChange={setCategoryFilter}
            athleticFilter={athleticFilter}
            onAthleticFilterChange={setAthleticFilter}
            isSignedIn={Boolean(user)}
            onOpenClosetTab={() => setActiveTab('closet')}
            onLoadSampleCloset={handleLoadSampleCloset}
            onToggleSave={handleToggleSaveItem}
            onLogToCloset={handleLogCatalogToCloset}
            onAddAnonymousNote={handleAddAnonymousNote}
            onImportProductUrl={handleImportProductUrl}
            onDiscoverItems={handleDiscoverItems}
            onSyncLiveFeeds={handleSyncLiveFeeds}
            onRequestSignIn={handleSignIn}
          />
        ) : activeTab === 'closet' ? (
          <ClosetDataView
            closet={closet}
            profile={profile}
            catalog={mergedCatalog}
            isSignedIn={Boolean(user)}
            onAddWardrobeItem={handleAddWardrobeItem}
            onRemoveWardrobeItem={handleRemoveWardrobeItem}
            onSaveProfile={handleSaveProfile}
            onDiscoverItems={(q, cat) => handleDiscoverItems(q, cat ?? 'all')}
            onGoToShop={() => setActiveTab('shop')}
            onRequestSignIn={handleSignIn}
          />
        ) : (
          <HowItWorksView
            onStartShopping={() => setActiveTab('shop')}
            onAddClosetData={() => setActiveTab('closet')}
          />
        )}
      </main>

      <footer className="border-t border-[#E7DFDB] bg-[#FBF7F5] py-6 mt-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#3A445D]/65">
          <div className="flex items-center gap-2">
            <BrandWordmark className="text-base" />
            <span aria-hidden="true">·</span>
            <span>Anonymous cross-brand sizing for everyday &amp; athletic builds</span>
          </div>
          <span>Private closets · Zero user numbers in community signals</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TailorDHub />
    </ErrorBoundary>
  );
}
