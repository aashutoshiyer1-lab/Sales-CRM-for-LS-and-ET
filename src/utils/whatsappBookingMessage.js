import { VENUES } from '../config/venueData.js';
import {
  isSameCustomerOnDate,
  formatAdvanceMethodSummary,
  getBookingAdvancePaymentsMap,
  getBookingPaymentsSum,
} from './advanceCarryForward.js';

const DIRECTIONS_LINK =
  'https://maps.google.com/?cid=517508223214424167&g_mp=Cidnb29nbGUubWFwcy5wbGFjZXMudjEuUGxhY2VzLlNlYXJjaFRleHQ';
const ESCAPE_MISSIONS_LINK =
  'https://docs.google.com/document/d/1pa_oXM8xdIrsYBEhju_DZ9KMW7sGaOfLe39Th7xKtKM/edit?usp=drivesdk';
const SUPPORT_PHONE = '7702113131';

const formatDateDDMMYYYY = (dateStr) => {
  if (!dateStr) return '';
  const parts = String(dateStr).trim().split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
};

const getDayName = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { weekday: 'long' });
};

const parseTimeSlotToMinutes = (slot) => {
  if (!slot) return 0;
  const s = String(slot).trim().toUpperCase();
  const match = s.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/);
  if (!match) return 0;
  let hh = parseInt(match[1], 10);
  const mm = parseInt(match[2], 10);
  const ap = match[3];
  if (ap === 'PM' && hh < 12) hh += 12;
  if (ap === 'AM' && hh === 12) hh = 0;
  return hh * 60 + mm;
};

const formatTimeSlot12Hour = (slot) => {
  if (!slot) return '';
  return String(slot).replace(/\b(\d{1,2}):(\d{2})(?:\s*(AM|PM))?\b/gi, (_, hStr, mStr, apRaw) => {
    let hh = parseInt(hStr, 10);
    if (!Number.isFinite(hh)) return `${hStr}:${mStr}`;
    let ap = apRaw ? apRaw.toUpperCase() : '';
    if (!ap) {
      ap = hh >= 12 ? 'PM' : 'AM';
      hh = hh % 12 || 12;
    } else {
      hh = hh % 12 || 12;
    }
    return `${hh}:${mStr} ${ap}`;
  });
};

const getEscapeDurationMinutes = (gameName = '') => {
  const g = gameName.toLowerCase();
  if (g.includes('spy') || g.includes('elevator') || g.includes('bunker') || g.includes('world war')) return 30;
  if (g.includes('sherlock')) return 75;
  return 60;
};

const getLaserDurationMinutes = (booking = {}) => {
  const text = `${booking.gameName || ''} ${booking.duration || ''}`;
  const m = text.match(/(\d{2})/);
  if (m) return parseInt(m[1], 10);
  return 20;
};

const safeNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Generates a rich, scenario-aware WhatsApp booking confirmation message
 * matching the Professional Booking Confirmation Generator template,
 * with estimated total, advance payment breakdown, and group-size disclaimer.
 */
export function generateWhatsAppBookingConfirmation(primaryBooking, allBookings = [], options = {}) {
  if (!primaryBooking) return '';

  const related = (Array.isArray(allBookings) && allBookings.length > 0
    ? allBookings.filter((b) => isSameCustomerOnDate(b, primaryBooking))
    : [primaryBooking]
  ).sort((a, b) => parseTimeSlotToMinutes(a.timeSlot) - parseTimeSlotToMinutes(b.timeSlot));

  const groupBookings = related.length > 0 ? related : [primaryBooking];

  const laserGames = groupBookings.filter((b) => b.venue === VENUES.LASER_SHOOTER);
  const escapeGames = groupBookings.filter((b) => b.venue === VENUES.ESCAPE_TIME);
  const hasLaser = laserGames.length > 0;
  const hasEscape = escapeGames.length > 0;
  const isBoth = hasLaser && hasEscape;

  const isBirthday = options.packageType === 'Birthday' || groupBookings.some((b) => b.offerId === 'birthday_package');
  const isCorporate = options.packageType === 'Corporate' || groupBookings.some((b) => b.offerId === 'corporate_package');
  const includePremium = Boolean(options.includePremium && hasLaser && !isBirthday);

  const formattedDate = formatDateDDMMYYYY(primaryBooking.date);
  const dayName = getDayName(primaryBooking.date);
  const customerName = (primaryBooking.customerName || 'Champion').trim();

  // Compute combined estimated bill, advance paid, game-day paid, and remaining balance
  const totalEstimatedBill = groupBookings.reduce(
    (sum, b) => sum + Math.max(0, safeNum(b.totalAmount) || safeNum(b.baseTotal)),
    0
  );
  const totalAdvancePaid = groupBookings.reduce((sum, b) => {
    if (!b.isAdvanceBooking) return sum;
    return sum + Math.max(0, safeNum(b.advanceAmount));
  }, 0);
  const totalGameDayPaid = groupBookings.reduce((sum, b) => sum + getBookingPaymentsSum(b.payments), 0);
  const estimatedBalance = Math.max(0, totalEstimatedBill - totalAdvancePaid - totalGameDayPaid);

  const advanceDates = Array.from(
    new Set(
      groupBookings
        .filter((b) => b.isAdvanceBooking && safeNum(b.advanceAmount) > 0 && b.advanceDate)
        .map((b) => formatDateDDMMYYYY(b.advanceDate))
    )
  );

  // Merge advance method totals & UTRs cleanly for the group
  const combinedAdvMap = { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
  const cardUtrs = new Set();
  const upiUtrs = new Set();
  groupBookings.forEach((b) => {
    if (!b.isAdvanceBooking || safeNum(b.advanceAmount) <= 0) return;
    const m = getBookingAdvancePaymentsMap(b);
    combinedAdvMap.Cash += m.Cash || 0;
    combinedAdvMap.Card += m.Card || 0;
    combinedAdvMap['UPI-New Pay'] += m['UPI-New Pay'] || 0;
    if (b.advanceCardUtrLast4) cardUtrs.add(String(b.advanceCardUtrLast4).trim());
    if (b.advanceUpiUtrLast4) upiUtrs.add(String(b.advanceUpiUtrLast4).trim());
    if (!b.advanceCardUtrLast4 && !b.advanceUpiUtrLast4 && b.advanceUtrLast4) {
      if ((m.Card || 0) > 0) cardUtrs.add(String(b.advanceUtrLast4).trim());
      else upiUtrs.add(String(b.advanceUtrLast4).trim());
    }
  });
  const advMethodParts = [];
  if (combinedAdvMap.Cash > 0) advMethodParts.push(`Cash ₹${combinedAdvMap.Cash.toLocaleString()}`);
  if (combinedAdvMap.Card > 0) advMethodParts.push(`Card ₹${combinedAdvMap.Card.toLocaleString()}${cardUtrs.size > 0 ? ` (****${Array.from(cardUtrs).join(', ****')})` : ''}`);
  if (combinedAdvMap['UPI-New Pay'] > 0) advMethodParts.push(`UPI ₹${combinedAdvMap['UPI-New Pay'].toLocaleString()}${upiUtrs.size > 0 ? ` (****${Array.from(upiUtrs).join(', ****')})` : ''}`);
  const combinedAdvSummary = advMethodParts.length > 0
    ? advMethodParts.join(' + ')
    : formatAdvanceMethodSummary(primaryBooking);

  // Discount highlight
  const discountOffer = groupBookings.find(
    (b) => b.offerId && !['none', 'birthday_package', 'corporate_package', 'staff_game', 'complimentary'].includes(b.offerId)
  );
  const totalDiscountAmt = groupBookings.reduce((s, b) => s + Math.max(0, safeNum(b.discountAmount)), 0);

  let discountBlock = '';
  if (discountOffer && totalDiscountAmt > 0) {
    discountBlock =
      `🎁 *EXCLUSIVE SAVINGS UNLOCKED!*\n` +
      `✨ Offer Applied: ${discountOffer.offerName || 'Special Discount'} (Saving approx. ₹${totalDiscountAmt.toLocaleString()}/-)\n\n`;
  }

  // Premium / Corporate benefits block
  let packageBlock = '';
  if (includePremium && !isBirthday) {
    const sampleDur = laserGames.length > 0 ? getLaserDurationMinutes(laserGames[0]) : 20;
    const extraMins = Math.round(sampleDur * 0.2);
    if (isCorporate) {
      packageBlock =
        `🏢 *EXECUTIVE CORPORATE PACKAGE ACTIVATED!*\n` +
        `• ⏰ Priority access with no waiting\n` +
        `• 📺 Private TV facility for presentations and team bonding\n` +
        `• ⚡ Extended ${extraMins} bonus minutes for Laser Shooter\n` +
        `• 📸 Professional team photography session included\n\n`;
    } else {
      packageBlock =
        `🌟 *PREMIUM EXPERIENCE ACTIVATED!*\n` +
        `• ⏰ Priority access with minimal waiting time\n` +
        `• 📸 Complimentary DSLR photoshoot included\n` +
        `• ⏱️ Bonus ${extraMins} minutes of extended Laser Shooter gameplay\n\n`;
    }
  }

  // Payment & Estimate block (REQUIRED on every confirmation)
  let paymentBlock = `💰 *ESTIMATED PAYMENT SUMMARY*\n`;
  paymentBlock += `Estimated Total: *₹${totalEstimatedBill.toLocaleString()}/-* (based on booked group size)\n`;
  if (totalAdvancePaid > 0) {
    paymentBlock += `Advance Paid${advanceDates.length > 0 ? ` (${advanceDates.join(', ')})` : ''}: *₹${totalAdvancePaid.toLocaleString()}/-* via ${combinedAdvSummary}\n`;
    if (totalGameDayPaid > 0) {
      paymentBlock += `Game-Day Amount Paid: ₹${totalGameDayPaid.toLocaleString()}/-\n`;
    }
    if (estimatedBalance > 0) {
      paymentBlock += `Estimated Balance to Pay: *₹${estimatedBalance.toLocaleString()}/-*\n`;
    } else {
      paymentBlock += `Status: *Full Balance Settled*\n`;
    }
  } else if (totalGameDayPaid > 0 && estimatedBalance === 0) {
    paymentBlock += `Status: *Paid in Full (₹${totalGameDayPaid.toLocaleString()}/-)*\n`;
  }
  paymentBlock += `Note: This is an estimated amount for the booked group size. If the group size changes, the final amount will differ accordingly.\n\n`;

  // Game detail formatter
  const formatGameCard = (b, idx, showOrderLabel) => {
    const isLS = b.venue === VENUES.LASER_SHOOTER;
    const pax = safeNum(b.paxCount);
    const paxLabel = isLS
      ? `${pax} ${pax === 1 ? 'warrior' : 'warriors'}`
      : `${pax} ${pax === 1 ? 'mastermind' : 'masterminds'}`;
    let orderLabel = '';
    if (showOrderLabel) {
      if (idx === 0) orderLabel = `🥇 *FIRST UP:* ${isLS ? 'LaserShooter' : b.gameName}\n`;
      else if (idx === 1) orderLabel = `🥈 *FOLLOWED BY:* ${isLS ? 'LaserShooter' : b.gameName}\n`;
      else orderLabel = `🥉 *NEXT:* ${isLS ? 'LaserShooter' : b.gameName}\n`;
    }

    if (isLS) {
      const baseDur = getLaserDurationMinutes(b);
      const extra = includePremium ? Math.round(baseDur * 0.2) : 0;
      return (
        `${orderLabel}🎯 *YOUR LASERSHOOTER BATTLEFIELD AWAITS:*\n` +
        `⚡ Action Duration: ${baseDur + extra} minutes\n` +
        `🕐 Battle Time: ${formatTimeSlot12Hour(b.timeSlot)}\n` +
        `👥 Squad Size: ${paxLabel}\n` +
        `🏆 Get ready for ultimate laser combat!\n\n`
      );
    }

    const dur = getEscapeDurationMinutes(b.gameName);
    return (
      `${orderLabel}🚪 *YOUR ESCAPETIME MYSTERY CHAMBER:*\n` +
      `🔍 Selected Mission: "${b.gameName}"\n` +
      `🕐 Mission Briefing: ${formatTimeSlot12Hour(b.timeSlot)}\n` +
      `🧠 Elite Team: ${paxLabel}\n` +
      `⚡ ${dur} minutes to escape!\n\n`
    );
  };

  // Birthday Package Template
  if (isBirthday) {
    let msg =
      `🎉 *You're Invited!* 🎉\n\n` +
      `Hi *${customerName}*, get ready for an action packed birthday celebration!\n\n` +
      (hasEscape ? `🧩 Crack the puzzles in an Escape Room\n` : '') +
      (hasLaser ? `🔫 Battle it out in an epic Laser Tag match\n` : '') +
      `🎂 Celebrate the birthday with cake and fun!\n\n` +
      discountBlock +
      `📍 Location: LaserShooter EscapeTime Begumpet\n` +
      `🔗 Directions: ${DIRECTIONS_LINK}\n` +
      `📅 Date: ${formattedDate}${dayName ? ` (${dayName})` : ''}\n` +
      `⏰ Arrival: Please arrive 15 minutes early\n\n` +
      `🎂 *Birthday Special Experience*\n` +
      `• ⏰ No waiting charges, jump straight into action\n` +
      `• 📸 Complimentary DSLR photoshoot to capture epic moments\n` +
      `• ⚡ Bonus 20% extra gameplay time\n` +
      `• 🎂 Cake cutting ceremony space available (please bring your cake and inform us prior)\n\n`;

    groupBookings.forEach((b, idx) => {
      if (b.venue === VENUES.LASER_SHOOTER) {
        const dur = getLaserDurationMinutes(b);
        msg +=
          `🔫 *LaserShooter Combat Experience*\n` +
          `⚡ Combat Duration: ${dur} minutes\n` +
          `🕐 Battle Time: ${formatTimeSlot12Hour(b.timeSlot)}\n` +
          `👥 Team: ${b.paxCount} ${safeNum(b.paxCount) === 1 ? 'warrior' : 'warriors'}\n\n`;
      } else {
        msg +=
          `🧩 *EscapeTime Mystery Challenge*\n` +
          `🚪 Mission Theme: ${b.gameName}\n` +
          `🔗 Choose your mission: ${ESCAPE_MISSIONS_LINK}\n` +
          `🕐 Briefing Time: ${formatTimeSlot12Hour(b.timeSlot)}\n` +
          `👥 Team: ${b.paxCount} ${safeNum(b.paxCount) === 1 ? 'player' : 'players'}\n\n`;
      }
      if (idx > 0) msg += '';
    });

    msg +=
      paymentBlock +
      `📞 Questions or assistance: Call us at ${SUPPORT_PHONE}\n` +
      `🎉 We look forward to hosting an unforgettable birthday adventure!`;
    return msg;
  }

  // Standard / Corporate / Both / Multi-Game Template
  const statusTag = totalAdvancePaid > 0 && estimatedBalance > 0
    ? 'ADVANCE BOOKING RESERVED'
    : 'BOOKING CONFIRMED';

  let msg = `Hi *${customerName}*, *${statusTag}* for *${formattedDate}${dayName ? ` (${dayName})` : ''}*! 🎉\n\n`;

  if (isBoth) {
    msg +=
      `🌟 *ULTIMATE GAMING PACKAGE!*\n` +
      `🎯 LaserShooter + 🧩 EscapeTime = MAXIMUM THRILLS!\n` +
      `Complete adventure awaits!\n\n`;
  }

  msg += discountBlock;
  msg += packageBlock;

  const showOrder = groupBookings.length > 1;
  groupBookings.forEach((b, idx) => {
    msg += formatGameCard(b, idx, showOrder);
  });

  msg += paymentBlock;

  msg +=
    `📍 *ARRIVE 15 MINUTES EARLY* at LaserShooter EscapeTime Begumpet\n` +
    `🔗 Directions: ${DIRECTIONS_LINK}\n` +
    `📱 Questions or assistance? Call: ${SUPPORT_PHONE}\n` +
    `🚀 Epic adventure awaits!`;

  return msg;
}
