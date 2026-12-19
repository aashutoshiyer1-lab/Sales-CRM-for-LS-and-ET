import { normalizeDateString } from '../config/venueData.js';

export const ADVANCE_METHODS = ['Cash', 'Card', 'UPI-New Pay'];

export const normalizeCustomerName = (name) => {
  return String(name || '').trim().toUpperCase();
};

export const extractLast10Digits = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
};

export const normalizeAdvanceMethodKey = (method) => {
  const raw = String(method || '').trim().toLowerCase();
  if (raw === 'cash') return 'Cash';
  if (raw === 'card') return 'Card';
  if (raw.includes('upi')) return 'UPI-New Pay';
  return 'UPI-New Pay';
};

export const getBookingPaymentsSum = (booking) => {
  if (!booking || !booking.payments || typeof booking.payments !== 'object') return 0;
  return Object.values(booking.payments).reduce((sum, val) => sum + (Number(val) || 0), 0);
};

export const getBookingAdvancePaymentsMap = (booking) => {
  const empty = { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
  if (!booking) return empty;

  if (booking.advancePayments && typeof booking.advancePayments === 'object') {
    const cash = Math.max(0, Math.round(Number(booking.advancePayments.Cash) || 0));
    const card = Math.max(0, Math.round(Number(booking.advancePayments.Card) || 0));
    const upi = Math.max(
      0,
      Math.round(
        Number(
          booking.advancePayments['UPI-New Pay'] ??
            booking.advancePayments['UPI/New Pay'] ??
            booking.advancePayments.UPI
        ) || 0
      )
    );
    if (cash + card + upi > 0) {
      return { Cash: cash, Card: card, 'UPI-New Pay': upi };
    }
  }

  const fallbackAmt = booking.isAdvanceBooking ? Math.max(0, Math.round(Number(booking.advanceAmount) || 0)) : 0;
  if (fallbackAmt > 0) {
    const key = normalizeAdvanceMethodKey(booking.advanceMethod);
    return { ...empty, [key]: fallbackAmt };
  }

  return empty;
};

export const deriveAdvanceMethodLabel = (paymentsMap = {}) => {
  const active = ADVANCE_METHODS.filter((m) => (Number(paymentsMap[m]) || 0) > 0);
  if (active.length === 0) return null;
  if (active.length === 1) return active[0];
  return active.join(' + ');
};

export const formatAdvanceMethodSummary = (booking) => {
  if (!booking) return 'Advance';
  const map = getBookingAdvancePaymentsMap(booking);
  const active = ADVANCE_METHODS.filter((m) => map[m] > 0);

  const cardUtr = String(
    booking.advanceCardUtrLast4 ||
      (map.Card > 0 && map['UPI-New Pay'] === 0 ? booking.advanceUtrLast4 : '') ||
      ''
  ).trim();
  const upiUtr = String(
    booking.advanceUpiUtrLast4 ||
      (map['UPI-New Pay'] > 0 && map.Card === 0 ? booking.advanceUtrLast4 : '') ||
      ''
  ).trim();

  if (active.length === 0) {
    return booking.advanceMethod || 'Advance';
  }

  if (active.length === 1) {
    const m = active[0];
    if (m === 'Cash') return 'Cash';
    if (m === 'Card') return cardUtr ? `Card (****${cardUtr})` : 'Card';
    return upiUtr ? `UPI-New Pay (****${upiUtr})` : 'UPI-New Pay';
  }

  return active
    .map((m) => {
      if (m === 'Cash') return `Cash ₹${map.Cash.toLocaleString()}`;
      if (m === 'Card') return `Card ₹${map.Card.toLocaleString()}${cardUtr ? ` (****${cardUtr})` : ''}`;
      return `UPI ₹${map['UPI-New Pay'].toLocaleString()}${upiUtr ? ` (****${upiUtr})` : ''}`;
    })
    .join(' + ');
};

export const allocateAdvancePaymentsByRatio = (sourcePaymentsMap = {}, shareAmount = 0, sourceTotalAmount = null) => {
  const src = {
    Cash: Math.max(0, Math.round(Number(sourcePaymentsMap?.Cash) || 0)),
    Card: Math.max(0, Math.round(Number(sourcePaymentsMap?.Card) || 0)),
    'UPI-New Pay': Math.max(0, Math.round(Number(sourcePaymentsMap?.['UPI-New Pay']) || 0))
  };
  const srcSum = src.Cash + src.Card + src['UPI-New Pay'];
  const denom = Number(sourceTotalAmount) > 0 ? Number(sourceTotalAmount) : srcSum;
  const target = Math.max(0, Math.round(Number(shareAmount) || 0));

  if (target === 0 || denom <= 0 || srcSum <= 0) {
    return { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
  }

  const raw = {};
  const floors = {};
  let floorSum = 0;

  for (const m of ADVANCE_METHODS) {
    const exact = (src[m] * target) / denom;
    const fl = Math.min(src[m], Math.floor(exact));
    raw[m] = exact;
    floors[m] = fl;
    floorSum += fl;
  }

  let remainder = Math.max(0, target - floorSum);
  if (remainder > 0) {
    const ranked = [...ADVANCE_METHODS].sort((a, b) => {
      const fracDiff = (raw[b] - Math.floor(raw[b])) - (raw[a] - Math.floor(raw[a]));
      if (Math.abs(fracDiff) > 1e-9) return fracDiff;
      return src[b] - src[a];
    });

    for (const m of ranked) {
      if (remainder <= 0) break;
      if (floors[m] < src[m]) {
        floors[m] += 1;
        remainder -= 1;
      }
    }
  }

  return floors;
};

// Strict customer matching: BOTH Customer Name AND 10-digit Phone must match on the same game date
export const isSameCustomerOnDate = (a, b) => {
  if (!a || !b || a.status === 'Cancelled' || b.status === 'Cancelled') return false;
  const dateA = normalizeDateString(a.date);
  const dateB = normalizeDateString(b.date);
  if (!dateA || !dateB || dateA !== dateB) return false;

  const nameA = normalizeCustomerName(a.customerName);
  const nameB = normalizeCustomerName(b.customerName);
  if (!nameA || !nameB || nameA !== nameB) return false;

  const rawDigitsA = String(a.phone || '').replace(/\D/g, '');
  const rawDigitsB = String(b.phone || '').replace(/\D/g, '');
  return rawDigitsA.length >= 10 && rawDigitsB.length >= 10 && rawDigitsA.slice(-10) === rawDigitsB.slice(-10);
};

export const getCustomerDateTotals = (allBookings = [], targetBooking = {}) => {
  const emptyTotals = {
    gameCount: 0,
    totalBill: 0,
    totalAdvancePaid: 0,
    totalGameDayPaid: 0,
    remainingLeftToCollect: 0
  };

  if (!Array.isArray(allBookings) || !targetBooking || !targetBooking.date) {
    return emptyTotals;
  }

  const normalizedTarget = {
    ...targetBooking,
    status: 'Confirmed'
  };

  const hasName = normalizeCustomerName(normalizedTarget.customerName).length > 0;
  const hasPhone10 = String(normalizedTarget.phone || '').replace(/\D/g, '').length >= 10;
  if (!hasName || !hasPhone10) {
    return emptyTotals;
  }

  let gameCount = 0;
  let totalBill = 0;
  let totalAdvancePaid = 0;
  let totalGameDayPaid = 0;

  for (const b of allBookings) {
    if (!isSameCustomerOnDate(b, normalizedTarget)) continue;
    gameCount += 1;
    totalBill += Number(b.totalAmount) || 0;
    totalAdvancePaid += b.isAdvanceBooking ? (Number(b.advanceAmount) || 0) : 0;
    totalGameDayPaid += getBookingPaymentsSum(b);
  }

  return {
    gameCount,
    totalBill,
    totalAdvancePaid,
    totalGameDayPaid,
    remainingLeftToCollect: Math.max(0, totalBill - totalAdvancePaid - totalGameDayPaid)
  };
};

export const getCustomerDateAdvanceSummary = (allBookings = [], draftBooking = {}) => {
  const emptySummary = {
    siblings: [],
    siblingsAdvanceTotal: 0,
    siblingsAdvancePayments: { Cash: 0, Card: 0, 'UPI-New Pay': 0 },
    siblingsTotalBill: 0,
    siblingsUncoveredTotal: 0,
    totalUnusedOverflow: 0,
    donorMeta: null
  };

  if (!Array.isArray(allBookings) || !draftBooking || !draftBooking.date) {
    return emptySummary;
  }

  const normalizedDraft = {
    ...draftBooking,
    status: 'Confirmed'
  };

  const hasName = normalizeCustomerName(normalizedDraft.customerName).length > 0;
  const hasPhone10 = String(normalizedDraft.phone || '').replace(/\D/g, '').length >= 10;
  if (!hasName || !hasPhone10) {
    return emptySummary;
  }

  const siblings = [];
  let siblingsAdvanceTotal = 0;
  const siblingsAdvancePayments = { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
  let siblingsTotalBill = 0;
  let siblingsUncoveredTotal = 0;
  let totalUnusedOverflow = 0;
  let donorMeta = null;

  for (const b of allBookings) {
    if (!b || b.id === normalizedDraft.id) continue;
    if (!isSameCustomerOnDate(b, normalizedDraft)) continue;

    siblings.push(b);
    const totalBill = Number(b.totalAmount) || 0;
    const paymentsSum = getBookingPaymentsSum(b);
    const cap = Math.max(0, totalBill - paymentsSum);
    const adv = b.isAdvanceBooking ? (Number(b.advanceAmount) || 0) : 0;
    const advMap = b.isAdvanceBooking ? getBookingAdvancePaymentsMap(b) : { Cash: 0, Card: 0, 'UPI-New Pay': 0 };

    siblingsTotalBill += totalBill;
    siblingsUncoveredTotal += cap;
    siblingsAdvanceTotal += adv;
    siblingsAdvancePayments.Cash += advMap.Cash;
    siblingsAdvancePayments.Card += advMap.Card;
    siblingsAdvancePayments['UPI-New Pay'] += advMap['UPI-New Pay'];

    if (adv > cap) {
      totalUnusedOverflow += adv - cap;
    }

    if (adv > 0 && (!donorMeta || adv > cap)) {
      donorMeta = {
        advanceDate: b.advanceDate || null,
        advanceMethod: b.advanceMethod || null,
        advancePayments: advMap,
        advanceCardUtrLast4: b.advanceCardUtrLast4 || (advMap.Card > 0 && advMap['UPI-New Pay'] === 0 ? (b.advanceUtrLast4 || '') : ''),
        advanceUpiUtrLast4: b.advanceUpiUtrLast4 || (advMap['UPI-New Pay'] > 0 && advMap.Card === 0 ? (b.advanceUtrLast4 || '') : ''),
        advanceUtrLast4: b.advanceUtrLast4 || '',
        advanceProofImage: b.advanceProofImage || ''
      };
    }
  }

  return {
    siblings,
    siblingsAdvanceTotal,
    siblingsAdvancePayments,
    siblingsTotalBill,
    siblingsUncoveredTotal,
    totalUnusedOverflow,
    donorMeta
  };
};

export const getAvailableCarryForwardCredit = (allBookings = [], draftBooking = {}) => {
  const emptyResult = {
    amount: 0,
    advanceDate: null,
    advanceMethod: null,
    advanceUtrLast4: '',
    advanceCardUtrLast4: '',
    advanceUpiUtrLast4: '',
    advanceProofImage: '',
    sourceGames: []
  };

  const summary = getCustomerDateAdvanceSummary(allBookings, draftBooking);
  if (summary.totalUnusedOverflow <= 0) {
    return emptyResult;
  }

  let metaDonor = null;
  const sourceGames = [];

  for (const b of summary.siblings) {
    if (!b.isAdvanceBooking || !(Number(b.advanceAmount) > 0)) continue;
    const cap = Math.max(0, (Number(b.totalAmount) || 0) - getBookingPaymentsSum(b));
    const unusedOverflow = Math.max(0, (Number(b.advanceAmount) || 0) - cap);
    if (unusedOverflow > 0) {
      sourceGames.push(b.gameName || 'Booking');
      if (!metaDonor) metaDonor = b;
    }
  }

  if (!metaDonor) return emptyResult;

  return {
    amount: summary.totalUnusedOverflow,
    advanceDate: metaDonor.advanceDate || null,
    advanceMethod: formatAdvanceMethodSummary(metaDonor),
    advanceUtrLast4: metaDonor.advanceUtrLast4 || '',
    advanceCardUtrLast4: metaDonor.advanceCardUtrLast4 || '',
    advanceUpiUtrLast4: metaDonor.advanceUpiUtrLast4 || '',
    advanceProofImage: metaDonor.advanceProofImage || '',
    sourceGames
  };
};

const ADVANCE_FIELDS = [
  'isAdvanceBooking',
  'advanceNonRefundable',
  'advanceAmount',
  'advancePayments',
  'advanceDate',
  'advanceMethod',
  'advancePercentage',
  'advanceCardUtrLast4',
  'advanceUpiUtrLast4',
  'advanceUtrLast4',
  'advanceProofImage',
  'status'
];

const hasAdvanceStateChanged = (before, after) => {
  return ADVANCE_FIELDS.some((field) => {
    if (field === 'advancePayments') {
      const a = getBookingAdvancePaymentsMap(before);
      const b = getBookingAdvancePaymentsMap(after);
      return a.Cash !== b.Cash || a.Card !== b.Card || a['UPI-New Pay'] !== b['UPI-New Pay'];
    }
    return (before?.[field] ?? null) !== (after?.[field] ?? null);
  });
};

const resolveAdvanceBookingStatus = (item, forceRecompute = false) => {
  if (!item || item.status === 'Cancelled' || item.status === 'No Show') {
    return item?.status || 'Pending';
  }
  const isFree = item.offerId === 'complimentary' || item.offerId === 'staff_game';
  if (isFree) return 'Confirmed';
  if (!item.isAdvanceBooking && !forceRecompute) {
    return item.status || 'Confirmed';
  }
  const target = Number(item.totalAmount) || 0;
  const totalPaid = (Number(item.advanceAmount) || 0) + getBookingPaymentsSum(item);
  if (target === 0 && !item.isAdvanceBooking) {
    return item.status || 'Confirmed';
  }
  return target > 0 && totalPaid >= target ? 'Confirmed' : 'Pending';
};

const stripTransientFields = (booking) => {
  if (!booking || typeof booking !== 'object') return booking;
  const {
    advancePoolOverride: _ignoredPool,
    advancePoolPaymentsOverride: _ignoredPayPool,
    ...rest
  } = booking;
  return rest;
};

const buildCombinedUtrString = (sliceMap, cardUtr, upiUtr) => {
  const parts = [];
  if ((sliceMap.Card || 0) > 0 && cardUtr) parts.push(cardUtr);
  if ((sliceMap['UPI-New Pay'] || 0) > 0 && upiUtr) parts.push(upiUtr);
  return parts.join(' / ');
};

export const reconcileCustomerAdvanceCarryForward = (allBookings = [], changedBooking) => {
  const baseList = Array.isArray(allBookings) ? allBookings : [];
  if (!changedBooking) {
    return {
      reconciledChangedBooking: changedBooking,
      updatedSiblings: [],
      nextBookings: baseList
    };
  }

  const hasPoolOverride =
    changedBooking.advancePoolOverride !== undefined ||
    changedBooking.advancePoolPaymentsOverride !== undefined;
  const cleanChangedBooking = stripTransientFields(changedBooking);

  const existsInList = baseList.some((b) => b.id === cleanChangedBooking.id);
  const mergedBookings = existsInList
    ? baseList.map((b) => (b.id === cleanChangedBooking.id ? { ...cleanChangedBooking } : { ...b }))
    : [{ ...cleanChangedBooking }, ...baseList.map((b) => ({ ...b }))];

  if (cleanChangedBooking.status === 'Cancelled') {
    return {
      reconciledChangedBooking: cleanChangedBooking,
      updatedSiblings: [],
      nextBookings: mergedBookings
    };
  }

  // Group all non-cancelled bookings for the same strict (Name + Phone + Date) customer
  const groupIndices = [];
  mergedBookings.forEach((b, idx) => {
    if (isSameCustomerOnDate(b, cleanChangedBooking)) {
      groupIndices.push(idx);
    }
  });

  if (groupIndices.length === 0) {
    return {
      reconciledChangedBooking: cleanChangedBooking,
      updatedSiblings: [],
      nextBookings: mergedBookings
    };
  }

  // Authoritative combined pool override mode (triggered when saving/editing/clearing Advance in BookingModal)
  if (hasPoolOverride) {
    const changedIdx = mergedBookings.findIndex((b) => b.id === cleanChangedBooking.id);
    const existingDonor = groupIndices
      .map((idx) => mergedBookings[idx])
      .find((b) => b && (Number(b.advanceAmount) > 0 || b.advanceMethod || b.advanceDate));

    let poolMap = { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
    if (changedBooking.advancePoolPaymentsOverride && typeof changedBooking.advancePoolPaymentsOverride === 'object') {
      poolMap = {
        Cash: Math.max(0, Math.round(Number(changedBooking.advancePoolPaymentsOverride.Cash) || 0)),
        Card: Math.max(0, Math.round(Number(changedBooking.advancePoolPaymentsOverride.Card) || 0)),
        'UPI-New Pay': Math.max(0, Math.round(Number(changedBooking.advancePoolPaymentsOverride['UPI-New Pay']) || 0))
      };
    } else if (changedBooking.advancePoolOverride !== undefined) {
      const overrideTotal = Math.max(0, Math.round(Number(changedBooking.advancePoolOverride) || 0));
      if (overrideTotal > 0) {
        const baseMap = getBookingAdvancePaymentsMap(cleanChangedBooking);
        const baseSum = baseMap.Cash + baseMap.Card + baseMap['UPI-New Pay'];
        if (baseSum > 0) {
          poolMap = allocateAdvancePaymentsByRatio(baseMap, overrideTotal, baseSum);
        } else {
          const fallbackMethod = normalizeAdvanceMethodKey(
            cleanChangedBooking.advanceMethod || existingDonor?.advanceMethod
          );
          poolMap[fallbackMethod] = overrideTotal;
        }
      }
    }

    const existingCardUtr = String(
      cleanChangedBooking.advanceCardUtrLast4 ||
        existingDonor?.advanceCardUtrLast4 ||
        (poolMap.Card > 0 && poolMap['UPI-New Pay'] === 0 ? (cleanChangedBooking.advanceUtrLast4 || existingDonor?.advanceUtrLast4 || '') : '')
    ).trim().toUpperCase();
    const existingUpiUtr = String(
      cleanChangedBooking.advanceUpiUtrLast4 ||
        existingDonor?.advanceUpiUtrLast4 ||
        (poolMap['UPI-New Pay'] > 0 && poolMap.Card === 0 ? (cleanChangedBooking.advanceUtrLast4 || existingDonor?.advanceUtrLast4 || '') : '')
    ).trim().toUpperCase();

    const poolMeta = {
      advanceDate: cleanChangedBooking.advanceDate || existingDonor?.advanceDate || null,
      advanceCardUtrLast4: existingCardUtr,
      advanceUpiUtrLast4: existingUpiUtr,
      advanceProofImage: cleanChangedBooking.advanceProofImage || existingDonor?.advanceProofImage || ''
    };

    // Reset all group entries cleanly before allocating poolMap
    for (const idx of groupIndices) {
      mergedBookings[idx] = {
        ...mergedBookings[idx],
        isAdvanceBooking: false,
        advanceNonRefundable: false,
        advanceAmount: 0,
        advancePayments: { Cash: 0, Card: 0, 'UPI-New Pay': 0 },
        advancePercentage: null,
        advanceDate: null,
        advanceMethod: null,
        advanceCardUtrLast4: '',
        advanceUpiUtrLast4: '',
        advanceUtrLast4: '',
        advanceProofImage: ''
      };
    }

    const remainingMap = { ...poolMap };
    let remainingTotal = remainingMap.Cash + remainingMap.Card + remainingMap['UPI-New Pay'];

    if (remainingTotal > 0) {
      const sortedGroupIndices = [...groupIndices].sort((idxA, idxB) => {
        if (idxA === changedIdx) return -1;
        if (idxB === changedIdx) return 1;
        const a = mergedBookings[idxA];
        const b = mergedBookings[idxB];
        const timeA = new Date(a.createdAt || 0).getTime() || 0;
        const timeB = new Date(b.createdAt || 0).getTime() || 0;
        if (timeA !== timeB) return timeA - timeB;
        return idxA - idxB;
      });

      for (const idx of sortedGroupIndices) {
        if (remainingTotal <= 0) break;
        const item = mergedBookings[idx];
        const cap = Math.max(0, (Number(item.totalAmount) || 0) - getBookingPaymentsSum(item));
        const give = Math.min(remainingTotal, cap);

        if (give > 0) {
          const slice = allocateAdvancePaymentsByRatio(remainingMap, give, remainingTotal);
          remainingMap.Cash -= slice.Cash;
          remainingMap.Card -= slice.Card;
          remainingMap['UPI-New Pay'] -= slice['UPI-New Pay'];
          remainingTotal -= give;

          const hasDigital = slice.Card > 0 || slice['UPI-New Pay'] > 0;
          mergedBookings[idx] = {
            ...item,
            isAdvanceBooking: true,
            advanceNonRefundable: true,
            advanceAmount: give,
            advancePayments: slice,
            advancePercentage: null,
            advanceDate: poolMeta.advanceDate,
            advanceMethod: deriveAdvanceMethodLabel(slice),
            advanceCardUtrLast4: slice.Card > 0 ? poolMeta.advanceCardUtrLast4 : '',
            advanceUpiUtrLast4: slice['UPI-New Pay'] > 0 ? poolMeta.advanceUpiUtrLast4 : '',
            advanceUtrLast4: buildCombinedUtrString(slice, poolMeta.advanceCardUtrLast4, poolMeta.advanceUpiUtrLast4),
            advanceProofImage: hasDigital ? poolMeta.advanceProofImage : ''
          };
        }
      }

      // Any unabsorbed excess stays on changedBooking so Day 1 collects the full lump sum
      if (remainingTotal > 0 && changedIdx !== -1) {
        const targetItem = mergedBookings[changedIdx];
        const prevSlice = getBookingAdvancePaymentsMap(targetItem);
        const mergedSlice = {
          Cash: prevSlice.Cash + remainingMap.Cash,
          Card: prevSlice.Card + remainingMap.Card,
          'UPI-New Pay': prevSlice['UPI-New Pay'] + remainingMap['UPI-New Pay']
        };
        const mergedAmt = mergedSlice.Cash + mergedSlice.Card + mergedSlice['UPI-New Pay'];
        const hasDigital = mergedSlice.Card > 0 || mergedSlice['UPI-New Pay'] > 0;

        mergedBookings[changedIdx] = {
          ...targetItem,
          isAdvanceBooking: true,
          advanceNonRefundable: true,
          advanceAmount: mergedAmt,
          advancePayments: mergedSlice,
          advancePercentage: null,
          advanceDate: poolMeta.advanceDate,
          advanceMethod: deriveAdvanceMethodLabel(mergedSlice),
          advanceCardUtrLast4: mergedSlice.Card > 0 ? poolMeta.advanceCardUtrLast4 : '',
          advanceUpiUtrLast4: mergedSlice['UPI-New Pay'] > 0 ? poolMeta.advanceUpiUtrLast4 : '',
          advanceUtrLast4: buildCombinedUtrString(mergedSlice, poolMeta.advanceCardUtrLast4, poolMeta.advanceUpiUtrLast4),
          advanceProofImage: hasDigital ? poolMeta.advanceProofImage : ''
        };
        remainingTotal = 0;
      }
    }

    for (const idx of groupIndices) {
      mergedBookings[idx] = {
        ...mergedBookings[idx],
        status: resolveAdvanceBookingStatus(mergedBookings[idx], true)
      };
    }

    const originalById = new Map(baseList.map((b) => [b.id, b]));
    const reconciledChangedBooking = mergedBookings.find((b) => b.id === cleanChangedBooking.id) || cleanChangedBooking;
    const updatedSiblings = mergedBookings.filter((b) => {
      if (b.id === cleanChangedBooking.id) return false;
      const orig = originalById.get(b.id);
      return orig ? hasAdvanceStateChanged(orig, b) : false;
    });

    return {
      reconciledChangedBooking,
      updatedSiblings,
      nextBookings: mergedBookings
    };
  }

  // Standard overflow carry-forward mode (when adding/settling a sibling without editing pool)
  if (groupIndices.length <= 1) {
    const idx = groupIndices[0];
    if (idx !== undefined && mergedBookings[idx]?.isAdvanceBooking) {
      mergedBookings[idx] = {
        ...mergedBookings[idx],
        status: resolveAdvanceBookingStatus(mergedBookings[idx])
      };
    }
    const reconciledChangedBooking = mergedBookings.find((b) => b.id === cleanChangedBooking.id) || cleanChangedBooking;
    return {
      reconciledChangedBooking,
      updatedSiblings: [],
      nextBookings: mergedBookings
    };
  }

  groupIndices.sort((idxA, idxB) => {
    const a = mergedBookings[idxA];
    const b = mergedBookings[idxB];
    const timeA = new Date(a.createdAt || 0).getTime() || 0;
    const timeB = new Date(b.createdAt || 0).getTime() || 0;
    if (timeA !== timeB) return timeA - timeB;
    return idxA - idxB;
  });

  // Pass 1: Pull any overflow advance above each booking's absorbable cap into poolMap
  const poolMap = { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
  const donorEntries = [];

  for (const idx of groupIndices) {
    const item = mergedBookings[idx];
    const cap = Math.max(0, (Number(item.totalAmount) || 0) - getBookingPaymentsSum(item));
    const currentMap = item.isAdvanceBooking ? getBookingAdvancePaymentsMap(item) : { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
    const currentAdv = currentMap.Cash + currentMap.Card + currentMap['UPI-New Pay'];

    if (currentAdv > cap) {
      const keptSlice = allocateAdvancePaymentsByRatio(currentMap, cap, currentAdv);
      const extraSlice = {
        Cash: currentMap.Cash - keptSlice.Cash,
        Card: currentMap.Card - keptSlice.Card,
        'UPI-New Pay': currentMap['UPI-New Pay'] - keptSlice['UPI-New Pay']
      };
      const extraTotal = extraSlice.Cash + extraSlice.Card + extraSlice['UPI-New Pay'];

      poolMap.Cash += extraSlice.Cash;
      poolMap.Card += extraSlice.Card;
      poolMap['UPI-New Pay'] += extraSlice['UPI-New Pay'];

      const itemCardUtr = item.advanceCardUtrLast4 || (currentMap.Card > 0 && currentMap['UPI-New Pay'] === 0 ? (item.advanceUtrLast4 || '') : '');
      const itemUpiUtr = item.advanceUpiUtrLast4 || (currentMap['UPI-New Pay'] > 0 && currentMap.Card === 0 ? (item.advanceUtrLast4 || '') : '');

      donorEntries.push({
        idx,
        donated: extraTotal,
        donatedMap: extraSlice,
        advanceDate: item.advanceDate || null,
        advanceCardUtrLast4: itemCardUtr,
        advanceUpiUtrLast4: itemUpiUtr,
        advanceProofImage: item.advanceProofImage || ''
      });

      const hasDigitalKept = keptSlice.Card > 0 || keptSlice['UPI-New Pay'] > 0;
      const updatedDonor = {
        ...item,
        advanceAmount: cap,
        advancePayments: keptSlice,
        advancePercentage: null,
        isAdvanceBooking: cap > 0 ? true : Boolean(item.isAdvanceBooking),
        advanceNonRefundable: cap > 0 ? true : Boolean(item.advanceNonRefundable),
        advanceMethod: cap > 0 ? deriveAdvanceMethodLabel(keptSlice) : item.advanceMethod,
        advanceCardUtrLast4: keptSlice.Card > 0 ? itemCardUtr : '',
        advanceUpiUtrLast4: keptSlice['UPI-New Pay'] > 0 ? itemUpiUtr : '',
        advanceUtrLast4: buildCombinedUtrString(keptSlice, itemCardUtr, itemUpiUtr),
        advanceProofImage: hasDigitalKept ? (item.advanceProofImage || '') : ''
      };
      updatedDonor.status = resolveAdvanceBookingStatus(updatedDonor);
      mergedBookings[idx] = updatedDonor;
    }
  }

  let remainingTotal = poolMap.Cash + poolMap.Card + poolMap['UPI-New Pay'];
  if (remainingTotal <= 0 || donorEntries.length === 0) {
    for (const idx of groupIndices) {
      if (mergedBookings[idx]?.isAdvanceBooking) {
        mergedBookings[idx] = {
          ...mergedBookings[idx],
          status: resolveAdvanceBookingStatus(mergedBookings[idx])
        };
      }
    }
    const originalById = new Map(baseList.map((b) => [b.id, b]));
    const reconciledChangedBooking = mergedBookings.find((b) => b.id === cleanChangedBooking.id) || cleanChangedBooking;
    const updatedSiblings = mergedBookings.filter((b) => {
      if (b.id === cleanChangedBooking.id) return false;
      const orig = originalById.get(b.id);
      return orig ? hasAdvanceStateChanged(orig, b) : false;
    });
    return {
      reconciledChangedBooking,
      updatedSiblings,
      nextBookings: mergedBookings
    };
  }

  const primaryDonor = donorEntries[0];

  // Pass 2: Distribute poolMap across sibling bookings that still have uncovered bill balance
  for (const idx of groupIndices) {
    if (remainingTotal <= 0) break;
    const item = mergedBookings[idx];
    const cap = Math.max(0, (Number(item.totalAmount) || 0) - getBookingPaymentsSum(item));
    const currentMap = item.isAdvanceBooking ? getBookingAdvancePaymentsMap(item) : { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
    const currentAdv = currentMap.Cash + currentMap.Card + currentMap['UPI-New Pay'];
    const need = Math.max(0, cap - currentAdv);

    if (need > 0) {
      const give = Math.min(remainingTotal, need);
      const slice = allocateAdvancePaymentsByRatio(poolMap, give, remainingTotal);
      poolMap.Cash -= slice.Cash;
      poolMap.Card -= slice.Card;
      poolMap['UPI-New Pay'] -= slice['UPI-New Pay'];
      remainingTotal -= give;

      const mergedSlice = {
        Cash: currentMap.Cash + slice.Cash,
        Card: currentMap.Card + slice.Card,
        'UPI-New Pay': currentMap['UPI-New Pay'] + slice['UPI-New Pay']
      };
      const newAdv = mergedSlice.Cash + mergedSlice.Card + mergedSlice['UPI-New Pay'];
      const cardUtr = item.advanceCardUtrLast4 || primaryDonor.advanceCardUtrLast4 || '';
      const upiUtr = item.advanceUpiUtrLast4 || primaryDonor.advanceUpiUtrLast4 || '';
      const hasDigital = mergedSlice.Card > 0 || mergedSlice['UPI-New Pay'] > 0;

      const updatedSibling = {
        ...item,
        isAdvanceBooking: true,
        advanceNonRefundable: true,
        advanceAmount: newAdv,
        advancePayments: mergedSlice,
        advancePercentage: null,
        advanceDate: item.advanceDate || primaryDonor.advanceDate,
        advanceMethod: deriveAdvanceMethodLabel(mergedSlice),
        advanceCardUtrLast4: mergedSlice.Card > 0 ? cardUtr : '',
        advanceUpiUtrLast4: mergedSlice['UPI-New Pay'] > 0 ? upiUtr : '',
        advanceUtrLast4: buildCombinedUtrString(mergedSlice, cardUtr, upiUtr),
        advanceProofImage: hasDigital ? (item.advanceProofImage || primaryDonor.advanceProofImage || '') : ''
      };
      updatedSibling.status = resolveAdvanceBookingStatus(updatedSibling);
      mergedBookings[idx] = updatedSibling;
    }
  }

  // Pass 3: Keep any leftover unabsorbed poolMap on donor(s) so Day 1 Cash/Card/UPI totals stay conserved
  if (remainingTotal > 0) {
    for (const donor of donorEntries) {
      if (remainingTotal <= 0) break;
      const returnAmt = Math.min(remainingTotal, donor.donated);
      const returnSlice = allocateAdvancePaymentsByRatio(poolMap, returnAmt, remainingTotal);
      poolMap.Cash -= returnSlice.Cash;
      poolMap.Card -= returnSlice.Card;
      poolMap['UPI-New Pay'] -= returnSlice['UPI-New Pay'];
      remainingTotal -= returnAmt;

      const item = mergedBookings[donor.idx];
      const currentMap = getBookingAdvancePaymentsMap(item);
      const mergedSlice = {
        Cash: currentMap.Cash + returnSlice.Cash,
        Card: currentMap.Card + returnSlice.Card,
        'UPI-New Pay': currentMap['UPI-New Pay'] + returnSlice['UPI-New Pay']
      };
      const mergedAmt = mergedSlice.Cash + mergedSlice.Card + mergedSlice['UPI-New Pay'];
      const hasDigital = mergedSlice.Card > 0 || mergedSlice['UPI-New Pay'] > 0;

      const restoredDonor = {
        ...item,
        isAdvanceBooking: true,
        advanceNonRefundable: true,
        advanceAmount: mergedAmt,
        advancePayments: mergedSlice,
        advanceMethod: deriveAdvanceMethodLabel(mergedSlice),
        advanceCardUtrLast4: mergedSlice.Card > 0 ? donor.advanceCardUtrLast4 : '',
        advanceUpiUtrLast4: mergedSlice['UPI-New Pay'] > 0 ? donor.advanceUpiUtrLast4 : '',
        advanceUtrLast4: buildCombinedUtrString(mergedSlice, donor.advanceCardUtrLast4, donor.advanceUpiUtrLast4),
        advanceProofImage: hasDigital ? donor.advanceProofImage : ''
      };
      restoredDonor.status = resolveAdvanceBookingStatus(restoredDonor);
      mergedBookings[donor.idx] = restoredDonor;
    }
  }

  for (const idx of groupIndices) {
    if (mergedBookings[idx]?.isAdvanceBooking) {
      mergedBookings[idx] = {
        ...mergedBookings[idx],
        status: resolveAdvanceBookingStatus(mergedBookings[idx])
      };
    }
  }

  const originalById = new Map(baseList.map((b) => [b.id, b]));
  const reconciledChangedBooking = mergedBookings.find((b) => b.id === cleanChangedBooking.id) || cleanChangedBooking;
  const updatedSiblings = mergedBookings.filter((b) => {
    if (b.id === cleanChangedBooking.id) return false;
    const orig = originalById.get(b.id);
    return orig ? hasAdvanceStateChanged(orig, b) : false;
  });

  return {
    reconciledChangedBooking,
    updatedSiblings,
    nextBookings: mergedBookings
  };
};
