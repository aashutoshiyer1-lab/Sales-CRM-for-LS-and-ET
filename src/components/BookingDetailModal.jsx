import React, { useState, useEffect } from 'react';
import { VENUES } from '../config/venueData';
import {
  getBookingAdvancePaymentsMap,
  formatAdvanceMethodSummary,
  getCustomerDateTotals,
  isSameCustomerOnDate
} from '../utils/advanceCarryForward';
import { generateWhatsAppBookingConfirmation } from '../utils/whatsappBookingMessage';
import { 
  X, 
  User, 
  Phone, 
  Mail, 
  Receipt, 
  Trash2, 
  Lock, 
  Gamepad2, 
  Tag, 
  ShieldCheck, 
  Camera,
  MessageCircle,
  Calendar,
  CreditCard,
  CheckCircle2,
  Clock3,
  ZoomIn,
  Copy,
  Check,
  Globe
} from 'lucide-react';

export const BookingDetailModal = ({ 
  booking, 
  bookings = [],
  onClose, 
  onDeleteBooking 
}) => {
  const [showProofLightbox, setShowProofLightbox] = useState(false);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [includePremium, setIncludePremium] = useState(false);
  const [copiedWaMsg, setCopiedWaMsg] = useState(false);

  useEffect(() => {
    setShowProofLightbox(false);
    setShowWhatsAppModal(false);
    setIncludePremium(false);
    setCopiedWaMsg(false);
  }, [booking?.id]);

  useEffect(() => {
    if (!showProofLightbox && !showWhatsAppModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowProofLightbox(false);
        setShowWhatsAppModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showProofLightbox, showWhatsAppModal]);

  if (!booking) return null;

  const safeNum = (val) => {
    const n = Number(val);
    return Number.isFinite(n) ? n : 0;
  };

  const isEscape = booking.venue === VENUES.ESCAPE_TIME;
  const isAdvance = Boolean(booking.isAdvanceBooking && safeNum(booking.advanceAmount) > 0);
  const totalAmount = Math.max(0, safeNum(booking.totalAmount) || safeNum(booking.baseTotal));
  const advanceAmount = isAdvance ? Math.max(0, safeNum(booking.advanceAmount)) : 0;
  const gameDayCollected = Object.values(booking.payments || {}).reduce(
    (sum, val) => sum + Math.max(0, safeNum(val)),
    0
  );
  const balanceDueTotal = Math.max(0, totalAmount - advanceAmount);
  const remainingBalanceDue = Math.max(0, totalAmount - advanceAmount - gameDayCollected);
  const advancePaymentsMap = getBookingAdvancePaymentsMap(booking);
  const advanceMethodSummary = isAdvance ? formatAdvanceMethodSummary(booking) : '';
  const customerTotals = getCustomerDateTotals(bookings, booking);
  const showCustomerAdvBadge = customerTotals.totalAdvancePaid > 0;

  const handleDelete = () => {
    if (window.confirm(`Are you sure you want to delete the booking for ${booking.customerName}?`)) {
      onDeleteBooking(booking.id);
      onClose();
    }
  };

  const relatedBookings = Array.isArray(bookings) && bookings.length > 0
    ? bookings.filter((b) => isSameCustomerOnDate(b, booking))
    : [booking];
  const hasLaserInGroup = relatedBookings.some((b) => b.venue === VENUES.LASER_SHOOTER);
  const isBirthdayGroup = relatedBookings.some((b) => b.offerId === 'birthday_package');
  const generatedWaMessage = generateWhatsAppBookingConfirmation(booking, bookings, {
    includePremium,
  });

  const handleOpenWhatsAppModal = () => {
    if (!booking.phone) {
      alert('No phone number recorded for this customer.');
      return;
    }
    setShowWhatsAppModal(true);
  };

  const handleLaunchWhatsApp = (mode) => {
    if (!booking.phone) {
      alert('No phone number recorded for this customer.');
      return;
    }
    const cleanPhone = booking.phone.replace(/\D/g, '');
    const phoneWithCountry = cleanPhone.startsWith('91') && cleanPhone.length > 10 ? cleanPhone : `91${cleanPhone.slice(-10)}`;
    const url = mode === 'web'
      ? `https://web.whatsapp.com/send?phone=${phoneWithCountry}&text=${encodeURIComponent(generatedWaMessage)}`
      : `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(generatedWaMessage)}`;
    window.open(url, '_blank');
  };

  const handleCopyWaMessage = () => {
    try {
      navigator.clipboard?.writeText(generatedWaMessage)?.catch(() => {});
    } catch (_) {}
    setCopiedWaMsg(true);
    setTimeout(() => setCopiedWaMsg(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-md">
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl relative space-y-3.5 sm:space-y-4 max-h-[94vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className={`p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border ${
              isEscape ? 'bg-red-50 text-red-600 border-red-200 shadow-sm' : 'bg-cyan-50 text-cyan-600 border-cyan-200 shadow-sm'
            }`}>
              {isEscape ? <Lock className="w-5 h-5" /> : <Gamepad2 className="w-5 h-5" />}
            </div>
            <div>
              <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-black ${
                isEscape ? 'bg-red-100 text-red-800' : 'bg-cyan-100 text-cyan-800'
              }`}>
                {booking.venue}
              </span>
              <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                {booking.gameName}
              </h3>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Customer & Slot Details */}
        <div className="space-y-3 text-xs">
          
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap text-slate-700">
              <span className="flex items-center gap-2 font-bold">
                <User className="w-4 h-4 text-cyan-600" />
                Customer:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <span className="font-extrabold text-slate-900 text-sm">{booking.customerName}</span>
                {showCustomerAdvBadge && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black border ${
                    customerTotals.remainingLeftToCollect > 0
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                  }`}>
                    Total Adv: ₹{customerTotals.totalAdvancePaid.toLocaleString()} • Left: ₹{customerTotals.remainingLeftToCollect.toLocaleString()}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between text-slate-700">
              <span className="flex items-center gap-2 font-bold">
                <Phone className="w-4 h-4 text-emerald-600" />
                Phone:
              </span>
              <span className="font-mono text-slate-900 font-bold">{booking.phone}</span>
            </div>
            {booking.email && (
              <div className="flex items-center justify-between text-slate-700">
                <span className="flex items-center gap-2 font-bold">
                  <Mail className="w-4 h-4 text-amber-600" />
                  Email:
                </span>
                <span className="font-mono text-slate-800 font-medium">{booking.email}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500 font-bold uppercase">Date</div>
              <div className="font-mono font-bold text-slate-900 text-xs mt-0.5">{booking.date}</div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500 font-bold uppercase">Time Slot</div>
              <div className="font-mono font-black text-slate-950 text-xs mt-0.5">{booking.timeSlot}</div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500 font-bold uppercase">Players</div>
              <div className="font-mono font-bold text-amber-700 text-xs mt-0.5">{booking.paxCount} pax</div>
            </div>
          </div>

          {/* Discount & Reference Info */}
          {booking.offerId && booking.offerId !== 'none' && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-1 font-mono text-[11px]">
              <div className="flex items-center justify-between text-amber-900 font-bold">
                <span className="flex items-center gap-1">
                  <Tag className="w-3.5 h-3.5 text-amber-600" /> Offer:
                </span>
                <span>{booking.offerName}</span>
              </div>
              {booking.referencePerson && (
                <div className="flex items-center justify-between text-emerald-800 font-bold">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Approval Ref:
                  </span>
                  <span>{booking.referencePerson}</span>
                </div>
              )}
            </div>
          )}

          {/* Advance Confirmed / Pending Banner & Proof */}
          {isAdvance && (
            <div className={`p-3.5 rounded-2xl border-2 space-y-2.5 shadow-sm ${
              booking.status === 'Pending'
                ? 'bg-gradient-to-br from-amber-50 via-orange-50/50 to-white border-amber-400'
                : 'bg-gradient-to-br from-emerald-50 via-teal-50/40 to-white border-emerald-400'
            }`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                {booking.status === 'Pending' ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-950 bg-amber-200/80 px-2.5 py-1 rounded-full border border-amber-400">
                    <Clock3 className="w-3.5 h-3.5 text-amber-800" />
                    PENDING • ADVANCE PAID (Balance Due)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 bg-emerald-100 px-2.5 py-1 rounded-full border border-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    ADVANCE SETTLED • CONFIRMED
                  </span>
                )}
                {remainingBalanceDue > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-black text-amber-900 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                    <Clock3 className="w-3 h-3 text-amber-700" />
                    Bal Due: ₹{remainingBalanceDue.toLocaleString()}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-black text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
                    ✓ Fully Settled
                  </span>
                )}
              </div>

              {booking.status === 'Pending' && (
                <div className="px-2.5 py-1.5 rounded-xl bg-amber-100/90 border border-amber-300 text-[11px] font-bold text-amber-950">
                  ₹{advanceAmount.toLocaleString()} Paid • ₹{remainingBalanceDue.toLocaleString()} Remaining — Not included in Confirmed Sales until settled
                </div>
              )}

              <div className={`bg-white/90 rounded-xl p-2.5 border space-y-1.5 text-[11px] ${
                booking.status === 'Pending' ? 'border-amber-200' : 'border-emerald-200'
              }`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-600 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                    Advance Paid:
                  </span>
                  <span className="font-mono font-black text-emerald-800 text-xs">
                    ₹{advanceAmount.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-700 font-mono">
                  <span className="flex items-center gap-1 font-sans font-semibold text-slate-500">
                    <Calendar className="w-3 h-3 text-slate-400" />
                    Paid On &amp; Method:
                  </span>
                  <span className="font-bold text-slate-900 text-right">
                    {booking.advanceDate || '—'} via {advanceMethodSummary}
                  </span>
                </div>
                {Object.values(advancePaymentsMap).filter(v => v > 0).length > 1 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5 font-mono text-[10px]">
                    {Object.entries(advancePaymentsMap)
                      .filter(([, amt]) => amt > 0)
                      .map(([method, amt]) => (
                        <span
                          key={method}
                          className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold"
                        >
                          {method === 'UPI-New Pay' ? 'UPI' : method}: ₹{amt.toLocaleString()}
                          {method === 'Card' && booking.advanceCardUtrLast4 ? ` (****${booking.advanceCardUtrLast4})` : ''}
                          {method === 'UPI-New Pay' && booking.advanceUpiUtrLast4 ? ` (****${booking.advanceUpiUtrLast4})` : ''}
                        </span>
                      ))}
                  </div>
                )}
                <div className="pt-1 border-t border-slate-200 flex items-center justify-between gap-2 font-mono">
                  <span className="font-sans font-semibold text-slate-600">Game-Day Balance:</span>
                  <span className="font-bold text-slate-900">
                    Collected ₹{gameDayCollected.toLocaleString()} / ₹{balanceDueTotal.toLocaleString()}
                    {remainingBalanceDue > 0 && (
                      <span className="text-amber-700 ml-1.5">(Due: ₹{remainingBalanceDue.toLocaleString()})</span>
                    )}
                  </span>
                </div>
              </div>

              {booking.advanceProofImage && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-extrabold text-slate-700 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-emerald-600" />
                      Advance Payment Screenshot
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowProofLightbox(true)}
                      className="inline-flex items-center gap-1 text-[10px] font-black text-cyan-700 hover:text-cyan-900 underline"
                    >
                      <ZoomIn className="w-3 h-3" />
                      Click to Zoom
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowProofLightbox(true)}
                    className="w-full rounded-xl overflow-hidden border border-emerald-300 bg-slate-950 group relative block"
                    title="Inspect UTR / Payment Screenshot"
                  >
                    <img
                      src={booking.advanceProofImage}
                      alt="Advance payment screenshot"
                      className="w-full max-h-40 object-contain mx-auto group-hover:opacity-90 transition-opacity"
                    />
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-slate-900/85 text-white text-[10px] font-bold flex items-center gap-1 border border-slate-700">
                      <ZoomIn className="w-3 h-3" />
                      View Full
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Payment Split Breakdown */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-emerald-600" />
                {isAdvance ? 'Total Bill Amount' : 'Total Paid Amount'}
              </span>
              <span className="text-base font-black text-emerald-700 font-mono">
                ₹{totalAmount.toLocaleString()}
              </span>
            </div>

            <div className="text-[11px] font-bold text-slate-500">
              {isAdvance ? 'Game-Day Balance Split Breakdown:' : 'Split Breakdown:'}
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono">
              {Object.entries(booking.payments || {}).map(([method, amt]) => {
                const cleanAmt = Math.max(0, safeNum(amt));
                return (
                  <div 
                    key={method} 
                    className={`p-2 rounded-xl border flex items-center justify-between text-[11px] ${
                      cleanAmt > 0 ? 'bg-white border-slate-300 text-slate-900 font-bold shadow-sm' : 'bg-slate-100/50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <span className="truncate">{method}</span>
                    <span className="font-bold text-emerald-700">₹{cleanAmt.toLocaleString()}</span>
                  </div>
                );
              })}
            </div>

            {booking.referencePerson === 'Khaja Sir' && (
              <div className="pt-1 flex items-center gap-1.5 text-xs font-black text-amber-950 bg-amber-100 p-2.5 rounded-xl border border-amber-300">
                <Camera className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Attach Khaja Sir approval screenshot in closing</span>
              </div>
            )}

            {booking.payments && (
              (Number(booking.payments['Prepaid by District']) > 0) ||
              (Number(booking.payments['Razorpay (Website Bookings)']) > 0) ||
              (Number(booking.payments['Razorpay( website bookings)']) > 0) ||
              (Number(booking.payments['Razorpay']) > 0) ||
              (Number(booking.payments['Activity Kids']) > 0) ||
              (Number(booking.payments['Activity kids']) > 0)
            ) && (
              <div className="pt-1 flex items-center gap-1.5 text-xs font-black text-purple-950 bg-purple-100 p-2.5 rounded-xl border border-purple-300">
                <Camera className="w-4 h-4 text-purple-700 shrink-0" />
                <span>Attach booking / payment screenshots in closing</span>
              </div>
            )}
          </div>

        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={handleDelete}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>

            <button
              onClick={handleOpenWhatsAppModal}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm shadow-emerald-500/20 transition-all active:scale-95"
              title="Preview and send WhatsApp booking confirmation"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
          </div>
          
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-all"
          >
            Close
          </button>
        </div>

      </div>

      {/* WhatsApp Booking Confirmation Generator Modal */}
      {showWhatsAppModal && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowWhatsAppModal(false);
          }}
        >
          <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl max-w-lg w-full p-4 sm:p-5 space-y-3 shadow-2xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-700">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-emerald-400 flex items-center gap-2">
                  <MessageCircle className="w-4 h-4" />
                  Booking Confirmation Preview
                </h3>
                <p className="text-[11px] text-slate-400">
                  Auto-populated for {booking.customerName} ({relatedBookings.length} {relatedBookings.length === 1 ? 'game' : 'games'} on {booking.date})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWhatsAppModal(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {hasLaserInGroup && !isBirthdayGroup && (
              <label className="flex items-center gap-2 text-xs font-bold text-slate-200 bg-slate-800/80 border border-slate-700 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePremium}
                  onChange={(e) => setIncludePremium(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-500"
                />
                <span>Include Premium Benefits (Bonus 20% Laser minutes + DSLR photoshoot)</span>
              </label>
            )}

            <pre className="flex-1 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-100 bg-slate-950 border border-emerald-500/30 rounded-xl p-3.5 max-h-[55vh]">
              {generatedWaMessage}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyWaMessage}
                className="flex-1 min-w-[120px] flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-400 hover:bg-emerald-300 text-slate-950 transition-all"
              >
                {copiedWaMsg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWaMsg ? 'Copied!' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleLaunchWhatsApp('app')}
                className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white transition-all"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp App</span>
              </button>
              <button
                type="button"
                onClick={() => handleLaunchWhatsApp('web')}
                className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-extrabold bg-teal-700 hover:bg-teal-600 text-white transition-all"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>WhatsApp Web</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Advance Payment Proof Lightbox */}
      {showProofLightbox && booking.advanceProofImage && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowProofLightbox(false);
          }}
        >
          <div className="relative max-w-3xl w-full bg-slate-900 border border-slate-700 rounded-2xl p-3 sm:p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="text-xs sm:text-sm font-bold">
                Advance Payment Proof — {booking.customerName} (₹{advanceAmount.toLocaleString()} via {booking.advanceMethod}
                {booking.advanceUtrLast4 ? ` • ****${booking.advanceUtrLast4}` : ''})
              </div>
              <button
                type="button"
                onClick={() => setShowProofLightbox(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
                aria-label="Close proof preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={booking.advanceProofImage}
              alt="Advance payment screenshot full size"
              className="w-full max-h-[78vh] object-contain rounded-xl bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
};
