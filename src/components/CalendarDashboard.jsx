import React, { useState, useEffect, useMemo, useRef } from 'react';
import { VENUES, VENUE_DETAILS, getOperatingHours, getLocalDateString } from '../config/venueData';
import { getGameCategoryLabel } from '../utils/pricingEngine';
import { formatAdvanceMethodSummary, getCustomerDateTotals } from '../utils/advanceCarryForward';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Clock, 
  Users, 
  Tag, 
  Trash2, 
  Edit3, 
  CheckCircle2, 
  Clock3,
  Filter,
  Layers,
  ShieldCheck,
  Grid,
  Camera,
  Lock,
  Gamepad2,
  Eye,
  EyeOff,
  X
} from 'lucide-react';

export const CalendarDashboard = ({ 
  activeVenue, 
  setActiveVenue,
  bookings = [], 
  onSelectSlot, 
  onSelectBooking, 
  onEditBooking, 
  onDeleteBooking 
}) => {
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString());
  const [gameFilter, setGameFilter] = useState('ALL');
  const [showFullDaySlots, setShowFullDaySlots] = useState(false);
  const [previewProofBooking, setPreviewProofBooking] = useState(null);
  const [, setRateOverrideTick] = useState(0);
  const [nowState, setNowState] = useState(() => {
    const now = new Date();
    return {
      todayStr: getLocalDateString(now),
      nowMinutes: now.getHours() * 60 + now.getMinutes()
    };
  });
  const idleTimerRef = useRef(null);

  useEffect(() => {
    const updateNow = () => {
      const now = new Date();
      setNowState({
        todayStr: getLocalDateString(now),
        nowMinutes: now.getHours() * 60 + now.getMinutes()
      });
    };
    updateNow();
    const interval = setInterval(updateNow, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleOverrideUpdate = () => setRateOverrideTick(t => t + 1);
    window.addEventListener('crm_price_override_updated', handleOverrideUpdate);
    return () => window.removeEventListener('crm_price_override_updated', handleOverrideUpdate);
  }, []);

  useEffect(() => {
    if (!previewProofBooking) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPreviewProofBooking(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewProofBooking]);

  const { todayStr, nowMinutes } = nowState;
  const isFutureDate = Boolean(selectedDate && selectedDate > todayStr);

  // 5-minute idle auto-return to Today whenever a future date is left open
  useEffect(() => {
    if (!isFutureDate) {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return undefined;
    }

    const resetIdleTimer = () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
      idleTimerRef.current = setTimeout(() => {
        setSelectedDate(getLocalDateString());
      }, 5 * 60 * 1000);
    };

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    activityEvents.forEach((evt) => window.addEventListener(evt, resetIdleTimer, { passive: true }));
    resetIdleTimer();

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, resetIdleTimer));
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [isFutureDate]);

  const currentVenueDetails = VENUE_DETAILS[activeVenue];
  const isEscapeTime = activeVenue === VENUES.ESCAPE_TIME;

  const operatingHours = useMemo(() => {
    return getOperatingHours(selectedDate);
  }, [selectedDate]);

  const weekend = operatingHours.isWeekend;

  const handlePrevDay = () => {
    const parts = (selectedDate || getLocalDateString()).split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      d.setDate(d.getDate() - 1);
      setSelectedDate(getLocalDateString(d));
    }
  };

  const handleNextDay = () => {
    const parts = (selectedDate || getLocalDateString()).split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      d.setDate(d.getDate() + 1);
      setSelectedDate(getLocalDateString(d));
    }
  };

  const handleToday = () => {
    setSelectedDate(getLocalDateString());
  };

  const activeBookings = useMemo(() => {
    return bookings.filter(b => {
      const matchVenue = b.venue === activeVenue;
      const matchDate = b.date === selectedDate;
      const matchGame = gameFilter === 'ALL' || b.gameName === gameFilter;
      return matchVenue && matchDate && matchGame;
    });
  }, [bookings, activeVenue, selectedDate, gameFilter]);

  // Generate 15-minute slot intervals using startMinutes & endMinutes
  // Extends dynamically if any bookings exist beyond normal operating hours up to night 1:00 AM
  const timeSlots = useMemo(() => {
    const slots = [];
    let currMinutes = operatingHours.startMinutes;
    let endMinutes = operatingHours.endMinutes;

    // Check if any bookings exist beyond normal operating hours on this day
    activeBookings.forEach(b => {
      if (b.timeSlot) {
        const [bh, bm] = b.timeSlot.split(':').map(Number);
        if (!isNaN(bh) && !isNaN(bm)) {
          const effectiveHour = bh < 6 ? bh + 24 : bh;
          const bMin = effectiveHour * 60 + bm;
          if (bMin > endMinutes) {
            endMinutes = Math.min(25 * 60, bMin);
          }
        }
      }
    });

    while (currMinutes <= endMinutes) {
      const hRaw = Math.floor(currMinutes / 60);
      const m = currMinutes % 60;
      const h24 = hRaw % 24;
      
      const timeStr = `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      
      const period = (h24 >= 12 && hRaw < 24) ? 'PM' : 'AM';
      let h12 = h24;
      if (h24 === 0) {
        h12 = 12;
      } else if (h24 > 12) {
        h12 = h24 - 12;
      }
      const displayLabel = `${h12}:${String(m).padStart(2, '0')} ${period}${currMinutes === 24 * 60 ? ' (Midnight)' : currMinutes > operatingHours.endMinutes ? ' (Late Night)' : ''}`;

      slots.push({
        timeStr,
        displayLabel,
        minutes: currMinutes
      });

      currMinutes += 15;
    }
    return slots;
  }, [operatingHours, activeBookings]);

  const slotBookingsMap = useMemo(() => {
    const map = {};
    activeBookings.forEach(b => {
      if (!map[b.timeSlot]) {
        map[b.timeSlot] = [];
      }
      map[b.timeSlot].push(b);
    });
    return map;
  }, [activeBookings]);

  const pastEmptySlotsCount = useMemo(() => {
    if (selectedDate !== todayStr) return 0;
    return timeSlots.filter(
      (slot) =>
        (slotBookingsMap[slot.timeStr] || []).length === 0 &&
        slot.minutes < nowMinutes - 30
    ).length;
  }, [selectedDate, todayStr, timeSlots, slotBookingsMap, nowMinutes]);

  const visibleTimeSlots = useMemo(() => {
    if (selectedDate !== todayStr || showFullDaySlots) {
      return timeSlots;
    }
    return timeSlots.filter((slot) => {
      const hasBookings = (slotBookingsMap[slot.timeStr] || []).length > 0;
      return hasBookings || slot.minutes >= nowMinutes - 30;
    });
  }, [selectedDate, todayStr, showFullDaySlots, timeSlots, slotBookingsMap, nowMinutes]);

  // List pending games strictly for the SELECTED DATE and CURRENT VENUE (never other dates or other venues)
  const currentPendingBookings = useMemo(() => {
    return bookings.filter(b => 
      b.date === selectedDate && 
      b.venue === activeVenue && 
      b.status === 'Pending'
    );
  }, [bookings, selectedDate, activeVenue]);

  // Handle navigating directly to a pending booking from dropdown
  const handleJumpToPending = (bookingId) => {
    if (!bookingId) return;
    const target = bookings.find(b => b.id === bookingId);
    if (!target) return;
    
    // Switch to target's date if not already selected
    if (selectedDate !== target.date) {
      setSelectedDate(target.date);
    }

    // Switch venue if needed
    if (target.venue && target.venue !== activeVenue && setActiveVenue) {
      setActiveVenue(target.venue);
    }

    setTimeout(() => {
      const slotElement = document.getElementById(`slot-card-${target.timeSlot}`);
      if (slotElement) {
        slotElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      onEditBooking(target);
    }, 150);
  };

  // Exclude Pending Games from Day Revenue, Total Players, and Total Games metrics
  const confirmedDayBookings = useMemo(() => {
    return activeBookings.filter(b => b.status !== 'Pending');
  }, [activeBookings]);

  const dayRevenue = confirmedDayBookings.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);
  const dayPlayers = confirmedDayBookings.reduce((sum, b) => sum + (Number(b.paxCount) || 0), 0);
  // Exclude Complimentary Games & Pending Games from Total Games metric count
  const totalGamesCount = confirmedDayBookings.filter(b => b.offerId !== 'complimentary').length;
  const complimentaryGamesCount = confirmedDayBookings.filter(b => b.offerId === 'complimentary').length;

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Header Banner */}
      <div className={`rounded-3xl p-4 sm:p-8 border shadow-xl relative overflow-hidden transition-all ${
        isEscapeTime
          ? 'bg-gradient-to-r from-red-50 via-white to-amber-50 border-red-200'
          : 'bg-gradient-to-r from-cyan-50 via-white to-emerald-50 border-cyan-200'
      }`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-2 sm:gap-3 mb-2 flex-wrap">
              <div className="flex items-center p-1 rounded-xl bg-white/80 border border-slate-200 shadow-xs">
                <button
                  onClick={() => setActiveVenue(VENUES.ESCAPE_TIME)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black transition-all ${
                    activeVenue === VENUES.ESCAPE_TIME
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Escape Time</span>
                </button>
                <button
                  onClick={() => setActiveVenue(VENUES.LASER_SHOOTER)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black transition-all ${
                    activeVenue === VENUES.LASER_SHOOTER
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span>Laser Shooter</span>
                </button>
              </div>
              <span className={`text-xs px-3 py-1 rounded-xl font-mono font-bold ${
                weekend ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-slate-100 text-slate-700 border border-slate-200'
              }`}>
                {operatingHours.label}
              </span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
              Daily Games Schedule
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 font-medium">
              15-minute slot grid layout with side-by-side vertical time slot blocks
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4 bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-sm w-full lg:w-auto text-center sm:text-left">
            <div className="px-1 sm:px-3 py-1">
              <div className="text-[10px] sm:text-[11px] text-slate-500 font-extrabold uppercase tracking-wider">Day Revenue</div>
              <div className="text-lg sm:text-2xl font-black text-emerald-600 font-mono">₹{dayRevenue.toLocaleString()}</div>
            </div>
            <div className="border-x border-slate-200 px-1 sm:px-3 py-1">
              <div className="text-[10px] sm:text-[11px] text-slate-500 font-extrabold uppercase tracking-wider">Total Players</div>
              <div className="text-lg sm:text-2xl font-black text-cyan-600 font-mono">{dayPlayers}</div>
            </div>
            <div className="px-1 sm:px-3 py-1">
              <div className="text-[10px] sm:text-[11px] text-slate-500 font-extrabold uppercase tracking-wider">Total Games</div>
              <div className="text-lg sm:text-2xl font-black text-amber-600 font-mono flex items-baseline justify-center sm:justify-start gap-1 flex-wrap">
                <span>{totalGamesCount}</span>
                {complimentaryGamesCount > 0 && (
                  <span className="text-[10px] sm:text-xs font-bold font-mono text-purple-700 bg-purple-100 px-1 py-0.2 rounded border border-purple-300">
                    (+{complimentaryGamesCount})
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Date, Game Filters & Pending Navigation Control Bar */}
      <div className="flex flex-col lg:flex-row items-center justify-between gap-3 sm:gap-4">
        
        {/* Date Selector */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center justify-between gap-1 sm:gap-2 bg-white p-2 sm:p-2.5 rounded-2xl border border-slate-200 shadow-sm w-full lg:w-auto">
            <button
              onClick={handlePrevDay}
              className="p-2 sm:p-2.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all shrink-0"
              title="Previous Day"
            >
              <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            
            <div 
              onClick={(e) => {
                const inp = e.currentTarget.querySelector('input[type="date"]');
                try { inp?.showPicker(); } catch (_) {}
              }}
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-300 hover:border-cyan-500 transition-all cursor-pointer flex-1 sm:flex-none justify-center shadow-2xs"
            >
              <CalendarIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-600 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onClick={(e) => { try { e.target.showPicker(); } catch (_) {} }}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-mono font-bold text-slate-900 focus:outline-none cursor-pointer text-center"
              />
            </div>

            <button
              onClick={handleToday}
              className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:text-slate-900 hover:bg-slate-200 transition-all shrink-0"
            >
              Today
            </button>

            <button
              onClick={handleNextDay}
              className="p-2 sm:p-2.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all shrink-0"
              title="Next Day"
            >
              <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {isFutureDate && (
            <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-bold shadow-2xs whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Auto-returns to Today in 5m idle
            </span>
          )}
        </div>

        {/* Pending Games Quick Jump Dropdown - Filtered strictly for the selected date & active venue */}
        {currentPendingBookings.length > 0 && (
          <div className="flex items-center gap-2 bg-amber-50 p-2.5 rounded-2xl border border-amber-300 shadow-sm w-full lg:w-auto">
            <Clock3 className="w-4 h-4 text-amber-700 ml-1 shrink-0" />
            <select
              onChange={(e) => handleJumpToPending(e.target.value)}
              className="bg-white border border-amber-300 text-xs sm:text-sm font-bold text-amber-900 rounded-xl px-3.5 py-2 focus:outline-none cursor-pointer w-full"
              defaultValue=""
            >
              <option value="" disabled>
                -- {selectedDate === todayStr ? "Today's" : "Selected Date"} Pending Entries ({currentPendingBookings.length}) --
              </option>
              {currentPendingBookings.map((pb) => (
                <option key={pb.id} value={pb.id}>
                  {pb.customerName} - {pb.gameName} ({pb.timeSlot})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Game Filters */}
        <div className="flex items-center gap-2 overflow-x-auto w-full lg:w-auto pb-1 sm:pb-0">
          <span className="text-xs sm:text-sm text-slate-500 flex items-center gap-1 font-mono font-bold">
            <Filter className="w-4 h-4" /> Filter:
          </span>
          <button
            onClick={() => setGameFilter('ALL')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              gameFilter === 'ALL'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 bg-white border border-slate-200'
            }`}
          >
            All Games
          </button>
          {currentVenueDetails.games.map((g) => (
            <button
              key={g.id}
              onClick={() => setGameFilter(g.name)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                gameFilter === g.name
                  ? isEscapeTime
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 bg-white border border-slate-200'
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>
      </div>

      {/* Side-by-Side Vertical Grid Time Slots (No Horizontal Scrolling) */}
      <div className="space-y-4">
        
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between px-2 gap-2">
          <div className="flex items-center gap-2.5 flex-wrap text-sm sm:text-base font-extrabold text-slate-900">
            <Grid className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-600" />
            <span>
              Time Slots Schedule Grid (
              {selectedDate === todayStr && !showFullDaySlots && pastEmptySlotsCount > 0
                ? `${visibleTimeSlots.length} of ${timeSlots.length} Slots`
                : `${visibleTimeSlots.length} Slots`}
              )
            </span>
            {selectedDate === todayStr && pastEmptySlotsCount > 0 && (
              <button
                type="button"
                onClick={() => setShowFullDaySlots((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border transition-all ${
                  showFullDaySlots
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-cyan-700 border-cyan-300 hover:bg-cyan-50 shadow-2xs'
                }`}
              >
                {showFullDaySlots ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Hide Past Empty
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Show All Day ({pastEmptySlotsCount} hidden)
                  </>
                )}
              </button>
            )}
          </div>
          <span className="text-[11px] sm:text-sm text-slate-500 font-mono font-medium">
            Click available slot or + Book to add game
          </span>
        </div>

        {/* Multi-Column Side-by-Side Grid Layout - Scaled up for maximum visibility */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 sm:gap-6">
          {visibleTimeSlots.map((slot) => {
            const slotBookings = slotBookingsMap[slot.timeStr] || [];
            const isTopHour = slot.timeStr.endsWith(':00');

            return (
              <div
                key={slot.timeStr}
                id={`slot-card-${slot.timeStr}`}
                className={`rounded-2xl border-2 transition-all p-3.5 sm:p-5 flex flex-col justify-between space-y-3 sm:space-y-4 ${
                  slotBookings.length > 0
                    ? 'bg-white border-slate-300 shadow-md'
                    : isTopHour
                      ? 'bg-slate-100/90 border-slate-300 shadow-sm'
                      : 'bg-slate-50/80 border-slate-200 hover:border-slate-300 hover:bg-white'
                }`}
              >
                {/* Slot Header */}
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-slate-900 stroke-[2.5]" />
                    <span className="font-mono text-sm sm:text-base font-black text-slate-950 tracking-tight">
                      {slot.displayLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {slotBookings.length > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-black bg-cyan-100 text-cyan-800 border border-cyan-300">
                        {slotBookings.length} {slotBookings.length === 1 ? 'game' : 'games'}
                      </span>
                    )}
                    <button
                      onClick={() => onSelectSlot(selectedDate, slot.timeStr)}
                      className="px-2.5 py-1 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center gap-1 transition-all shadow-sm active:scale-95"
                      title={`Book ${slot.displayLabel} slot`}
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Book</span>
                    </button>
                  </div>
                </div>

                {/* Slot Games Vertical Stack */}
                <div className="space-y-3 flex-1 min-h-[70px]">
                  {slotBookings.length === 0 ? (
                    <div 
                      onClick={() => onSelectSlot(selectedDate, slot.timeStr)}
                      className="h-full min-h-[70px] border-2 border-dashed border-slate-200 rounded-xl p-4 flex items-center justify-center text-slate-400 hover:text-cyan-700 hover:border-cyan-400 hover:bg-cyan-50/60 transition-all cursor-pointer group"
                    >
                      <span className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                        <Plus className="w-4 h-4 group-hover:scale-110 transition-transform" />
                        Available Slot
                      </span>
                    </div>
                  ) : (
                    slotBookings.map((b) => {
                      const isEscape = b.venue === VENUES.ESCAPE_TIME;
                      const isPending = b.status === 'Pending';
                      const advNum = Number(b.advanceAmount);
                      const isAdvance = Boolean(b.isAdvanceBooking && Number.isFinite(advNum) && advNum > 0);
                      const advanceAmt = isAdvance ? Math.max(0, advNum) : 0;
                      const gameDayPaid = Object.values(b.payments || {}).reduce((sum, val) => {
                        const n = Number(val);
                        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
                      }, 0);
                      const billAmt = Number.isFinite(Number(b.totalAmount))
                        ? Number(b.totalAmount)
                        : (Number.isFinite(Number(b.baseTotal)) ? Number(b.baseTotal) : 0);
                      const balanceDue = Math.max(0, billAmt - advanceAmt - gameDayPaid);
                      const advSummary = isAdvance ? formatAdvanceMethodSummary(b) : '';
                      const custTotals = getCustomerDateTotals(bookings, b);
                      const showCustAdvBadge = custTotals.totalAdvancePaid > 0;

                      return (
                        <div
                          key={b.id}
                          className={`p-3.5 sm:p-4 rounded-xl border-2 transition-all shadow-sm space-y-2.5 ${
                            isPending
                              ? 'bg-amber-50 border-amber-400 text-slate-900 shadow-amber-100'
                              : isEscape
                                ? 'bg-red-50/70 border-red-300 text-slate-900 shadow-red-50'
                                : 'bg-cyan-50/70 border-cyan-300 text-slate-900 shadow-cyan-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className={`text-xs font-black uppercase px-2.5 py-0.5 rounded-full font-mono truncate ${
                              isEscape ? 'bg-red-100 text-red-800 border border-red-200' : 'bg-cyan-100 text-cyan-800 border border-cyan-200'
                            }`}>
                              {b.gameName} ({getGameCategoryLabel(b, bookings)})
                            </span>

                            {isPending ? (
                              <button
                                onClick={(e) => { e.stopPropagation(); onEditBooking(b); }}
                                className="inline-flex items-center gap-1 text-xs font-black text-amber-900 bg-amber-200 px-2 py-0.5 rounded border border-amber-400 hover:bg-amber-300 cursor-pointer shrink-0 shadow-sm"
                                title="Click to complete payment"
                              >
                                <Clock3 className="w-3 h-3 text-amber-700" />
                                PENDING
                              </button>
                            ) : (
                              <span className="text-xs sm:text-sm font-mono font-black text-emerald-700 shrink-0">
                                ₹{Number(b.totalAmount).toLocaleString()}
                              </span>
                            )}
                          </div>

                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                                {b.customerName}
                              </span>
                              {showCustAdvBadge && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-black border whitespace-nowrap ${
                                  custTotals.remainingLeftToCollect > 0
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                }`}>
                                  Adv: ₹{custTotals.totalAdvancePaid.toLocaleString()} • Left: ₹{custTotals.remainingLeftToCollect.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-600 font-mono font-medium mt-0.5">
                              {b.phone}
                            </div>
                          </div>

                          {isAdvance && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isPending ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditBooking(b);
                                  }}
                                  className="text-left inline-flex flex-col gap-0.5 text-[10px] sm:text-[11px] font-mono font-extrabold px-2.5 py-1 rounded-lg border bg-amber-200/80 hover:bg-amber-200 text-amber-950 border-amber-400 transition-colors cursor-pointer"
                                  title="Click to collect remaining balance"
                                >
                                  <span>
                                    PENDING • ADV ₹{advanceAmt.toLocaleString()} ({advSummary})
                                  </span>
                                  <span className="text-[10px] font-bold text-amber-900">
                                    Bal Due: ₹{balanceDue.toLocaleString()} • Click PENDING to settle
                                  </span>
                                </button>
                              ) : (
                                <div className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-lg border bg-emerald-100 text-emerald-950 border-emerald-300">
                                  <span>
                                    ADVANCE: ₹{advanceAmt.toLocaleString()} Paid ({advSummary}) • Bal: ₹{balanceDue.toLocaleString()}
                                  </span>
                                </div>
                              )}
                              {b.advanceProofImage && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewProofBooking(b);
                                  }}
                                  className="inline-flex items-center gap-1 text-[10px] font-mono font-black px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-colors"
                                  title="View advance payment screenshot"
                                >
                                  <span>📷 Proof</span>
                                </button>
                              )}
                            </div>
                          )}

                          {b.offerId && b.offerId !== 'none' && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <div className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-mono font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                                <Tag className="w-2.5 h-2.5" />
                                {b.offerName}
                              </div>
                              {b.referencePerson && (
                                <div className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-mono font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300">
                                  <ShieldCheck className="w-2.5 h-2.5 text-emerald-600" />
                                  Ref: {b.referencePerson}
                                </div>
                              )}
                              {b.referencePerson === 'Khaja Sir' && (
                                <div className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-mono font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                                  <Camera className="w-2.5 h-2.5 text-amber-700" />
                                  Attach screenshot
                                </div>
                              )}
                            </div>
                          )}

                          <div className="flex items-center justify-between text-xs text-slate-700 pt-2.5 border-t border-slate-200">
                            <span className="flex items-center gap-1 font-mono font-bold">
                              <Users className="w-3.5 h-3.5 text-cyan-600" />
                              {b.paxCount} Players
                            </span>

                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={(e) => { e.stopPropagation(); onEditBooking(b); }}
                                className="p-1.5 rounded-lg bg-white text-amber-700 hover:text-amber-800 hover:bg-amber-50 border border-slate-200 shadow-sm"
                                title="Edit Game Entry"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); onSelectBooking(b); }}
                                className="p-1.5 rounded-lg bg-white text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border border-slate-200 shadow-sm"
                                title="View Receipt"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); onDeleteBooking(b.id); }}
                                className="p-1.5 rounded-lg bg-white text-red-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 shadow-sm"
                                title="Delete Game Entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>

      </div>

      {/* Advance Payment Proof Preview Modal */}
      {previewProofBooking && previewProofBooking.advanceProofImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewProofBooking(null);
          }}
        >
          <div className="max-w-2xl w-full bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="text-xs sm:text-sm font-bold">
                Advance Payment Proof — {previewProofBooking.customerName} (₹{(Number(previewProofBooking.advanceAmount) || 0).toLocaleString()} via {previewProofBooking.advanceMethod}
                {previewProofBooking.advanceUtrLast4 ? ` • ****${previewProofBooking.advanceUtrLast4}` : ''})
              </div>
              <button
                type="button"
                onClick={() => setPreviewProofBooking(null)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
                aria-label="Close proof preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewProofBooking.advanceProofImage}
              alt="Advance payment screenshot"
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-950"
            />
          </div>
        </div>
      )}

    </div>
  );
};
