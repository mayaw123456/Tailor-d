import React from 'react';
import { ArrowRight, Lock, Layers, Users } from 'lucide-react';

export function HowItWorksView({
  onStartShopping,
  onAddClosetData,
}: {
  onStartShopping: () => void;
  onAddClosetData: () => void;
}) {
  return (
    <div className="space-y-8">
      <section className="bg-white border border-[#E7DFDB] rounded-xl p-6 lg:p-10 space-y-4">
        <p className="text-xs font-medium text-[#A4031F]">
          How the algorithm works
        </p>
        <h1 className="text-3xl font-semibold text-[#3A445D] tracking-tight text-balance max-w-2xl">
          Cross-brand sizing powered by real overlap, not generic size charts.
        </h1>
        <p className="text-sm lg:text-base text-[#3A445D]/75 max-w-3xl leading-relaxed">
          Every brand cuts differently. tailor&apos;d analyzes the garments you already own that fit
          well, optional measurements, and anonymous patterns across our community to predict
          which size fits you before you check out.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-[#E7DFDB] rounded-xl p-6 space-y-3">
          <Users className="w-5 h-5 text-[#A4031F]" />
          <h2 className="text-base font-semibold text-[#3A445D]">
            01. Community co-ownership math
          </h2>
          <p className="text-sm text-[#3A445D]/75 leading-relaxed">
            If 100 community members own Size 24 Hollister Low-Rise Dark Wash Jeans and Size 26 Gap
            Low-Rise Dark Wash Jeans, and 75 of them wear Size 24 in Edikted Low-Rise Light Wash,
            tailor&apos;d predicts Size 24 for you at 75% overlap.
          </p>
        </div>

        <div className="bg-white border border-[#E7DFDB] rounded-xl p-6 space-y-3">
          <Layers className="w-5 h-5 text-[#A4031F]" />
          <h2 className="text-base font-semibold text-[#3A445D]">
            02. Built for everyday &amp; athlete proportions
          </h2>
          <p className="text-sm text-[#3A445D]/75 leading-relaxed">
            From Curve Love denim to high-compression Nike, lululemon, Vuori, and Gymshark gear,
            optional thigh, hip, waist, inseam, and shoulder inputs refine predictions when your
            proportions span multiple sizes.
          </p>
        </div>

        <div className="bg-white border border-[#E7DFDB] rounded-xl p-6 space-y-3">
          <Lock className="w-5 h-5 text-[#A4031F]" />
          <h2 className="text-base font-semibold text-[#3A445D]">
            03. Strictly anonymous community data
          </h2>
          <p className="text-sm text-[#3A445D]/75 leading-relaxed">
            Your private closet and measurements stay locked to your account. Shared fit patterns
            and one-off community comments carry zero usernames, emails, or account numbers.
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onStartShopping}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] transition-colors cursor-pointer"
        >
          <span>Explore Shop Fit Finder</span>
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onAddClosetData}
          className="px-5 py-2.5 text-sm font-medium text-[#3A445D] bg-white border border-[#E7DFDB] rounded-lg hover:border-[#3A445D]/40 transition-colors cursor-pointer"
        >
          Store My Closet Data
        </button>
      </div>
    </div>
  );
}
