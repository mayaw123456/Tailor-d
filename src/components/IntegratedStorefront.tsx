import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  Globe,
  MessageSquarePlus,
  Ruler,
  ShieldCheck,
} from 'lucide-react';
import { FitRecommendation, FitTag } from '../types';
import { GarmentVisual } from './GarmentVisual';

interface IntegratedStorefrontProps {
  recommendation: FitRecommendation;
  isSaved: boolean;
  isOwned: boolean;
  isSignedIn: boolean;
  onClose: () => void;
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
  onRequestSignIn: () => void;
}

const FIT_TAG_LABELS: Record<FitTag, string> = {
  'true-to-size': 'True to size',
  'runs-small': 'Runs small',
  'runs-large': 'Runs large',
  'no-waist-gap': 'No waist gap',
  'athletic-friendly': 'Athletic friendly',
  'long-inseam': 'Long inseam',
  'short-inseam': 'Short inseam',
};

export function IntegratedStorefront({
  recommendation,
  isSaved,
  isOwned,
  isSignedIn,
  onClose,
  onToggleSave,
  onLogToCloset,
  onAddAnonymousNote,
  onRequestSignIn,
}: IntegratedStorefrontProps) {
  const {
    item,
    predictedSize,
    confidencePct,
    matchHeadline,
    matchDetails,
    relevantNotes,
    measurementNote,
  } = recommendation;

  const fallbackSize =
    predictedSize ??
    (item.availableSizes[Math.floor(item.availableSizes.length / 2)] || item.availableSizes[0] || 'M');
  const [selectedSize, setSelectedSize] = useState<string>(fallbackSize);
  const [showSizeChart, setShowSizeChart] = useState(false);
  const [showNoteComposer, setShowNoteComposer] = useState(false);
  const [noteSize, setNoteSize] = useState(fallbackSize);
  const [noteTag, setNoteTag] = useState<FitTag>('true-to-size');
  const [noteBuild, setNoteBuild] = useState('');
  const [noteText, setNoteText] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [loggingCloset, setLoggingCloset] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const handleLogOwned = async () => {
    setLoggingCloset(true);
    try {
      await onLogToCloset(item.id, selectedSize);
      setFeedbackMsg(`Saved ${item.brand} (${selectedSize}) to My Closet Data.`);
    } finally {
      setLoggingCloset(false);
    }
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }
    if (noteText.trim().length < 4) return;
    setSubmittingNote(true);
    try {
      await onAddAnonymousNote({
        itemId: item.id,
        brand: item.brand,
        styleName: item.styleName,
        sizeWorn: noteSize,
        fitTag: noteTag,
        noteText: noteText.trim(),
        buildTag: noteBuild.trim() || undefined,
      });
      setNoteText('');
      setNoteBuild('');
      setShowNoteComposer(false);
      setFeedbackMsg('Anonymous fit note added to community graph.');
    } finally {
      setSubmittingNote(false);
    }
  };

  const selectedSpec = item.sizeSpecs.find((s) => s.size === selectedSize);

  return (
    <section
      aria-label={`${item.brand} integrated storefront`}
      className="bg-white border border-[#E7DFDB] rounded-xl overflow-hidden"
    >
      {/* Integrated Partner Browser Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 bg-[#F6EFEA] border-b border-[#E7DFDB]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#3A445D] hover:text-[#A4031F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Fit Finder</span>
          </button>
          <span aria-hidden="true" className="text-[#3A445D]/25">
            |
          </span>
          <div className="flex items-center gap-2 text-xs text-[#3A445D]/75 truncate">
            <Globe className="w-3.5 h-3.5 shrink-0 text-[#3A445D]/60" />
            <span className="truncate font-medium text-[#3A445D]">
              {item.brandDomain}
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Integrated Brand Storefront</span>
          </div>
        </div>

        <a
          href={item.retailerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3A445D] hover:text-[#A4031F] underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open {item.brandDomain}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Storefront Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Column: Product Showcase & Specs */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E7DFDB] flex flex-col">
          <a
            href={item.retailerUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={`View ${item.brand} ${item.styleName} on ${item.brandDomain}`}
            className="block aspect-[4/3] w-full group focus-visible:outline-2 focus-visible:outline-[#3A445D]"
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
              className="w-full h-full transition-transform duration-300 group-hover:scale-[1.02]"
            />
          </a>

          <div className="p-5 space-y-4 border-t border-[#E7DFDB] bg-[#FBF7F5]/60 flex-1">
            <div>
              <p className="text-xs font-medium text-[#3A445D]/65">
                Fabric &amp; Construction
              </p>
              <p className="text-sm text-[#3A445D] mt-1 leading-relaxed">
                {item.fabricSummary}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-[#3A445D]/65">
                Fit Notes &amp; Proportions
              </p>
              <p className="text-sm text-[#3A445D]/85 mt-1 leading-relaxed">
                {item.description}
              </p>
            </div>

            {item.athleticTags.length > 0 && (
              <div className="text-xs text-[#3A445D]/75 pt-1">
                <span className="font-medium text-[#3A445D]">Build Highlights: </span>
                {item.athleticTags.join(' · ')}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Storefront Purchase Module + Tailor'd Sizing Intelligence */}
        <div className="lg:col-span-7 p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-[#3A445D]/70">
                <span className="font-semibold text-[#3A445D]">{item.brand}</span>
                <span aria-hidden="true">·</span>
                <span>{item.washOrColor}</span>
                <span aria-hidden="true">·</span>
                <span>{item.riseOrCut}</span>
              </div>
              <h2 className="text-2xl font-semibold text-[#3A445D] text-balance leading-tight">
                <a
                  href={item.retailerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#A4031F] hover:underline underline-offset-4 transition-colors"
                >
                  {item.styleName}
                  <ExternalLink
                    className="w-4 h-4 inline-block ml-2 -mt-1 text-[#3A445D]/50"
                    aria-hidden="true"
                  />
                </a>
              </h2>
            </div>

            <p className="text-xl font-semibold text-[#3A445D] tabular-nums">
              ${item.priceUsd}
            </p>
          </div>

          {/* Tailor'd Fit Prediction Surface (Blush soft card) */}
          <div className="bg-[#FFD4CA]/35 border border-[#FFD4CA] rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {recommendation.matchMethod !== 'baseline-guide' && predictedSize ? (
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#A4031F] shrink-0" />
                  <span className="text-sm font-semibold text-[#3A445D]">
                    Predicted Fit: Size {predictedSize}
                  </span>
                </div>
              ) : (
                <span />
              )}
              <span className="text-xs font-medium text-[#A4031F] tabular-nums">
                {recommendation.matchMethod === 'baseline-guide' || confidencePct === null
                  ? 'No data given'
                  : `${confidencePct}% confidence`}
              </span>
            </div>

            <p className="text-sm font-medium text-[#3A445D]">{matchHeadline}</p>
            <ul className="space-y-1 text-xs text-[#3A445D]/85 leading-relaxed">
              {matchDetails.map((detail, idx) => (
                <li key={idx}>{detail}</li>
              ))}
              {measurementNote && (
                <li className="text-[#A4031F] font-medium">{measurementNote}</li>
              )}
            </ul>
          </div>

          {/* Interactive Storefront Size Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#3A445D]">
                Select Size on {item.brand}
              </span>
              {item.sizeSpecs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSizeChart((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3A445D]/80 hover:text-[#A4031F] transition-colors cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>{showSizeChart ? 'Hide size specs' : 'View size specs'}</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {item.availableSizes.map((size) => {
                const isSelected = selectedSize === size;
                const isRecommended =
                  recommendation.matchMethod !== 'baseline-guide' &&
                  predictedSize !== null &&
                  size === predictedSize;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setSelectedSize(size)}
                    className={`min-w-[46px] h-10 px-3 rounded-lg text-sm font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#3A445D] text-white'
                        : isRecommended
                        ? 'bg-[#FFD4CA]/50 text-[#3A445D] border border-[#A4031F]/40 hover:bg-[#FFD4CA]/75'
                        : 'bg-[#FBF7F5] text-[#3A445D] border border-[#E7DFDB] hover:border-[#3A445D]/40'
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>

            {selectedSpec && (
              <p className="text-xs text-[#3A445D]/70 tabular-nums pt-0.5">
                Size {selectedSpec.size} garment fit range:{' '}
                {selectedSpec.waistIn && `Waist ${selectedSpec.waistIn[0]}–${selectedSpec.waistIn[1]}"`}
                {selectedSpec.hipIn && ` · Hip ${selectedSpec.hipIn[0]}–${selectedSpec.hipIn[1]}"`}
                {selectedSpec.thighIn && ` · Thigh ${selectedSpec.thighIn[0]}–${selectedSpec.thighIn[1]}"`}
                {selectedSpec.bustIn && ` · Bust ${selectedSpec.bustIn[0]}–${selectedSpec.bustIn[1]}"`}
                {selectedSpec.inseamIn && ` · Inseam ${selectedSpec.inseamIn}"`}
              </p>
            )}

            {showSizeChart && item.sizeSpecs.length > 0 && (
              <div className="overflow-x-auto border border-[#E7DFDB] rounded-lg mt-2">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-[#F6EFEA] text-[#3A445D]/80">
                    <tr>
                      <th className="py-2 px-3 font-medium">Size</th>
                      {item.sizeSpecs[0].waistIn && (
                        <th className="py-2 px-3 font-medium">Waist (in)</th>
                      )}
                      {item.sizeSpecs[0].hipIn && (
                        <th className="py-2 px-3 font-medium">Hip (in)</th>
                      )}
                      {item.sizeSpecs[0].thighIn && (
                        <th className="py-2 px-3 font-medium">Thigh (in)</th>
                      )}
                      {item.sizeSpecs[0].bustIn && (
                        <th className="py-2 px-3 font-medium">Bust (in)</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7DFDB]">
                    {item.sizeSpecs.map((spec) => (
                      <tr
                        key={spec.size}
                        className={
                          recommendation.matchMethod !== 'baseline-guide' &&
                          predictedSize !== null &&
                          spec.size === predictedSize
                            ? 'bg-[#FFD4CA]/25 font-medium'
                            : ''
                        }
                      >
                        <td className="py-1.5 px-3">{spec.size}</td>
                        {spec.waistIn && (
                          <td className="py-1.5 px-3">
                            {spec.waistIn[0]}–{spec.waistIn[1]}
                          </td>
                        )}
                        {spec.hipIn && (
                          <td className="py-1.5 px-3">
                            {spec.hipIn[0]}–{spec.hipIn[1]}
                          </td>
                        )}
                        {spec.thighIn && (
                          <td className="py-1.5 px-3">
                            {spec.thighIn[0]}–{spec.thighIn[1]}
                          </td>
                        )}
                        {spec.bustIn && (
                          <td className="py-1.5 px-3">
                            {spec.bustIn[0]}–{spec.bustIn[1]}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Storefront Primary Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={item.retailerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Shop on {item.brand} in Size {selectedSize}</span>
              <ExternalLink className="w-4 h-4" />
            </a>

            <button
              type="button"
              onClick={handleLogOwned}
              disabled={loggingCloset}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#3A445D] bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isOwned ? <Check className="w-4 h-4 text-[#A4031F]" /> : null}
              <span>{isOwned ? 'Logged in Closet' : `I Own Size ${selectedSize}`}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(item.id)}
              aria-label={isSaved ? 'Remove from saved items' : 'Save item'}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSaved
                  ? 'bg-[#C0E8F9]/45 border-[#3A445D]/30 text-[#3A445D]'
                  : 'bg-white border-[#E7DFDB] text-[#3A445D]/80 hover:text-[#3A445D]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#3A445D]' : ''}`} />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
          </div>

          {feedbackMsg && (
            <p className="text-xs font-medium text-[#A4031F]">{feedbackMsg}</p>
          )}

          {/* Anonymous Community One-Off Fit Notes */}
          <div className="pt-4 border-t border-[#E7DFDB] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#3A445D]">
                Anonymous Community Fit Notes
              </h3>
              <button
                type="button"
                onClick={() => setShowNoteComposer((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A4031F] hover:underline cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Add anonymous fit note</span>
              </button>
            </div>

            {showNoteComposer && (
              <form
                onSubmit={handleSubmitNote}
                className="bg-[#FBF7F5] border border-[#E7DFDB] rounded-lg p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#3A445D]/75 mb-1">
                      Size worn
                    </label>
                    <select
                      value={noteSize}
                      onChange={(e) => setNoteSize(e.target.value)}
                      className="w-full h-9 px-2.5 text-sm bg-white border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                    >
                      {item.availableSizes.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3A445D]/75 mb-1">
                      Fit note tag
                    </label>
                    <select
                      value={noteTag}
                      onChange={(e) => setNoteTag(e.target.value as FitTag)}
                      className="w-full h-9 px-2.5 text-sm bg-white border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                    >
                      {Object.entries(FIT_TAG_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3A445D]/75 mb-1">
                      Build / sport context (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={50}
                      placeholder="e.g. Track sprinter, 5'4"
                      value={noteBuild}
                      onChange={(e) => setNoteBuild(e.target.value)}
                      className="w-full h-9 px-2.5 text-sm bg-white border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3A445D]/75 mb-1">
                    One-off fit tip (shared without your name or any account number)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    required
                    placeholder="Share how the waist, thighs, shoulders, or length fit..."
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E7DFDB] rounded-lg text-[#3A445D]"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNoteComposer(false)}
                    className="px-3 py-1.5 text-xs font-medium text-[#3A445D]/75 hover:text-[#3A445D] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingNote || noteText.trim().length < 4}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] disabled:opacity-50 cursor-pointer"
                  >
                    {submittingNote ? 'Posting...' : 'Post Anonymously'}
                  </button>
                </div>
              </form>
            )}

            {relevantNotes.length === 0 ? (
              <p className="text-xs text-[#3A445D]/65">
                No community fit notes for this item yet. Be the first to leave an anonymous tip.
              </p>
            ) : (
              <div className="divide-y divide-[#E7DFDB]">
                {relevantNotes.map((note) => (
                  <div key={note.id} className="py-3 first:pt-1 last:pb-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#3A445D]/70 tabular-nums">
                      <span className="font-medium text-[#3A445D]">
                        Wore size {note.sizeWorn}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{FIT_TAG_LABELS[note.fitTag]}</span>
                      {note.buildTag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{note.buildTag}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-[#3A445D] leading-relaxed">
                      &ldquo;{note.noteText}&rdquo;
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
