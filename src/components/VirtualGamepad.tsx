import React, { useRef, useState } from 'react';
import type { VirtualInputState } from '../game/types';

interface VirtualGamepadProps {
  virtualInputRef: React.MutableRefObject<VirtualInputState>;
}

export const VirtualGamepad: React.FC<VirtualGamepadProps> = ({ virtualInputRef }) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [guardActive, setGuardActive] = useState(false);

  const maxRadius = 38;

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    virtualInputRef.current.moveX = dx / maxRadius;
    virtualInputRef.current.moveY = dy / maxRadius;
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    virtualInputRef.current.moveX = 0;
    virtualInputRef.current.moveY = 0;
  };

  return (
    <div
      data-testid="virtual-gamepad"
      className="fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-5 sm:px-7 sm:pb-6 pointer-events-none select-none"
    >
      {/* Left: Virtual Analog Joystick */}
      <div
        ref={padRef}
        data-testid="virtual-joystick"
        role="application"
        aria-label="Joystick virtuel de déplacement"
        onPointerDown={(e) => {
          e.preventDefault();
          activePointerId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStickFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          updateStickFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePointerId.current === e.pointerId) {
            resetStick();
          }
        }}
        onPointerCancel={resetStick}
        className="relative w-28 h-28 rounded-full bg-[#16100c]/80 border-2 border-[#c28e3a]/70 shadow-lg flex items-center justify-center pointer-events-auto touch-none"
      >
        <div className="w-16 h-16 rounded-full border border-[#d4a13c]/35 pointer-events-none" />
        <div
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
          className="absolute w-12 h-12 rounded-full bg-[#d4a13c] border-2 border-[#fff3d1] shadow-md pointer-events-none"
        />
      </div>

      {/* Right: Combat Action Cluster */}
      <div className="grid grid-cols-2 gap-2.5 items-end pointer-events-auto touch-none">
        {/* Heavy Strike */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Frappe lourde"
          onPointerDown={(e) => {
            e.preventDefault();
            virtualInputRef.current.heavyAttackQueued = true;
          }}
          className="w-[60px] h-[60px] rounded-full bg-[#7c2d12]/90 active:bg-[#b45309] border-2 border-[#fbbf24] text-[#fff6e5] font-display text-[10px] font-bold flex flex-col items-center justify-center shadow-lg cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            <path d="M19 3L9 13l2 2L21 5V3h-2zM7 15l-4 4 2 2 4-4-2-2z" fill="currentColor" />
          </svg>
          <span>Lourde</span>
        </button>

        {/* Dodge Roll */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Esquive"
          onPointerDown={(e) => {
            e.preventDefault();
            virtualInputRef.current.dodgeQueued = true;
          }}
          className="w-[60px] h-[60px] rounded-full bg-[#1e293b]/90 active:bg-[#334155] border-2 border-[#93c5fd] text-[#eff6ff] font-display text-[10px] font-bold flex flex-col items-center justify-center shadow-lg cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            <path d="M13 5l7 7-7 7v-4H4v-6h9V5z" fill="currentColor" />
          </svg>
          <span>Esquive</span>
        </button>

        {/* Guard / Parry (Hold) */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Parade"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            virtualInputRef.current.guardHeld = true;
            setGuardActive(true);
          }}
          onPointerUp={() => {
            virtualInputRef.current.guardHeld = false;
            setGuardActive(false);
          }}
          onPointerCancel={() => {
            virtualInputRef.current.guardHeld = false;
            setGuardActive(false);
          }}
          className={`w-[60px] h-[60px] rounded-full border-2 font-display text-[10px] font-bold flex flex-col items-center justify-center shadow-lg cursor-pointer ${
            guardActive
              ? 'bg-[#2563eb] border-[#dbeafe] text-white'
              : 'bg-[#1c1917]/90 border-[#60a5fa] text-[#dbeafe]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3z" fill="currentColor" />
          </svg>
          <span>Parade</span>
        </button>

        {/* Primary Fast Sword Slash */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Attaque rapide"
          onPointerDown={(e) => {
            e.preventDefault();
            virtualInputRef.current.lightAttackQueued = true;
          }}
          className="w-16 h-16 rounded-full bg-[#b45309]/95 active:bg-[#f59e0b] border-2 border-[#fde68a] text-[#fffbeb] font-display text-[11px] font-extrabold flex flex-col items-center justify-center shadow-xl cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
            <path d="M20 4L10 14l2 2L22 6V4h-2zM6 16l-3 3 2 2 3-3-2-2z" fill="currentColor" />
          </svg>
          <span>Épée</span>
        </button>
      </div>
    </div>
  );
};
