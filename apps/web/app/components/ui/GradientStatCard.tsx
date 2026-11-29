'use client';

import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';

export type GradientTone = 'indigo' | 'teal' | 'sunset' | 'sky' | 'violet';

const toneClasses: Record<GradientTone, string> = {
    indigo: 'from-blue-500 via-indigo-500 to-violet-500 shadow-indigo-500/20',
    teal: 'from-emerald-500 via-teal-500 to-cyan-500 shadow-teal-500/20',
    sunset: 'from-amber-400 via-orange-500 to-rose-500 shadow-orange-500/20',
    sky: 'from-sky-500 via-blue-500 to-indigo-500 shadow-blue-500/20',
    violet: 'from-violet-500 via-purple-500 to-fuchsia-500 shadow-purple-500/20',
};

type GradientStatCardProps = {
    label: string;
    value: number | string;
    description?: string;
    icon?: LucideIcon;
    tone: GradientTone;
    onClick?: () => void;
    delay?: number;
    /** Dipakai sebagai tab/filter: true = terpilih, false = tidak terpilih (kartu diredupkan). */
    selected?: boolean;
    /** Kartu pendek agar beberapa kartu muat satu baris di HP. */
    compact?: boolean;
};

export function GradientStatCard({ label, value, description, icon: Icon, tone, onClick, delay, selected, compact = false }: GradientStatCardProps) {
    const isTab = selected !== undefined;
    const displayedValue = typeof value === 'number' ? value.toLocaleString('id-ID') : value;
    return <motion.div
        initial={delay === undefined ? false : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: delay ?? 0, duration: 0.35 }}
        whileHover={onClick ? { y: -2 } : undefined}
        whileTap={onClick ? { scale: 0.98 } : undefined}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={onClick ? `${label}: ${displayedValue}${description ? ` — ${description}` : ''}` : undefined}
        aria-pressed={isTab ? selected : undefined}
        onClick={onClick}
        onKeyDown={onClick ? event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
            }
        } : undefined}
        className={`relative isolate flex min-w-0 flex-col overflow-hidden rounded-2xl bg-gradient-to-br ${toneClasses[tone]} ${compact ? 'min-h-[76px] p-2.5 sm:min-h-[104px] sm:p-4' : `${description ? 'min-h-[130px]' : 'min-h-[112px]'} p-3.5 sm:p-4`} text-left text-white shadow-md transition-[opacity,filter,box-shadow] duration-200 ${isTab ? (selected ? 'shadow-lg ring-2 ring-[#3083FF] ring-offset-2 ring-offset-white dark:ring-offset-[#0b1020]' : 'opacity-60 saturate-[.7] hover:opacity-90 hover:saturate-100') : ''} ${onClick ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2' : ''}`}
    >
        <span aria-hidden="true" className="pointer-events-none absolute -right-6 -top-6 z-0 h-24 w-24 rounded-full bg-white/10" />
        <div className="relative z-10 flex min-w-0 items-center gap-2.5">
            {Icon && <span className={`${compact ? 'hidden sm:flex' : 'flex'} h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15 sm:h-9 sm:w-9`}><Icon size={17} aria-hidden="true" /></span>}
            <span className={`min-w-0 font-semibold leading-snug text-white/90 ${compact ? 'truncate text-[11px] sm:text-sm' : 'text-xs sm:text-sm'}`}>{label}</span>
        </div>
        <strong className={`relative z-10 mt-auto font-bold leading-none tabular-nums tracking-tight text-white sm:text-3xl ${compact ? 'pt-2 text-xl' : 'pt-3 text-[1.75rem]'}`}>{displayedValue}</strong>
        {description && <span className="relative z-10 mt-1.5 text-[11px] font-medium leading-snug text-white/85 sm:text-xs">{description}</span>}
    </motion.div>;
}
