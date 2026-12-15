"use client";

import Image from "next/image";

/**
 * Seasonal bottom-right Christmas sign overlay.
 * Clips unused transparent side padding so the board sits flush in the corner
 * and stays non-interactive (`pointer-events-none`) above snowfall (`z-[41]`)
 * and below modals/toasts (`z-50`+).
 */
export function ChristmasBoard() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed bottom-0 right-0 z-[42] select-none overflow-hidden w-36 h-[168px] sm:w-44 sm:h-[205px] md:w-48 md:h-[224px]"
    >
      <Image
        src="/christmas-board.webp"
        alt="Merry Christmas"
        width={1600}
        height={900}
        draggable={false}
        sizes="(max-width: 640px) 310px, (max-width: 768px) 380px, 415px"
        className="pointer-events-none max-w-none w-[212%] h-auto -translate-x-[25.9%] translate-y-[0.5%] select-none [-webkit-user-drag:none] drop-shadow-[0_8px_18px_rgba(0,0,0,0.22)]"
      />
    </div>
  );
}
