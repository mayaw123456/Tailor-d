import React, { useEffect, useState } from 'react';
import { SilhouetteType } from '../types';

interface GarmentVisualProps {
  silhouette: SilhouetteType;
  colorHex: string;
  secondaryHex: string;
  brand: string;
  styleName?: string;
  remoteImageUrl?: string;
  imageUrl?: string;
  imageFocusClass?: string;
  imageFilterClass?: string;
  imageFitMode?: 'cover' | 'contain';
  className?: string;
}

export function GarmentVisual({
  silhouette,
  colorHex,
  secondaryHex,
  brand,
  styleName,
  remoteImageUrl,
  imageUrl,
  imageFocusClass = 'object-center',
  imageFilterClass = '',
  imageFitMode = 'cover',
  className = '',
}: GarmentVisualProps) {
  const [activeSrc, setActiveSrc] = useState<string | undefined>(
    remoteImageUrl || imageUrl
  );
  const [usingLocalFallback, setUsingLocalFallback] = useState<boolean>(
    !remoteImageUrl && Boolean(imageUrl)
  );

  useEffect(() => {
    setActiveSrc(remoteImageUrl || imageUrl);
    setUsingLocalFallback(!remoteImageUrl && Boolean(imageUrl));
  }, [remoteImageUrl, imageUrl]);

  const handleImgError = () => {
    if (!usingLocalFallback && imageUrl && activeSrc !== imageUrl) {
      setActiveSrc(imageUrl);
      setUsingLocalFallback(true);
    } else {
      setActiveSrc(undefined);
    }
  };

  if (activeSrc) {
    const isContain = imageFitMode === 'contain';
    return (
      <div
        className={`relative overflow-hidden ${
          isContain ? 'bg-white' : 'bg-[#F6EFEA]'
        } ${className}`}
      >
        <img
          src={activeSrc}
          alt={`${brand}${styleName ? ` ${styleName}` : ''} product photo`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={handleImgError}
          className={`w-full h-full ${
            isContain
              ? 'object-contain p-2.5'
              : `object-cover ${imageFocusClass} ${imageFilterClass}`
          }`}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-[#F6EFEA] ${className}`}
      aria-label={`${brand} garment illustration`}
    >
      <svg
        viewBox="0 0 240 200"
        className="w-full h-full max-w-[220px] max-h-[185px] drop-shadow-sm"
        aria-hidden="true"
      >
        {(silhouette === 'jeans-low' ||
          silhouette === 'jeans-straight' ||
          silhouette === 'jeans-flare') && (
          <g>
            <path
              d={
                silhouette === 'jeans-low'
                  ? 'M72 34 Q120 42 168 34 L172 48 Q120 55 68 48 Z'
                  : 'M74 22 Q120 26 166 22 L169 36 Q120 40 71 36 Z'
              }
              fill={secondaryHex}
            />
            <path
              d={
                silhouette === 'jeans-low'
                  ? 'M68 48 L56 178 L104 178 L120 92 L136 178 L184 178 L172 48 Q120 55 68 48 Z'
                  : silhouette === 'jeans-flare'
                  ? 'M71 36 L62 115 L46 180 L102 180 L120 90 L138 180 L194 180 L178 115 L169 36 Q120 40 71 36 Z'
                  : 'M71 36 L60 178 L104 178 L120 88 L136 178 L180 178 L169 36 Q120 40 71 36 Z'
              }
              fill={colorHex}
            />
          </g>
        )}
        {silhouette === 'leggings' && (
          <g>
            <path d="M74 20 Q120 24 166 20 L169 44 Q120 48 71 44 Z" fill={secondaryHex} />
            <path d="M71 44 L64 176 L98 176 L120 86 L142 176 L176 176 L169 44 Q120 48 71 44 Z" fill={colorHex} />
          </g>
        )}
        {silhouette === 'shorts' && (
          <g>
            <path d="M66 42 Q120 46 174 42 L177 62 Q120 66 63 62 Z" fill={secondaryHex} />
            <path d="M63 62 L52 138 Q80 144 106 134 L120 98 L134 134 Q160 144 188 138 L177 62 Q120 66 63 62 Z" fill={colorHex} />
          </g>
        )}
        {silhouette === 'tank-bra' && (
          <path d="M84 26 L96 26 L100 54 Q120 68 140 54 L144 26 L156 26 L166 78 L162 146 Q120 152 78 146 L74 78 Z" fill={colorHex} />
        )}
        {silhouette === 'baby-tee' && (
          <path d="M84 32 Q120 46 156 32 L188 54 L176 88 L158 80 L156 156 Q120 160 84 156 L82 80 L64 88 L52 54 Z" fill={colorHex} />
        )}
        {silhouette === 'trouser' && (
          <g>
            <path d="M74 22 H166 L169 38 H71 Z" fill={secondaryHex} />
            <path d="M71 38 L54 180 L106 180 L120 88 L134 180 L186 180 L169 38 Z" fill={colorHex} />
          </g>
        )}
        {silhouette === 'dress-midi' && (
          <path d="M90 22 L98 22 L102 44 Q120 52 138 44 L142 22 L150 22 L154 78 L182 178 Q120 186 58 178 L86 78 Z" fill={colorHex} />
        )}
        {silhouette === 'jacket' && (
          <path d="M76 30 L102 24 L120 68 L138 24 L164 30 L194 64 L182 152 L158 152 L158 84 L156 160 H84 L82 84 L82 152 L58 152 L46 64 Z" fill={colorHex} />
        )}
      </svg>
      <span className="absolute bottom-2.5 right-3 text-[11px] font-medium tracking-wide text-[#3A445D]/70">
        {brand}
      </span>
    </div>
  );
}
