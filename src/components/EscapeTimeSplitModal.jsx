import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  GitBranch,
  Clock,
  Users,
  IndianRupee,
  Layers,
  Sparkles,
  Gift,
  UserCheck,
  ArrowDown,
  ArrowLeft,
  Calendar,
  Hash,
  Tag,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { getBookingCategory } from '../utils/pricingEngine';

const EMPTY_ROOM_STATS = {
  sessions: 0,
  games: 0,
  sale: 0,
  complCount: '00',
  bracket2to3: 0,
  bracket4to6: 0,
  bracket7plus: 0,
  sale2to3: 0,
  sale4to6: 0,
  sale7plus: 0,
  bookings: []
};

const TIER_DEFINITIONS = [
  {
    id: '30m',
    minutes: 30,
    title: '30 MINUTES TIER',
    focusedSummaryTitle: '30 MINUTES TOTAL MEMBERS & SALES',
    shortLabel: '30 Mins',
    totalLabel: '30 Mins',
    badge: '30m',
    accent: {
      border: 'border-cyan-500/40',
      borderStrong: 'border-cyan-400/70',
      bg: 'bg-cyan-950/30',
      headerBg: 'bg-gradient-to-r from-cyan-950/80 via-slate-900 to-slate-900',
      focusedBg: 'bg-gradient-to-b from-slate-900 via-slate-900 to-cyan-950/25',
      pill: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
      activePill: 'bg-cyan-500 text-slate-950 border-cyan-400',
      text: 'text-cyan-300',
      dot: 'bg-cyan-400',
      totalCell: 'bg-cyan-500/15 text-cyan-200 border-cyan-500/40',
      line: 'bg-cyan-500/50',
      arrow: 'text-cyan-400'
    },
    rooms: [
      { key: 'spy', name: 'Spy Agents', duration: '30m' },
      { key: 'hauntedElevator', name: 'Haunted Elevator', duration: '30m' },
      { key: 'worldWarBunker', name: 'World War Bunker', duration: '30m' }
    ]
  },
  {
    id: '60m',
    minutes: 60,
    title: '60 MINUTES TIER',
    focusedSummaryTitle: '60 MINUTES TOTAL MEMBERS & SALES',
    shortLabel: '60 Mins',
    totalLabel: '60 Mins',
    badge: '60m',
    accent: {
      border: 'border-amber-500/40',
      borderStrong: 'border-amber-400/70',
      bg: 'bg-amber-950/25',
      headerBg: 'bg-gradient-to-r from-amber-950/70 via-slate-900 to-slate-900',
      focusedBg: 'bg-gradient-to-b from-slate-900 via-slate-900 to-amber-950/25',
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      activePill: 'bg-amber-500 text-slate-950 border-amber-400',
      text: 'text-amber-300',
      dot: 'bg-amber-400',
      totalCell: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
      line: 'bg-amber-500/50',
      arrow: 'text-amber-400'
    },
    rooms: [
      { key: 'lab', name: "Professor X's Lab", duration: '60m' },
      { key: 'lockedIn', name: 'Locked In', duration: '60m' }
    ]
  },
  {
    id: '75m',
    minutes: 75,
    title: '75 MINUTES TIER (STANDALONE)',
    focusedSummaryTitle: '75 MINUTES TOTAL MEMBERS & SALES',
    shortLabel: '75 Mins',
    totalLabel: '75 Mins',
    badge: '75m',
    accent: {
      border: 'border-emerald-500/40',
      borderStrong: 'border-emerald-400/70',
      bg: 'bg-emerald-950/25',
      headerBg: 'bg-gradient-to-r from-emerald-950/75 via-slate-900 to-slate-900',
      focusedBg: 'bg-gradient-to-b from-slate-900 via-slate-900 to-emerald-950/25',
      pill: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
      activePill: 'bg-emerald-500 text-slate-950 border-emerald-400',
      text: 'text-emerald-300',
      dot: 'bg-emerald-400',
      totalCell: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40',
      line: 'bg-emerald-500/50',
      arrow: 'text-emerald-400'
    },
    rooms: [
      { key: 'sherlock', name: "Sherlock's Last Case", duration: '75m' }
    ]
  }
];

const formatDDMMYYYY = (dateValue) => {
  if (!dateValue) return '—';
  const clean = String(dateValue).split('T')[0].trim();
  const parts = clean.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[0]}`;
    }
    if (parts[2].length === 4) {
      return `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[2]}`;
    }
  }
  return clean;
};

const defaultIsPureComplimentary = (b) => {
  if (!b) return false;
  if (Number(b.totalAmount) > 0) return false;
  if (b.offerId === 'custom_discount' || Boolean(b.customDiscountReason)) return false;
  const offer = (b.offerName || '').toLowerCase();
  return b.offerId === 'complimentary' || offer.includes('complimentary');
};

const defaultIsStaffGame = (b) => {
  if (!b) return false;
  const offer = (b.offerName || '').toLowerCase();
  return b.offerId === 'staff_game' || offer.includes('staff');
};

const resolveRoomMeta = (booking) => {
  const raw = String(booking?.gameName || booking?.gameId || '').toLowerCase();
  if (raw.includes('spy')) return { name: 'Spy Agents', duration: '30m', tierId: '30m' };
  if (raw.includes('haunted') || raw.includes('elevator')) return { name: 'Haunted Elevator', duration: '30m', tierId: '30m' };
  if (raw.includes('bunker') || raw.includes('world war')) return { name: 'World War Bunker', duration: '30m', tierId: '30m' };
  if (raw.includes('professor') || raw.includes('lab') || raw.includes('prof')) return { name: "Professor X's Lab", duration: '60m', tierId: '60m' };
  if (raw.includes('locked')) return { name: 'Locked In', duration: '60m', tierId: '60m' };
  if (raw.includes('sherlock')) return { name: "Sherlock's Last Case", duration: '75m', tierId: '75m' };
  const fallbackDur = booking?.duration ? `${String(booking.duration).replace(/\D/g, '') || '60'}m` : '60m';
  return { name: booking?.gameName || 'Escape Room', duration: fallbackDur, tierId: '60m' };
};

// Parse timeSlot into minutes from midnight, placing 00:00-04:59 after 23:59 for shift chronology
const parseShiftMinutes = (slot) => {
  if (!slot) return 9999;
  let s = String(slot).trim().toLowerCase();
  s = s.replace(/\s*\([^)]*\)/g, '').trim();
  if (s.includes('-')) {
    s = s.split('-')[0].trim();
  }
  const match12 = s.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/);
  if (match12) {
    let hour = parseInt(match12[1], 10);
    const min = parseInt(match12[2], 10);
    const period = match12[3];
    if (period === 'pm' && hour < 12) hour += 12;
    if (period === 'am' && hour === 12) hour = 0;
    if (hour < 5) hour += 24;
    return hour * 60 + min;
  }
  const match24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    let hour = parseInt(match24[1], 10);
    const min = parseInt(match24[2], 10);
    if (hour < 5) hour += 24;
    return hour * 60 + min;
  }
  return 9999;
};

const formatDisplayTime = (slot) => {
  if (!slot) return 'Time N/A';
  let s = String(slot).trim();
  s = s.replace(/\s*\([^)]*\)/g, '').trim();
  const match12 = s.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (match12) {
    return `${parseInt(match12[1], 10)}:${match12[2]} ${match12[3].toUpperCase()}`;
  }
  const match24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h24 = parseInt(match24[1], 10);
    const m = match24[2];
    const period = h24 >= 12 && h24 < 24 ? 'PM' : 'AM';
    let h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    return `${h12}:${m} ${period}`;
  }
  return s;
};

const BracketSplitMatrix = ({ tier }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-950/90 overflow-hidden">
    <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
      <span className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
        <Users className={`w-3.5 h-3.5 ${tier.accent.arrow}`} />
        {tier.shortLabel} Bracket Split Breakdown (Players by Category)
      </span>
      <span className="text-[11px] text-slate-400 font-semibold">
        Read across for exact {tier.totalLabel} category totals
      </span>
    </div>

    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-800 bg-slate-900/50 text-[11px] uppercase tracking-wider text-slate-400">
            <th className="py-2.5 px-3.5 font-extrabold">Player Bracket</th>
            {tier.rooms.map((room) => (
              <th key={room.key} className="py-2.5 px-3 font-extrabold text-center">
                {room.name} <span className="text-slate-500">({room.duration})</span>
              </th>
            ))}
            <th className={`py-2.5 px-3.5 font-black text-center border-l border-slate-800 ${tier.accent.text}`}>
              Total for {tier.totalLabel}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/80 text-sm">
          {[
            { label: '2–3 Players', field: 'bracket2to3', saleField: 'sale2to3', tag: '2–3' },
            { label: '4–6 Players', field: 'bracket4to6', saleField: 'sale4to6', tag: '4–6' },
            { label: '7+ Players', field: 'bracket7plus', saleField: 'sale7plus', tag: '7+' }
          ].map((row) => (
            <tr key={row.field} className="hover:bg-slate-900/50 transition-colors">
              <td className="py-2.5 px-3.5 font-bold text-slate-200 whitespace-nowrap">
                <span className="inline-flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-xs font-mono font-black text-white">
                    {row.tag}
                  </span>
                  <span className="text-xs sm:text-sm text-slate-200">
                    {row.label}{' '}
                    <span className={`font-bold ${tier.accent.text}`}>({tier.shortLabel})</span>
                  </span>
                </span>
              </td>
              {tier.rooms.map((room) => (
                <td key={room.key} className="py-2.5 px-3 text-center font-mono">
                  <span className={`text-base font-black ${room[row.field] > 0 ? 'text-white' : 'text-slate-600'}`}>
                    {room[row.field]}
                  </span>
                  {room[row.saleField] > 0 && (
                    <span className="block text-[10px] text-slate-400">
                      ₹{room[row.saleField].toLocaleString()}
                    </span>
                  )}
                </td>
              ))}
              <td className="py-2.5 px-3.5 text-center border-l border-slate-800 bg-slate-900/40">
                <div className={`inline-flex flex-col items-center px-3 py-1 rounded-lg border font-mono ${tier.accent.totalCell}`}>
                  <span className="text-base sm:text-lg font-black leading-tight">
                    {tier.totals[row.field]}
                  </span>
                  <span className="text-[10px] font-bold opacity-90">
                    {tier.shortLabel} {row.tag} Total
                  </span>
                </div>
              </td>
            </tr>
          ))}
          <tr className="bg-slate-900/70 border-t border-slate-700 font-mono">
            <td className="py-2.5 px-3.5 text-xs font-black uppercase tracking-wider text-slate-200">
              {tier.shortLabel} Total Members
            </td>
            {tier.rooms.map((room) => (
              <td key={room.key} className="py-2.5 px-3 text-center text-sm font-black text-slate-200">
                {room.games}
              </td>
            ))}
            <td className={`py-2.5 px-3.5 text-center border-l border-slate-800 text-base font-black ${tier.accent.text}`}>
              {tier.totals.games}
            </td>
          </tr>
          <tr className="bg-slate-900/50 border-t border-slate-800 font-mono">
            <td className="py-2.5 px-3.5 text-xs font-black uppercase tracking-wider text-slate-300">
              {tier.shortLabel} Total Sale (₹)
            </td>
            {tier.rooms.map((room) => (
              <td key={room.key} className="py-2.5 px-3 text-center text-xs sm:text-sm font-bold text-slate-300">
                ₹{room.sale.toLocaleString()}
              </td>
            ))}
            <td className={`py-2.5 px-3.5 text-center border-l border-slate-800 text-sm sm:text-base font-black ${tier.accent.text}`}>
              ₹{tier.totals.sale.toLocaleString()}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
);

const CollapsibleRoomCards = ({ tier, isExpanded, onToggle }) => {
  const roomCountLabel = `${tier.rooms.length} ${tier.rooms.length === 1 ? 'Room' : 'Rooms'}`;

  return (
    <div className="space-y-3">
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-extrabold transition-all ${
            isExpanded
              ? `${tier.accent.borderStrong} ${tier.accent.bg} text-white`
              : `${tier.accent.border} bg-slate-950 hover:bg-slate-900 text-slate-200 hover:text-white`
          }`}
        >
          <span>
            {isExpanded
              ? `Hide Individual Room Split-Down (${roomCountLabel})`
              : `Split Down by Individual Room (${roomCountLabel})`}
          </span>
          {isExpanded ? (
            <ChevronUp className={`w-4 h-4 ${tier.accent.arrow}`} />
          ) : (
            <ChevronDown className={`w-4 h-4 ${tier.accent.arrow}`} />
          )}
        </button>
      </div>

      {isExpanded && (
        <div className="flex flex-col items-center">
          <div className={`w-0.5 h-3 ${tier.accent.line}`} />
          {tier.rooms.length > 1 && (
            <div
              className={`hidden md:block h-0.5 ${tier.accent.line} ${
                tier.rooms.length === 3 ? 'w-2/3' : 'w-1/2'
              }`}
            />
          )}
          <div
            className={`w-full grid gap-4 ${
              tier.rooms.length === 3
                ? 'grid-cols-1 md:grid-cols-3'
                : tier.rooms.length === 2
                  ? 'grid-cols-1 md:grid-cols-2'
                  : 'grid-cols-1 max-w-xl mx-auto'
            }`}
          >
            {tier.rooms.map((room) => (
              <div key={room.key} className="flex flex-col items-center">
                <div className={`hidden md:block w-0.5 h-3 ${tier.accent.line}`} />
                <ArrowDown className={`w-4 h-4 -mt-1 mb-2 ${tier.accent.arrow}`} />

                {/* Individual Room Card */}
                <div className={`w-full rounded-xl border ${tier.accent.border} bg-slate-950 p-4 space-y-3 shadow-md`}>
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm sm:text-base font-black text-white">
                          {room.name}
                        </h4>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${tier.accent.pill}`}>
                          {room.duration}
                        </span>
                      </div>
                    </div>
                    <span className={`font-mono font-black text-sm sm:text-base ${tier.accent.text}`}>
                      ₹{room.sale.toLocaleString()}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="bg-slate-900 rounded-lg p-2 border border-slate-800">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Sessions</span>
                      <span className="text-base font-black font-mono text-slate-100">{room.sessions}</span>
                    </div>
                    <div className="bg-slate-900 rounded-lg p-2 border border-slate-800">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Members</span>
                      <span className="text-base font-black font-mono text-white">{room.games}</span>
                    </div>
                    <div className="bg-slate-900 rounded-lg p-2 border border-slate-800">
                      <span className="text-[10px] font-bold text-purple-300 uppercase block">Compl</span>
                      <span className="text-base font-black font-mono text-purple-200">{room.compl}</span>
                    </div>
                    <div className="bg-slate-900 rounded-lg p-2 border border-slate-800">
                      <span className="text-[10px] font-bold text-sky-300 uppercase block">Staff</span>
                      <span className="text-base font-black font-mono text-sky-200">{room.staff}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-2 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block">2–3 Players</span>
                      <span className="text-sm font-black font-mono text-white">{room.bracket2to3}</span>
                    </div>
                    <div className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-2 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block">4–6 Players</span>
                      <span className="text-sm font-black font-mono text-white">{room.bracket4to6}</span>
                    </div>
                    <div className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-2 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block">7+ Players</span>
                      <span className="text-sm font-black font-mono text-white">{room.bracket7plus}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const EscapeTimeSplitModal = ({
  isOpen,
  onClose,
  shiftDate,
  escapeBookings = [],
  stats = {},
  isPureComplimentary,
  isStaffGame
}) => {
  const [activeTab, setActiveTab] = useState('hierarchy');
  const [tierFilter, setTierFilter] = useState('all');
  const [timelineTierFilter, setTimelineTierFilter] = useState('all');
  const [expandedRoomSplits, setExpandedRoomSplits] = useState({
    '30m': false,
    '60m': false,
    '75m': false
  });

  const checkComplimentary = isPureComplimentary || defaultIsPureComplimentary;
  const checkStaffGame = isStaffGame || defaultIsStaffGame;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const toggleRoomSplit = (tierId) => {
    setExpandedRoomSplits((prev) => ({
      ...prev,
      [tierId]: !prev[tierId]
    }));
  };

  const tiersData = useMemo(() => {
    return TIER_DEFINITIONS.map((tier) => {
      const roomsWithStats = tier.rooms.map((room) => {
        const raw = (stats && stats[room.key]) ? stats[room.key] : EMPTY_ROOM_STATS;
        const roomBookings = Array.isArray(raw.bookings) ? raw.bookings : [];
        const staffPax = roomBookings
          .filter(checkStaffGame)
          .reduce((sum, b) => sum + (Number(b.paxCount) || 1), 0);

        return {
          ...room,
          sessions: Number(raw.sessions) || 0,
          games: Number(raw.games) || 0,
          sale: Number(raw.sale) || 0,
          compl: Number(raw.complCount) || 0,
          staff: staffPax,
          bracket2to3: Number(raw.bracket2to3) || 0,
          bracket4to6: Number(raw.bracket4to6) || 0,
          bracket7plus: Number(raw.bracket7plus) || 0,
          sale2to3: Number(raw.sale2to3) || 0,
          sale4to6: Number(raw.sale4to6) || 0,
          sale7plus: Number(raw.sale7plus) || 0
        };
      });

      const totals = roomsWithStats.reduce(
        (acc, r) => ({
          sessions: acc.sessions + r.sessions,
          games: acc.games + r.games,
          sale: acc.sale + r.sale,
          compl: acc.compl + r.compl,
          staff: acc.staff + r.staff,
          bracket2to3: acc.bracket2to3 + r.bracket2to3,
          bracket4to6: acc.bracket4to6 + r.bracket4to6,
          bracket7plus: acc.bracket7plus + r.bracket7plus,
          sale2to3: acc.sale2to3 + r.sale2to3,
          sale4to6: acc.sale4to6 + r.sale4to6,
          sale7plus: acc.sale7plus + r.sale7plus
        }),
        {
          sessions: 0,
          games: 0,
          sale: 0,
          compl: 0,
          staff: 0,
          bracket2to3: 0,
          bracket4to6: 0,
          bracket7plus: 0,
          sale2to3: 0,
          sale4to6: 0,
          sale7plus: 0
        }
      );

      return {
        ...tier,
        rooms: roomsWithStats,
        totals
      };
    });
  }, [stats, checkStaffGame]);

  const grandTotals = useMemo(() => {
    return tiersData.reduce(
      (acc, tier) => ({
        sessions: acc.sessions + tier.totals.sessions,
        games: acc.games + tier.totals.games,
        sale: acc.sale + tier.totals.sale,
        compl: acc.compl + tier.totals.compl,
        staff: acc.staff + tier.totals.staff,
        bracket2to3: acc.bracket2to3 + tier.totals.bracket2to3,
        bracket4to6: acc.bracket4to6 + tier.totals.bracket4to6,
        bracket7plus: acc.bracket7plus + tier.totals.bracket7plus
      }),
      {
        sessions: 0,
        games: 0,
        sale: 0,
        compl: 0,
        staff: 0,
        bracket2to3: 0,
        bracket4to6: 0,
        bracket7plus: 0
      }
    );
  }, [tiersData]);

  const focusedTier = useMemo(() => {
    if (tierFilter === 'all') return null;
    return tiersData.find((t) => t.id === tierFilter) || null;
  }, [tiersData, tierFilter]);

  const sortedTimeline = useMemo(() => {
    const list = Array.isArray(escapeBookings) ? [...escapeBookings] : [];
    return list
      .map((b, idx) => {
        const roomMeta = resolveRoomMeta(b);
        const bracket = getBookingCategory(b, list);
        return {
          booking: b,
          idx,
          minutes: parseShiftMinutes(b.timeSlot),
          displayTime: formatDisplayTime(b.timeSlot),
          roomMeta,
          bracket,
          isCompl: checkComplimentary(b),
          isStaff: checkStaffGame(b)
        };
      })
      .sort((a, b) => {
        if (a.minutes !== b.minutes) return a.minutes - b.minutes;
        return a.idx - b.idx;
      });
  }, [escapeBookings, checkComplimentary, checkStaffGame]);

  const filteredTimeline = useMemo(() => {
    if (timelineTierFilter === 'all') return sortedTimeline;
    return sortedTimeline.filter((item) => item.roomMeta.tierId === timelineTierFilter);
  }, [sortedTimeline, timelineTierFilter]);

  if (!isOpen) return null;

  const formattedDate = formatDDMMYYYY(shiftDate);
  const bookingsCount = Array.isArray(escapeBookings) ? escapeBookings.length : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Escape Time Duration and Player Split Chart"
    >
      <div className="bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden text-slate-100">
        {/* Modal Header */}
        <div className="bg-slate-900/95 border-b border-slate-800 px-4 sm:px-6 py-4 flex flex-col gap-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="w-8 h-8 rounded-xl bg-red-500/15 border border-red-500/40 flex items-center justify-center shrink-0">
                  <GitBranch className="w-4 h-4 text-red-400" />
                </div>
                <h2 className="text-base sm:text-xl font-black tracking-tight text-white">
                  Escape Time Duration &amp; Player Split Chart
                </h2>
              </div>
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 font-mono font-bold">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Shift Date: {formattedDate}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  Auto-Calculated from Confirmed Bookings
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-800/80 border border-slate-700 text-slate-300 font-semibold">
                  {activeTab === 'hierarchy' && focusedTier
                    ? `Focused: ${focusedTier.shortLabel} Only`
                    : 'Order: 30m → 60m → 75m'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors shrink-0"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Top Toggle Tabs */}
          <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
            <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('hierarchy')}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition-all ${
                  activeTab === 'hierarchy'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Hierarchy &amp; Split Chart
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('timeline')}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition-all ${
                  activeTab === 'timeline'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Shift Session Timeline ({bookingsCount})
              </button>
            </div>

            {activeTab === 'hierarchy' && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  Tier View:
                </span>
                {[
                  { id: 'all', label: 'All Tiers' },
                  { id: '30m', label: '30 Mins' },
                  { id: '60m', label: '60 Mins' },
                  { id: '75m', label: '75 Mins' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTierFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border transition-all ${
                      tierFilter === opt.id
                        ? 'bg-slate-100 text-slate-950 border-white shadow-sm'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-slate-950">
          {activeTab === 'hierarchy' ? (
            focusedTier ? (
              /* FOCUSED SINGLE-TIER VIEW (STRICT ISOLATION: ZERO OTHER TIERS OR OVERALL TOTALS) */
              <div className="space-y-5">
                <div className="flex flex-col items-center">
                  <div className={`w-full max-w-4xl rounded-2xl border-2 ${focusedTier.accent.borderStrong} ${focusedTier.accent.focusedBg} p-4 sm:p-5 shadow-lg`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-800">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setTierFilter('all')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-extrabold text-slate-200 hover:text-white transition-colors"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          All Tiers
                        </button>
                        <span className={`w-2.5 h-2.5 rounded-full ${focusedTier.accent.dot} animate-pulse`} />
                        <h3 className={`text-xs sm:text-sm font-black uppercase tracking-widest ${focusedTier.accent.text}`}>
                          {focusedTier.focusedSummaryTitle}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] font-mono text-slate-300 flex-wrap">
                        <span className={`px-2 py-0.5 rounded border ${focusedTier.accent.pill}`}>
                          {focusedTier.shortLabel} • 2–3: <strong className="text-white">{focusedTier.totals.bracket2to3}</strong>
                        </span>
                        <span className={`px-2 py-0.5 rounded border ${focusedTier.accent.pill}`}>
                          {focusedTier.shortLabel} • 4–6: <strong className="text-white">{focusedTier.totals.bracket4to6}</strong>
                        </span>
                        <span className={`px-2 py-0.5 rounded border ${focusedTier.accent.pill}`}>
                          {focusedTier.shortLabel} • 7+: <strong className="text-white">{focusedTier.totals.bracket7plus}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3.5">
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                          {focusedTier.shortLabel} Total Members
                        </span>
                        <span className="text-2xl font-black font-mono text-white mt-0.5 block">
                          {focusedTier.totals.games}
                        </span>
                      </div>
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                          {focusedTier.shortLabel} Total Sessions
                        </span>
                        <span className="text-2xl font-black font-mono text-slate-100 mt-0.5 block">
                          {focusedTier.totals.sessions}
                        </span>
                      </div>
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-purple-300 block">
                          {focusedTier.shortLabel} Complimentary
                        </span>
                        <span className="text-2xl font-black font-mono text-purple-200 mt-0.5 block">
                          {String(focusedTier.totals.compl).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300 block">
                          {focusedTier.shortLabel} Staff Games
                        </span>
                        <span className="text-2xl font-black font-mono text-sky-200 mt-0.5 block">
                          {focusedTier.totals.staff}
                        </span>
                      </div>
                      <div className={`col-span-2 sm:col-span-1 border ${focusedTier.accent.borderStrong} ${focusedTier.accent.bg} rounded-xl p-3 text-center`}>
                        <span className={`text-[10px] font-extrabold uppercase tracking-wider block ${focusedTier.accent.text}`}>
                          {focusedTier.shortLabel} Total Sale (₹)
                        </span>
                        <span className="text-xl sm:text-2xl font-black font-mono text-white mt-0.5 block">
                          ₹{focusedTier.totals.sale.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-center">
                    <div className={`w-0.5 h-4 ${focusedTier.accent.line}`} />
                    <ArrowDown className={`w-4 h-4 -mt-1 ${focusedTier.accent.arrow}`} />
                  </div>
                </div>

                {/* Focused Tier Bracket Matrix Prominent on Top + Collapsible Room Split-Down */}
                <section className={`rounded-2xl border ${focusedTier.accent.border} bg-slate-900/70 p-4 sm:p-5 space-y-5 shadow-lg`}>
                  <BracketSplitMatrix tier={focusedTier} />
                  <CollapsibleRoomCards
                    tier={focusedTier}
                    isExpanded={Boolean(expandedRoomSplits[focusedTier.id])}
                    onToggle={() => toggleRoomSplit(focusedTier.id)}
                  />
                </section>
              </div>
            ) : (
              /* ALL TIERS VIEW (30m -> 60m -> 75m) */
              <>
                {/* ROOT SUMMARY NODE */}
                <div className="flex flex-col items-center">
                  <div className="w-full max-w-4xl rounded-2xl border-2 border-red-500/50 bg-gradient-to-b from-slate-900 via-slate-900 to-red-950/20 p-4 sm:p-5 shadow-lg">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                        <h3 className="text-xs sm:text-sm font-black uppercase tracking-widest text-red-300">
                          ESCAPE TIME TOTAL MEMBERS &amp; SALES
                        </h3>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-mono text-slate-300 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                          2–3: <strong className="text-white">{grandTotals.bracket2to3}</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                          4–6: <strong className="text-white">{grandTotals.bracket4to6}</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                          7+: <strong className="text-white">{grandTotals.bracket7plus}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3.5">
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                          Total Members
                        </span>
                        <span className="text-2xl font-black font-mono text-white mt-0.5 block">
                          {grandTotals.games}
                        </span>
                      </div>
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                          Total Sessions
                        </span>
                        <span className="text-2xl font-black font-mono text-slate-100 mt-0.5 block">
                          {grandTotals.sessions}
                        </span>
                      </div>
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-purple-300 block">
                          Complimentary
                        </span>
                        <span className="text-2xl font-black font-mono text-purple-200 mt-0.5 block">
                          {String(grandTotals.compl).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300 block">
                          Staff Games
                        </span>
                        <span className="text-2xl font-black font-mono text-sky-200 mt-0.5 block">
                          {grandTotals.staff}
                        </span>
                      </div>
                      <div className="col-span-2 sm:col-span-1 bg-red-950/40 border border-red-500/40 rounded-xl p-3 text-center">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-red-300 block">
                          Total Sale (₹)
                        </span>
                        <span className="text-xl sm:text-2xl font-black font-mono text-red-200 mt-0.5 block">
                          ₹{grandTotals.sale.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Downward Branching Arrows to the 3 Duration Tiers */}
                  <div className="w-full max-w-5xl flex flex-col items-center">
                    <div className="w-0.5 h-5 bg-slate-700" />
                    <div className="hidden md:block w-2/3 h-0.5 bg-slate-700" />
                    <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
                      {tiersData.map((tier) => (
                        <div key={tier.id} className="flex flex-col items-center">
                          <div className="hidden md:flex flex-col items-center">
                            <div className="w-0.5 h-3 bg-slate-700" />
                            <ArrowDown className={`w-4 h-4 -mt-1 mb-1 ${tier.accent.arrow}`} />
                          </div>
                          <div className="flex md:hidden items-center justify-center my-1">
                            <ArrowDown className={`w-4 h-4 ${tier.accent.arrow}`} />
                          </div>
                          <button
                            type="button"
                            onClick={() => setTierFilter(tier.id)}
                            className={`w-full text-left rounded-xl p-3.5 border transition-all ${tier.accent.border} bg-slate-900/90 hover:bg-slate-900`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className={`text-xs font-black tracking-wider uppercase ${tier.accent.text}`}>
                                {tier.shortLabel.toUpperCase()} ({tier.rooms.length} {tier.rooms.length === 1 ? 'Room' : 'Rooms'})
                              </span>
                              <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${tier.accent.pill}`}>
                                Click to focus
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-center bg-slate-950/70 rounded-lg p-2 border border-slate-800/80">
                              <div>
                                <span className="text-[10px] text-slate-400 font-bold block">Members</span>
                                <span className="text-base font-black font-mono text-white">{tier.totals.games}</span>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 font-bold block">Sessions</span>
                                <span className="text-base font-black font-mono text-slate-200">{tier.totals.sessions}</span>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 font-bold block">Sale</span>
                                <span className={`text-sm font-black font-mono ${tier.accent.text}`}>
                                  ₹{tier.totals.sale.toLocaleString()}
                                </span>
                              </div>
                            </div>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* DURATION TIERS IN PROPER ORDER: 30m -> 60m -> 75m */}
                <div className="space-y-6">
                  {tiersData.map((tier, tierIdx) => (
                    <section
                      key={tier.id}
                      className={`rounded-2xl border ${tier.accent.border} bg-slate-900/70 overflow-hidden shadow-lg`}
                    >
                      {/* Tier Summary Banner */}
                      <div className={`${tier.accent.headerBg} px-4 sm:px-5 py-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border ${tier.accent.activePill}`}>
                              {`${tierIdx + 1}. ${tier.badge}`}
                            </span>
                            <h3 className="text-sm sm:text-base font-black tracking-wide text-white">
                              {tier.title}
                            </h3>
                          </div>
                          <p className="text-xs text-slate-400 font-medium">
                            Rooms: {tier.rooms.map((r) => `${r.name} (${r.duration})`).join(' • ')}
                          </p>
                        </div>

                        <div className="grid grid-cols-5 gap-2 text-center">
                          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Members</span>
                            <span className="text-base sm:text-lg font-black font-mono text-white">{tier.totals.games}</span>
                          </div>
                          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Sessions</span>
                            <span className="text-base sm:text-lg font-black font-mono text-slate-100">{tier.totals.sessions}</span>
                          </div>
                          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5">
                            <span className="text-[10px] font-bold text-purple-300 uppercase block">Compl</span>
                            <span className="text-base sm:text-lg font-black font-mono text-purple-200">{tier.totals.compl}</span>
                          </div>
                          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5">
                            <span className="text-[10px] font-bold text-sky-300 uppercase block">Staff</span>
                            <span className="text-base sm:text-lg font-black font-mono text-sky-200">{tier.totals.staff}</span>
                          </div>
                          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Sale (₹)</span>
                            <span className={`text-sm sm:text-base font-black font-mono ${tier.accent.text}`}>
                              ₹{tier.totals.sale.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="p-4 sm:p-5 space-y-5">
                        {/* Bracket Split Matrix right on top */}
                        <BracketSplitMatrix tier={tier} />

                        {/* Collapsible Individual Room Split-Down */}
                        <CollapsibleRoomCards
                          tier={tier}
                          isExpanded={Boolean(expandedRoomSplits[tier.id])}
                          onToggle={() => toggleRoomSplit(tier.id)}
                        />
                      </div>
                    </section>
                  ))}
                </div>
              </>
            )
          ) : (
            /* SHIFT SESSION TIMELINE TAB */
            <div className="space-y-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-red-400" />
                    Chronological Escape Time Sessions
                  </span>
                  <span className="text-xs font-mono text-slate-400">
                    Showing <strong className="text-white">{filteredTimeline.length}</strong> of {bookingsCount} confirmed bookings
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { id: 'all', label: 'All Durations' },
                    { id: '30m', label: '30m' },
                    { id: '60m', label: '60m' },
                    { id: '75m', label: '75m' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimelineTierFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border transition-all ${
                        timelineTierFilter === opt.id
                          ? 'bg-slate-100 text-slate-950 border-white'
                          : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTimeline.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center space-y-2">
                  <Clock className="w-8 h-8 text-slate-600 mx-auto" />
                  <p className="text-sm font-bold text-slate-300">
                    No Escape Time bookings found for this filter on {formattedDate}.
                  </p>
                  <p className="text-xs text-slate-500">
                    Confirmed Escape Time sessions will appear here sorted chronologically by time slot.
                  </p>
                </div>
              ) : (
                <div className="relative space-y-2.5">
                  {filteredTimeline.map(({ booking, displayTime, roomMeta, bracket, isCompl, isStaff }, index) => {
                    const durBadgeClass =
                      roomMeta.tierId === '30m'
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        : roomMeta.tierId === '60m'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';

                    const hasOfferTag =
                      !isCompl &&
                      !isStaff &&
                      booking.offerId &&
                      booking.offerId !== 'none' &&
                      (booking.offerName || booking.customDiscountReason);

                    return (
                      <div
                        key={booking.id || `${booking.timeSlot}-${index}`}
                        className="rounded-xl border border-slate-800 bg-slate-900/80 hover:bg-slate-900 hover:border-slate-700 transition-colors p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          <div className="flex flex-col items-center justify-center px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 shrink-0 min-w-[88px]">
                            <span className="text-xs font-mono font-black text-white">
                              {displayTime}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 flex items-center gap-0.5">
                              <Hash className="w-2.5 h-2.5" />
                              {index + 1}
                            </span>
                          </div>

                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-black text-white">
                                {roomMeta.name}
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${durBadgeClass}`}>
                                {roomMeta.duration}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono font-bold text-slate-300">
                                {bracket} Bracket
                              </span>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-300">
                              <span className="font-bold text-slate-100">
                                {booking.customerName || 'Walk-in Guest'}
                              </span>
                              {isCompl && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/40 text-purple-300 text-[10px] font-black">
                                  <Gift className="w-3 h-3" />
                                  Complimentary
                                </span>
                              )}
                              {isStaff && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-black">
                                  <UserCheck className="w-3 h-3" />
                                  Staff Game
                                </span>
                              )}
                              {hasOfferTag && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold truncate max-w-[260px]">
                                  <Tag className="w-3 h-3 text-slate-400 shrink-0" />
                                  {booking.customDiscountReason || booking.offerName}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800 shrink-0">
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-xs font-mono font-black text-white">
                              {Number(booking.paxCount) || 0} Pax
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 min-w-[80px] justify-end font-mono font-black text-sm sm:text-base text-emerald-300">
                            <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                            {(Number(booking.totalAmount) || 0).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-900/95 border-t border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0 text-xs text-slate-400">
          {activeTab === 'hierarchy' && focusedTier ? (
            <span>
              Focused Tier:{' '}
              <strong className={focusedTier.accent.text}>{focusedTier.shortLabel}</strong>{' '}
              ({focusedTier.rooms.map((r) => r.name).join(' • ')})
            </span>
          ) : (
            <span>
              Duration sequence: <strong className="text-cyan-300">30m</strong> →{' '}
              <strong className="text-amber-300">60m</strong> →{' '}
              <strong className="text-emerald-300">75m</strong>
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold border border-slate-700 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default EscapeTimeSplitModal;
