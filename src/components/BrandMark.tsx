import React from 'react';

export function BrandWordmark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-baseline font-semibold tracking-tight text-[#3A445D] select-none whitespace-nowrap shrink-0 ${className}`}
      aria-label="tailor'd"
    >
      <span>tailor</span>
      <svg
        viewBox="0 0 30 30"
        aria-hidden="true"
        className="w-[0.75em] h-[0.75em] mx-[3px] -translate-y-[0.26em] shrink-0"
      >
        <path
          d="M15 15 V12 C15 9.5 18.5 9 18.5 5.5 C18.5 3 17 1.5 15 1.5 C13 1.5 11.5 3 11.5 4.5"
          fill="none"
          stroke="#A4031F"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15 15 L2.5 26 H27.5 Z"
          fill="none"
          stroke="#A4031F"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      </svg>
      <span>d</span>
    </span>
  );
}

export function AppIconTile({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="14" fill="#3A445D" />
      <path
        d="M32 28 V24 C32 20.5 36.5 19.5 36.5 15 C36.5 11.8 34.4 10 32 10 C29.6 10 27.5 11.8 27.5 14"
        fill="none"
        stroke="#C0E8F9"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 28 L12 46 H52 Z"
        fill="none"
        stroke="#C0E8F9"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <circle cx="49" cy="16" r="3.6" fill="#D33F49" />
    </svg>
  );
}
