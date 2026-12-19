import React, { useState, useEffect, useMemo, useRef } from 'react';
import { VENUES, VENUE_DETAILS, PAYMENT_METHODS, OFFERS, REFERENCES, getOperatingHours, isWeekend, normalizeDateString, getLocalDateString } from '../config/venueData';
import { calculatePricing, formatSentenceCaseInput } from '../utils/pricingEngine';
import {
  ADVANCE_METHODS,
  deriveAdvanceMethodLabel,
  getAvailableCarryForwardCredit,
  getBookingAdvancePaymentsMap,
  getCustomerDateAdvanceSummary,
  getCustomerDateTotals
} from '../utils/advanceCarryForward';
import { 
  X, 
  User, 
  Phone, 
  Mail, 
  Users, 
  Calculator, 
  CreditCard, 
  CheckCircle2, 
  AlertTriangle,
  Lock,
  Gamepad2,
  Tag,
  Edit3,
  ShieldCheck,
  Calendar as CalendarIcon,
  Clock,
  Clock3,
  Gift,
  Zap,
  Flame,
  Camera,
  UserCheck,
  Upload,
  Trash2,
  Eye,
  Image as ImageIcon,
  Banknote
} from 'lucide-react';

const getCurrentLocalMinutes = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

const normalizePhoneDigits = (val) => {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

const extractPhoneQueryDigits = (val) => {
  if (!val) return '';
  const trimmed = String(val).trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length > 10) return digits.slice(-10);
  if (trimmed.startsWith('+91') && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
};

const compressAdvanceProofImage = (file, maxWidth = 900, quality = 0.72) =>
  new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Please select a valid image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Unable to decode selected image.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

const buildTimeSlotOptions = (targetDate) => {
  const hours = getOperatingHours(targetDate);
  const slots = [];
  let currMinutes = hours.startMinutes;
  // Generate slots up to night 1:00 AM (25 * 60 minutes)
  const endMinutes = 25 * 60;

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

    const isLate = currMinutes > hours.endMinutes;
    const displayLabel = `${h12}:${String(m).padStart(2, '0')} ${period}${currMinutes === 24 * 60 ? ' (Midnight)' : isLate ? ' (Late Night)' : ''}`;

    slots.push({ value: timeStr, label: displayLabel, isLate, minutes: currMinutes });
    currMinutes += 15;
  }
  return slots;
};

export const BookingModal = ({ 
  isOpen, 
  onClose, 
  activeVenue, 
  initialSlot = {}, 
  editingBooking = null,
  bookings = [],
  onSubmitBooking 
}) => {
  const currentVenueDetails = VENUE_DETAILS[activeVenue];

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [paxCount, setPaxCount] = useState('');
  const [gameName, setGameName] = useState('');
  const [date, setDate] = useState(() => getLocalDateString());
  const [rateMode, setRateMode] = useState(() => isWeekend(getLocalDateString()) ? 'weekend' : 'weekday');
  const [timeSlot, setTimeSlot] = useState('11:00');
  const [nowMinutes, setNowMinutes] = useState(() => getCurrentLocalMinutes());
  const [showAllDaySlots, setShowAllDaySlots] = useState(false);
  const [offerId, setOfferId] = useState('none');
  const [customDiscountReason, setCustomDiscountReason] = useState('');
  const [customDiscountPercentage, setCustomDiscountPercentage] = useState('50');
  const [customNote, setCustomNote] = useState('');
  const [referencePerson, setReferencePerson] = useState('Nayeem Sir');
  const [categoryOverride, setCategoryOverride] = useState('');
  const [showComplimentaryCategoryConfirm, setShowComplimentaryCategoryConfirm] = useState(false);
  const [isCustomTimeMode, setIsCustomTimeMode] = useState(false);
  const [staffGameScenario, setStaffGameScenario] = useState('customer_request');
  const [staffGameCustomReason, setStaffGameCustomReason] = useState('');
  
  const [isPendingBooking, setIsPendingBooking] = useState(false);
  const [showAdvanceOption, setShowAdvanceOption] = useState(false);
  const [isAdvanceBooking, setIsAdvanceBooking] = useState(false);
  const [isAdvancePoolModified, setIsAdvancePoolModified] = useState(false);
  const [advancePayments, setAdvancePayments] = useState({ Cash: '', Card: '', 'UPI-New Pay': '' });
  const [lastAdvanceMethod, setLastAdvanceMethod] = useState('UPI-New Pay');
  const [advanceDate, setAdvanceDate] = useState(() => getLocalDateString());
  const [advancePercentage, setAdvancePercentage] = useState(null);
  const [advanceCardUtrLast4, setAdvanceCardUtrLast4] = useState('');
  const [advanceUpiUtrLast4, setAdvanceUpiUtrLast4] = useState('');
  const [advanceProofImage, setAdvanceProofImage] = useState('');
  const [compressingAdvanceProof, setCompressingAdvanceProof] = useState(false);
  const [showAdvanceProofPreview, setShowAdvanceProofPreview] = useState(false);
  const advancePhotoInputRef = useRef(null);
  const lastCtrlATimeRef = useRef(0);
  const [autoFilledFromToday, setAutoFilledFromToday] = useState(false);
  const [isNameDropdownOpen, setIsNameDropdownOpen] = useState(false);
  const [isPhoneDropdownOpen, setIsPhoneDropdownOpen] = useState(false);
  const lastAutoMatchKeyRef = useRef(null);
  const prevInputsRef = useRef({ name: '', phoneDigits: '', date: '' });
  const skipNextAutoAdaptRef = useRef(false);
  const skipNextAutoMatchRef = useRef(false);

  const [payments, setPayments] = useState({
    Cash: '',
    Card: '',
    'UPI-New Pay': '',
    'Prepaid by District': '',
    'Razorpay (Website Bookings)': '',
    'Activity Kids': '',
  });

  const [submitting, setSubmitting] = useState(false);

  // Generate dynamic 15-minute interval time slots in 12-hour AM/PM format strictly based on date operating hours
  // Extended up to night 1:00 AM (25 * 60 minutes)
  const dynamicTimeSlotOptions = useMemo(() => buildTimeSlotOptions(date), [date]);

  const isTodaySelected = normalizeDateString(date) === getLocalDateString();
  const shouldFilterTodaySlots = isTodaySelected && !editingBooking && !showAllDaySlots;

  const visibleTimeSlotOptions = useMemo(() => {
    if (!shouldFilterTodaySlots) return dynamicTimeSlotOptions;
    const filtered = dynamicTimeSlotOptions.filter((s) => s.minutes >= nowMinutes - 60);
    return filtered.length > 0 ? filtered : dynamicTimeSlotOptions;
  }, [dynamicTimeSlotOptions, shouldFilterTodaySlots, nowMinutes]);

  const canToggleShowAllSlots = useMemo(() => {
    if (!isTodaySelected || editingBooking) return false;
    return dynamicTimeSlotOptions.some((s) => s.minutes < nowMinutes - 60);
  }, [isTodaySelected, editingBooking, dynamicTimeSlotOptions, nowMinutes]);

  // Refresh local clock every 60s while modal is open so today's 1-hour-ago window stays live
  useEffect(() => {
    if (!isOpen) return;
    setNowMinutes(getCurrentLocalMinutes());
    const intervalId = setInterval(() => {
      setNowMinutes(getCurrentLocalMinutes());
    }, 60000);
    return () => clearInterval(intervalId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      lastAutoMatchKeyRef.current = null;
      prevInputsRef.current = { name: '', phoneDigits: '', date: '' };
      skipNextAutoAdaptRef.current = false;
      skipNextAutoMatchRef.current = false;
      setCustomerName('');
      setPhone('');
      setEmail('');
      setPaxCount('');
      setShowAdvanceOption(false);
      setIsAdvanceBooking(false);
      setIsAdvancePoolModified(false);
      setAdvancePayments({ Cash: '', Card: '', 'UPI-New Pay': '' });
      setLastAdvanceMethod('UPI-New Pay');
      setAdvanceDate(getLocalDateString());
      setAdvancePercentage(null);
      setAdvanceCardUtrLast4('');
      setAdvanceUpiUtrLast4('');
      setAdvanceProofImage('');
      setCompressingAdvanceProof(false);
      setShowAdvanceProofPreview(false);
      setAutoFilledFromToday(false);
      setIsNameDropdownOpen(false);
      setIsPhoneDropdownOpen(false);
      return;
    }

    lastAutoMatchKeyRef.current = null;
    prevInputsRef.current = { name: '', phoneDigits: '', date: '' };
    skipNextAutoAdaptRef.current = true;
    skipNextAutoMatchRef.current = true;
    setAutoFilledFromToday(false);
    setIsNameDropdownOpen(false);
    setIsPhoneDropdownOpen(false);

    if (editingBooking) {
      setCustomerName((editingBooking.customerName || '').toUpperCase());
      setPhone(editingBooking.phone || '');
      setEmail(editingBooking.email || '');
      setPaxCount(editingBooking.paxCount ? String(editingBooking.paxCount) : '');
      setGameName(editingBooking.gameName || '');
      const targetDate = editingBooking.date || getLocalDateString();
      const targetSlots = buildTimeSlotOptions(targetDate);
      setDate(targetDate);
      setRateMode(editingBooking.rateMode || (isWeekend(targetDate) ? 'weekend' : 'weekday'));
      setTimeSlot(editingBooking.timeSlot || '11:00');
      setShowAllDaySlots(false);
      setOfferId(editingBooking.offerId || 'none');
      setCustomDiscountReason(editingBooking.customDiscountReason || (editingBooking.offerId === 'custom_discount' ? editingBooking.offerName : '') || '');
      setCustomDiscountPercentage(editingBooking.discountPercentage !== undefined ? String(editingBooking.discountPercentage) : '50');
      setCustomNote(editingBooking.customNote || '');
      setReferencePerson(editingBooking.referencePerson || 'Nayeem Sir');
      setCategoryOverride(editingBooking.categoryOverride || '');
      const hasExistingAdvance = Boolean(editingBooking.isAdvanceBooking || Number(editingBooking.advanceAmount) > 0);
      setIsPendingBooking(!hasExistingAdvance && editingBooking.status === 'Pending');
      setShowAdvanceOption(hasExistingAdvance);
      setIsAdvanceBooking(hasExistingAdvance);
      setIsAdvancePoolModified(false);
      if (hasExistingAdvance) {
        const advSummary = getCustomerDateAdvanceSummary(bookings, editingBooking);
        const bookingAdvMap = getBookingAdvancePaymentsMap(editingBooking);
        const combinedMap = {
          Cash: bookingAdvMap.Cash + advSummary.siblingsAdvancePayments.Cash,
          Card: bookingAdvMap.Card + advSummary.siblingsAdvancePayments.Card,
          'UPI-New Pay': bookingAdvMap['UPI-New Pay'] + advSummary.siblingsAdvancePayments['UPI-New Pay']
        };
        setAdvancePayments({
          Cash: combinedMap.Cash > 0 ? String(combinedMap.Cash) : '',
          Card: combinedMap.Card > 0 ? String(combinedMap.Card) : '',
          'UPI-New Pay': combinedMap['UPI-New Pay'] > 0 ? String(combinedMap['UPI-New Pay']) : ''
        });
        const firstActiveMethod = ADVANCE_METHODS.find((m) => combinedMap[m] > 0) || 'UPI-New Pay';
        setLastAdvanceMethod(firstActiveMethod);
        setAdvancePercentage(
          advSummary.siblingsAdvanceTotal > 0
            ? null
            : (editingBooking.advancePercentage !== undefined &&
              editingBooking.advancePercentage !== null &&
              editingBooking.advancePercentage !== ''
                ? Number(editingBooking.advancePercentage)
                : null)
        );
        const cardUtr = editingBooking.advanceCardUtrLast4 ||
          advSummary.donorMeta?.advanceCardUtrLast4 ||
          (combinedMap.Card > 0 && combinedMap['UPI-New Pay'] === 0 ? (editingBooking.advanceUtrLast4 || '') : '');
        const upiUtr = editingBooking.advanceUpiUtrLast4 ||
          advSummary.donorMeta?.advanceUpiUtrLast4 ||
          (combinedMap['UPI-New Pay'] > 0 && combinedMap.Card === 0 ? (editingBooking.advanceUtrLast4 || '') : '');
        setAdvanceCardUtrLast4(String(cardUtr).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
        setAdvanceUpiUtrLast4(String(upiUtr).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
      } else {
        setAdvancePayments({ Cash: '', Card: '', 'UPI-New Pay': '' });
        setLastAdvanceMethod('UPI-New Pay');
        setAdvancePercentage(null);
        setAdvanceCardUtrLast4('');
        setAdvanceUpiUtrLast4('');
      }
      setAdvanceDate(editingBooking.advanceDate || getLocalDateString());
      setAdvanceProofImage(editingBooking.advanceProofImage || '');
      setCompressingAdvanceProof(false);
      setShowAdvanceProofPreview(false);
      setShowComplimentaryCategoryConfirm(false);
      setIsCustomTimeMode(Boolean(editingBooking.timeSlot && !targetSlots.some(s => s.value === editingBooking.timeSlot)));
      setStaffGameScenario(editingBooking.staffGameScenario || 'customer_request');
      setStaffGameCustomReason(editingBooking.staffGameCustomReason || '');
      
      const prevPay = editingBooking.payments || {};
      setPayments({
        Cash: prevPay.Cash ? String(prevPay.Cash) : '',
        Card: prevPay.Card ? String(prevPay.Card) : '',
        'UPI-New Pay': prevPay['UPI-New Pay'] ? String(prevPay['UPI-New Pay']) : '',
        'Prepaid by District': prevPay['Prepaid by District'] ? String(prevPay['Prepaid by District']) : '',
        'Razorpay (Website Bookings)': (prevPay['Razorpay (Website Bookings)'] || prevPay['Razorpay( website bookings)']) ? String(prevPay['Razorpay (Website Bookings)'] || prevPay['Razorpay( website bookings)']) : '',
        'Activity Kids': (prevPay['Activity Kids'] || prevPay['Activity kids']) ? String(prevPay['Activity Kids'] || prevPay['Activity kids']) : '',
      });
    } else {
      const freshNowMinutes = getCurrentLocalMinutes();
      setNowMinutes(freshNowMinutes);
      setCustomerName('');
      setPhone('');
      setEmail('');
      setPaxCount('');
      setGameName('');
      const targetDate = initialSlot.date || getLocalDateString();
      const targetSlots = buildTimeSlotOptions(targetDate);
      const isTargetToday = normalizeDateString(targetDate) === getLocalDateString();
      setDate(targetDate);
      setRateMode(isWeekend(targetDate) ? 'weekend' : 'weekday');

      if (initialSlot.timeSlot) {
        setTimeSlot(initialSlot.timeSlot);
        if (isTargetToday) {
          const matchedSlot = targetSlots.find(s => s.value === initialSlot.timeSlot);
          let slotMins = matchedSlot?.minutes;
          if (slotMins === undefined && /^\d{1,2}:\d{2}$/.test(initialSlot.timeSlot)) {
            const [hStr, mStr] = initialSlot.timeSlot.split(':');
            slotMins = parseInt(hStr, 10) * 60 + parseInt(mStr, 10);
          }
          setShowAllDaySlots(slotMins !== undefined && slotMins < freshNowMinutes - 60);
        } else {
          setShowAllDaySlots(false);
        }
      } else {
        setShowAllDaySlots(false);
        if (isTargetToday) {
          const filteredSlots = targetSlots.filter(s => s.minutes >= freshNowMinutes - 60);
          const upcomingSlot = targetSlots.find(s => s.minutes >= freshNowMinutes) || filteredSlots[0] || targetSlots[0];
          setTimeSlot(upcomingSlot?.value || '11:00');
        } else {
          setTimeSlot(targetSlots[0]?.value || '11:00');
        }
      }

      setOfferId('none');
      setCustomDiscountReason('');
      setCustomDiscountPercentage('50');
      setCustomNote('');
      setReferencePerson('Nayeem Sir');
      setCategoryOverride('');
      setIsPendingBooking(false);
      setShowAdvanceOption(false);
      setIsAdvanceBooking(false);
      setIsAdvancePoolModified(false);
      setAdvancePayments({ Cash: '', Card: '', 'UPI-New Pay': '' });
      setLastAdvanceMethod('UPI-New Pay');
      setAdvanceDate(getLocalDateString());
      setAdvancePercentage(null);
      setAdvanceCardUtrLast4('');
      setAdvanceUpiUtrLast4('');
      setAdvanceProofImage('');
      setCompressingAdvanceProof(false);
      setShowAdvanceProofPreview(false);
      setShowComplimentaryCategoryConfirm(false);
      setIsCustomTimeMode(false);
      setStaffGameScenario('customer_request');
      setStaffGameCustomReason('');
      setPayments({
        Cash: '',
        Card: '',
        'UPI-New Pay': '',
        'Prepaid by District': '',
        'Razorpay (Website Bookings)': '',
        'Activity Kids': '',
      });
    }
  }, [isOpen, editingBooking, initialSlot]);

  useEffect(() => {
    if (!isOpen) return;
    if (!editingBooking) {
      setRateMode(isWeekend(date) ? 'weekend' : 'weekday');
    }
  }, [date, isOpen, editingBooking]);

  // Same-day non-cancelled bookings deduplicated by customer name (most recent booking first)
  const sameDayCustomers = useMemo(() => {
    const targetDate = normalizeDateString(date);
    if (!targetDate || !Array.isArray(bookings) || bookings.length === 0) return [];

    const sortedDayBookings = bookings
      .filter((b) => (
        b &&
        b.status !== 'Cancelled' &&
        normalizeDateString(b.date) === targetDate &&
        typeof b.customerName === 'string' &&
        b.customerName.trim().length > 0
      ))
      .sort((a, b) => {
        const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0;
        const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0;
        return timeB - timeA;
      });

    const seen = new Map();
    for (const b of sortedDayBookings) {
      const normalizedName = b.customerName.trim().toUpperCase();
      if (!seen.has(normalizedName)) {
        const cleanPhone = (b.phone || '').trim();
        seen.set(normalizedName, {
          name: normalizedName,
          phone: cleanPhone,
          phoneDigits: normalizePhoneDigits(cleanPhone),
          paxCount: b.paxCount !== undefined && b.paxCount !== null && b.paxCount !== '' ? String(b.paxCount) : '',
          email: (b.email || '').trim(),
          gameName: b.gameName || '',
          timeSlot: b.timeSlot || ''
        });
      }
    }
    return Array.from(seen.values());
  }, [bookings, date]);

  const matchingNameSuggestions = useMemo(() => {
    if (editingBooking) return [];
    const query = customerName.trim().toUpperCase();
    if (!query) return [];
    const queryDigits = extractPhoneQueryDigits(customerName);
    const matches = sameDayCustomers.filter((c) => (
      c.name.includes(query) ||
      (queryDigits.length >= 3 && c.phoneDigits && c.phoneDigits.includes(queryDigits))
    ));
    if (matches.length === 1 && matches[0].name === query) {
      return [];
    }
    return matches;
  }, [sameDayCustomers, customerName, editingBooking]);

  const matchingPhoneSuggestions = useMemo(() => {
    if (editingBooking) return [];
    if (phone.trim().length < 3) return [];
    const queryDigits = extractPhoneQueryDigits(phone);
    if (queryDigits.length < 3) return [];
    const matches = sameDayCustomers.filter((c) => c.phoneDigits && c.phoneDigits.includes(queryDigits));
    if (
      matches.length === 1 &&
      queryDigits.length === 10 &&
      matches[0].phoneDigits === queryDigits &&
      customerName.trim().toUpperCase() === matches[0].name
    ) {
      return [];
    }
    return matches;
  }, [sameDayCustomers, phone, customerName, editingBooking]);

  // Auto-populate matching same-day booking details on exact name or 10-digit phone match
  useEffect(() => {
    const shouldSkip = skipNextAutoMatchRef.current;
    skipNextAutoMatchRef.current = false;
    if (!isOpen || editingBooking || shouldSkip) return;

    const normalizedName = customerName.trim().toUpperCase();
    const phoneQueryDigits = extractPhoneQueryDigits(phone);
    const normalizedDate = normalizeDateString(date);

    const prev = prevInputsRef.current;
    const nameChanged = normalizedName !== prev.name;
    const phoneChanged = phoneQueryDigits !== prev.phoneDigits;
    const dateChanged = normalizedDate !== prev.date;
    prevInputsRef.current = { name: normalizedName, phoneDigits: phoneQueryDigits, date: normalizedDate };

    if (nameChanged || dateChanged) {
      if (!normalizedName && !phoneChanged) {
        lastAutoMatchKeyRef.current = null;
        setAutoFilledFromToday(false);
        return;
      }

      const exactNameMatch = normalizedName
        ? sameDayCustomers.find((c) => c.name === normalizedName)
        : null;

      if (exactNameMatch) {
        const matchKey = `${normalizedDate}::${exactNameMatch.name}`;
        if (lastAutoMatchKeyRef.current !== matchKey) {
          lastAutoMatchKeyRef.current = matchKey;
          if (exactNameMatch.phone) {
            setPhone(exactNameMatch.phone);
          }
          if (exactNameMatch.paxCount) {
            setPaxCount(exactNameMatch.paxCount);
          }
          if (exactNameMatch.email) {
            setEmail((curr) => (curr && curr.trim() ? curr : exactNameMatch.email));
          }
          setAutoFilledFromToday(true);
        }
        return;
      }

      if (nameChanged && !phoneChanged) {
        lastAutoMatchKeyRef.current = null;
        setAutoFilledFromToday(false);
      }
    }

    if (phoneChanged || dateChanged) {
      if (phoneQueryDigits.length === 10) {
        const exactPhoneMatch = sameDayCustomers.find((c) => c.phoneDigits === phoneQueryDigits);
        if (exactPhoneMatch && (!normalizedName || normalizedName === exactPhoneMatch.name)) {
          const matchKey = `${normalizedDate}::${exactPhoneMatch.name}`;
          if (lastAutoMatchKeyRef.current !== matchKey) {
            lastAutoMatchKeyRef.current = matchKey;
            setCustomerName(exactPhoneMatch.name);
            if (exactPhoneMatch.paxCount) {
              setPaxCount(exactPhoneMatch.paxCount);
            }
            if (exactPhoneMatch.email) {
              setEmail((curr) => (curr && curr.trim() ? curr : exactPhoneMatch.email));
            }
            setAutoFilledFromToday(true);
            setIsPhoneDropdownOpen(false);
          }
        }
      } else if (phoneChanged && !normalizedName) {
        lastAutoMatchKeyRef.current = null;
        setAutoFilledFromToday(false);
      }
    }
  }, [isOpen, editingBooking, customerName, phone, date, sameDayCustomers]);

  const handleSelectCustomerSuggestion = (suggestion) => {
    const normalizedDate = normalizeDateString(date);
    lastAutoMatchKeyRef.current = `${normalizedDate}::${suggestion.name}`;
    prevInputsRef.current = {
      name: suggestion.name,
      phoneDigits: suggestion.phoneDigits || extractPhoneQueryDigits(phone),
      date: normalizedDate
    };
    setCustomerName(suggestion.name);
    if (suggestion.phone) {
      setPhone(suggestion.phone);
    }
    if (suggestion.paxCount) {
      setPaxCount(suggestion.paxCount);
    }
    if (suggestion.email) {
      setEmail((curr) => (curr && curr.trim() ? curr : suggestion.email));
    }
    setAutoFilledFromToday(true);
    setIsNameDropdownOpen(false);
    setIsPhoneDropdownOpen(false);
  };

  const [, setRateOverrideTick] = useState(0);

  useEffect(() => {
    const handleOverrideUpdate = () => setRateOverrideTick(t => t + 1);
    window.addEventListener('crm_price_override_updated', handleOverrideUpdate);
    return () => window.removeEventListener('crm_price_override_updated', handleOverrideUpdate);
  }, []);

  // Auto-adapt timeSlot whenever date or visible options change so selected slot stays valid
  useEffect(() => {
    const shouldSkip = skipNextAutoAdaptRef.current;
    skipNextAutoAdaptRef.current = false;
    if (!isOpen || visibleTimeSlotOptions.length === 0 || isCustomTimeMode || shouldSkip) return;
    setTimeSlot((prev) => {
      if (visibleTimeSlotOptions.some((s) => s.value === prev)) {
        return prev;
      }
      return visibleTimeSlotOptions[0].value;
    });
  }, [date, visibleTimeSlotOptions, isOpen, isCustomTimeMode]);

  // Pricing Calculation
  const pricingInfo = calculatePricing({
    venue: activeVenue,
    gameName,
    paxCount,
    date,
    offerId,
    rateModeOverride: rateMode,
    customDiscountPercentage,
    customDiscountReason,
  });

  const isComplimentary = offerId === 'complimentary';
  const isStaffGame = offerId === 'staff_game';
  const isFreeGame = isComplimentary || isStaffGame;
  const finalTotalAmount = pricingInfo.totalAmount;

  const currentEscapeCategory = categoryOverride || (
    Number(paxCount) >= 7 
      ? '7+' 
      : Number(paxCount) >= 4 
        ? '4-6' 
        : Number(paxCount) >= 2 
          ? '2-3' 
          : (offerId === 'complimentary' ? '4-6' : '2-3')
  );

  const handleOfferChange = (newOfferId) => {
    setOfferId(newOfferId);
    if (newOfferId === 'complimentary' || newOfferId === 'staff_game') {
      setIsPendingBooking(false);
      setIsAdvanceBooking(false);
      setShowAdvanceOption(false);
      setIsAdvancePoolModified(false);
      setPayments({
        Cash: '',
        Card: '',
        'UPI-New Pay': '',
        'Prepaid by District': '',
        'Razorpay (Website Bookings)': '',
        'Activity Kids': '',
      });
    }
    if (newOfferId === 'custom_discount') {
      if (!customDiscountPercentage) {
        setCustomDiscountPercentage('50');
      }
      setReferencePerson('');
    } else if (newOfferId === 'staff_game') {
      setReferencePerson(prev => (prev && prev.trim() ? prev : 'Nayeem Sir'));
      setStaffGameScenario('customer_request');
      setStaffGameCustomReason('');
    }
    const discountOffers = [
      'high_price_retention',
      'birthday_package',
      'corporate_package',
      'second_game',
      'cross_promotion',
      'cross_promotion_brochure',
      'complimentary',
      'staff_game'
    ];
    if (discountOffers.includes(newOfferId)) {
      setReferencePerson(prev => (prev && prev.trim() ? prev : 'Nayeem Sir'));
    }
  };

  // Keyboard shortcut to reveal & activate hidden Advance Booking option
  useEffect(() => {
    if (!isOpen || isFreeGame) return;
    const handleKeyDown = (e) => {
      const key = (e.key || '').toLowerCase();
      if (e.ctrlKey && !e.altKey && !e.shiftKey && key === 'a') {
        lastCtrlATimeRef.current = Date.now();
        return;
      }
      const isChord = e.ctrlKey && !e.altKey && key === 'p' && (Date.now() - lastCtrlATimeRef.current < 1500);
      const isShortcut =
        (e.ctrlKey && e.altKey && key === 'p') ||
        (e.ctrlKey && e.shiftKey && key === 'p') ||
        (e.ctrlKey && e.shiftKey && key === 'a') ||
        isChord;

      if (isShortcut) {
        e.preventDefault();
        e.stopPropagation();
        lastCtrlATimeRef.current = 0;
        setShowAdvanceOption(true);
        setIsAdvanceBooking(true);
        setIsPendingBooking(false);
        setAdvanceDate((prev) => prev || getLocalDateString());
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isFreeGame]);

  // Dynamically update advance amount if percentage preset is active and bill total changes
  useEffect(() => {
    if (!isOpen || !isAdvanceBooking || isFreeGame || advancePercentage === null) return;
    const targetKey = lastAdvanceMethod || 'UPI-New Pay';
    if (finalTotalAmount > 0) {
      const pctAmt = String(Math.round((finalTotalAmount * advancePercentage) / 100));
      setAdvancePayments({
        Cash: '',
        Card: '',
        'UPI-New Pay': '',
        [targetKey]: pctAmt
      });
    } else {
      setAdvancePayments({ Cash: '', Card: '', 'UPI-New Pay': '' });
    }
  }, [isOpen, isAdvanceBooking, isFreeGame, advancePercentage, finalTotalAmount, lastAdvanceMethod]);

  const isAdvanceActive = isAdvanceBooking && !isFreeGame;
  const originalBookingAdvance = editingBooking ? (Number(editingBooking.advanceAmount) || 0) : 0;
  const isEditingExistingAdvance = Boolean(editingBooking && (editingBooking.isAdvanceBooking || originalBookingAdvance > 0));
  const advCash = isAdvanceActive ? (parseInt(advancePayments.Cash, 10) || 0) : 0;
  const advCard = isAdvanceActive ? (parseInt(advancePayments.Card, 10) || 0) : 0;
  const advUpi = isAdvanceActive ? (parseInt(advancePayments['UPI-New Pay'], 10) || 0) : 0;
  const numericAdvancePayments = { Cash: advCash, Card: advCard, 'UPI-New Pay': advUpi };
  const advanceAmountNum = isAdvanceActive ? (advCash + advCard + advUpi) : 0;
  const derivedAdvanceMethod = deriveAdvanceMethodLabel(numericAdvancePayments);
  const advanceMethodSummaryText = ADVANCE_METHODS
    .filter((m) => numericAdvancePayments[m] > 0)
    .map((m) => `${m === 'UPI-New Pay' ? 'UPI' : m} ₹${numericAdvancePayments[m].toLocaleString()}`)
    .join(' + ');
  const combinedAdvanceUtr = [
    advCard > 0 ? advanceCardUtrLast4.trim().toUpperCase() : '',
    advUpi > 0 ? advanceUpiUtrLast4.trim().toUpperCase() : ''
  ].filter(Boolean).join(' / ');

  const thisEntryAdvance = isAdvanceActive
    ? (isEditingExistingAdvance && !isAdvancePoolModified ? originalBookingAdvance : advanceAmountNum)
    : 0;
  const excessCarryForwardOut = isAdvanceActive && (!isEditingExistingAdvance || isAdvancePoolModified) && finalTotalAmount > 0 && advanceAmountNum > finalTotalAmount
    ? advanceAmountNum - finalTotalAmount
    : 0;
  const balanceDueOnGameDay = isAdvanceActive
    ? Math.max(0, finalTotalAmount - thisEntryAdvance)
    : finalTotalAmount;

  const customerDateTotals = useMemo(() => {
    if (!isOpen) {
      return { gameCount: 0, totalBill: 0, totalAdvancePaid: 0, totalGameDayPaid: 0, remainingLeftToCollect: 0 };
    }
    return getCustomerDateTotals(bookings, {
      id: editingBooking?.id,
      customerName,
      phone,
      date
    });
  }, [isOpen, bookings, editingBooking?.id, customerName, phone, date]);

  const customerAdvanceSummary = useMemo(() => {
    if (!isOpen) {
      return {
        siblings: [],
        siblingsAdvanceTotal: 0,
        siblingsAdvancePayments: { Cash: 0, Card: 0, 'UPI-New Pay': 0 },
        siblingsTotalBill: 0,
        siblingsUncoveredTotal: 0,
        totalUnusedOverflow: 0,
        donorMeta: null
      };
    }
    return getCustomerDateAdvanceSummary(bookings, {
      id: editingBooking?.id,
      customerName,
      phone,
      date
    });
  }, [isOpen, bookings, editingBooking?.id, customerName, phone, date]);

  const availableCarryForward = useMemo(() => {
    if (!isOpen || isAdvanceActive || isFreeGame) {
      return { amount: 0, advanceDate: null, advanceMethod: null, advanceUtrLast4: '', advanceProofImage: '', sourceGames: [] };
    }
    return getAvailableCarryForwardCredit(bookings, {
      id: editingBooking?.id,
      customerName,
      phone,
      date
    });
  }, [isOpen, isAdvanceActive, isFreeGame, bookings, editingBooking?.id, customerName, phone, date]);

  const autoAppliedCarryForward = !isAdvanceActive && !isFreeGame && availableCarryForward.amount > 0
    ? Math.min(availableCarryForward.amount, finalTotalAmount)
    : 0;
  const hasCarryForward = !isAdvanceActive && !isFreeGame && autoAppliedCarryForward > 0;
  const balanceAfterCarryForward = Math.max(0, finalTotalAmount - autoAppliedCarryForward);

  const paymentTargetAmount = isAdvanceActive
    ? balanceDueOnGameDay
    : hasCarryForward
      ? balanceAfterCarryForward
      : finalTotalAmount;

  const splitTotal = Object.values(payments).reduce((sum, val) => sum + (parseInt(val, 10) || 0), 0);
  const isExactMatch = isFreeGame || (paymentTargetAmount === 0 && splitTotal === 0) || (paymentTargetAmount > 0 && splitTotal === paymentTargetAmount);
  const remainingAmount = paymentTargetAmount - splitTotal;

  const isCardUtrValid = !isAdvanceActive || advCard === 0 || advanceCardUtrLast4.trim().length === 4;
  const isUpiUtrValid = !isAdvanceActive || advUpi === 0 || advanceUpiUtrLast4.trim().length === 4;
  const isAdvanceUtrValid = isCardUtrValid && isUpiUtrValid;
  const isAdvanceAmountValid = !isAdvanceActive || advanceAmountNum > 0;
  const isAdvanceDateValid = !isAdvanceActive || Boolean(advanceDate && advanceDate.trim());
  const isAdvanceSplitValid = !isAdvanceActive || splitTotal <= balanceDueOnGameDay;
  const isAdvanceValid = isAdvanceAmountValid && isAdvanceDateValid && isAdvanceUtrValid && isAdvanceSplitValid;
  const isCarryForwardSplitValid = hasCarryForward && splitTotal <= balanceAfterCarryForward;
  const isAdvanceFullySettled = finalTotalAmount > 0 ? (thisEntryAdvance + splitTotal) >= finalTotalAmount : true;
  const isCarryForwardFullySettled = finalTotalAmount > 0 ? (autoAppliedCarryForward + splitTotal) >= finalTotalAmount : true;

  const isCustomOffer = offerId === 'custom_discount';
  const isCustomValid = !isCustomOffer || (customDiscountReason.trim().length > 0 && customDiscountPercentage !== '');
  const isStaffGameCustomValid = !(isStaffGame && staffGameScenario === 'custom_scenario') || staffGameCustomReason.trim().length > 0;
  const canSubmit = gameName && paxCount && customerName && phone && isCustomValid && isStaffGameCustomValid && (
    isAdvanceActive
      ? isAdvanceValid
      : (isExactMatch || isCarryForwardSplitValid || isPendingBooking)
  );

  const handleAdvancePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressingAdvanceProof(true);
    try {
      const compressedDataUrl = await compressAdvanceProofImage(file, 900, 0.72);
      setAdvanceProofImage(compressedDataUrl);
    } catch (err) {
      console.error('Advance proof image processing failed:', err);
      alert(err?.message || 'Unable to process the selected image. Please try another photo.');
    } finally {
      setCompressingAdvanceProof(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleAutoFillSplit = (method) => {
    setPayments({
      Cash: '',
      Card: '',
      'UPI-New Pay': '',
      'Prepaid by District': '',
      'Razorpay (Website Bookings)': '',
      'Activity Kids': '',
      [method]: String(paymentTargetAmount)
    });
    if (method === 'Prepaid by District' && (offerId === 'none' || !offerId)) {
      setOfferId('district_app');
    } else if (method === 'Razorpay (Website Bookings)' && (offerId === 'none' || !offerId)) {
      setOfferId('website_booking');
    } else if (method === 'Activity Kids' && (offerId === 'none' || !offerId)) {
      setOfferId('activity_kids');
    }
    // Auto untick pending when full payment is filled
    if (!isAdvanceActive && paymentTargetAmount > 0) {
      setIsPendingBooking(false);
    }
  };

  const handlePaymentChange = (method, value) => {
    const updatedPayments = {
      ...payments,
      [method]: value
    };
    setPayments(updatedPayments);

    if (method === 'Prepaid by District' && (parseInt(value, 10) || 0) > 0 && (offerId === 'none' || !offerId)) {
      setOfferId('district_app');
    } else if (method === 'Razorpay (Website Bookings)' && (parseInt(value, 10) || 0) > 0 && (offerId === 'none' || !offerId)) {
      setOfferId('website_booking');
    } else if (method === 'Activity Kids' && (parseInt(value, 10) || 0) > 0 && (offerId === 'none' || !offerId)) {
      setOfferId('activity_kids');
    }

    // Auto untick pending checkbox if user enters payment matching or exceeding target
    const newSplitTotal = Object.values(updatedPayments).reduce((sum, val) => sum + (parseInt(val, 10) || 0), 0);
    if (!isAdvanceActive && newSplitTotal >= paymentTargetAmount && paymentTargetAmount > 0) {
      setIsPendingBooking(false);
    }
  };

  const executeSubmitBooking = async (overrideCategory) => {
    setSubmitting(true);
    const chosenCat = overrideCategory || currentEscapeCategory;

    const numericPayments = isFreeGame
      ? {
          Cash: 0,
          Card: 0,
          'UPI-New Pay': 0,
          'Prepaid by District': 0,
          'Razorpay (Website Bookings)': 0,
          'Activity Kids': 0,
        }
      : {
          Cash: parseInt(payments.Cash, 10) || 0,
          Card: parseInt(payments.Card, 10) || 0,
          'UPI-New Pay': parseInt(payments['UPI-New Pay'], 10) || 0,
          'Prepaid by District': parseInt(payments['Prepaid by District'], 10) || 0,
          'Razorpay (Website Bookings)': parseInt(payments['Razorpay (Website Bookings)'], 10) || 0,
          'Activity Kids': parseInt(payments['Activity Kids'], 10) || 0,
        };

    const currentSplitTotal = Object.values(numericPayments).reduce((a, b) => a + b, 0);
    const advanceFullyPaid = finalTotalAmount > 0 ? (thisEntryAdvance + currentSplitTotal) >= finalTotalAmount : true;
    const carryForwardFullyPaid = finalTotalAmount > 0 ? (autoAppliedCarryForward + currentSplitTotal) >= finalTotalAmount : true;
    const shouldBeConfirmed = isFreeGame || (
      isAdvanceActive
        ? advanceFullyPaid
        : hasCarryForward
          ? (!isPendingBooking && carryForwardFullyPaid)
          : (!isPendingBooking || (currentSplitTotal >= finalTotalAmount && finalTotalAmount > 0))
    );
    const isDigitalAdvance = isAdvanceActive && (advCard > 0 || advUpi > 0);
    const shouldOverrideAdvancePool = !isAdvanceActive && isEditingExistingAdvance
      ? false
      : (isAdvanceActive && (!isEditingExistingAdvance || isAdvancePoolModified));
    const entryAdvancePayments = isAdvanceActive
      ? (isEditingExistingAdvance && !isAdvancePoolModified
          ? getBookingAdvancePaymentsMap(editingBooking)
          : numericAdvancePayments)
      : { Cash: 0, Card: 0, 'UPI-New Pay': 0 };
    const entryAdvanceMethod = isAdvanceActive
      ? (deriveAdvanceMethodLabel(entryAdvancePayments) || derivedAdvanceMethod)
      : null;

    const bookingPayload = {
      customerName: customerName.trim().toUpperCase(),
      phone: phone.trim(),
      email: email.trim(),
      venue: activeVenue,
      gameName,
      paxCount: parseInt(paxCount, 10),
      date,
      timeSlot,
      rateMode,
      offerId: pricingInfo.offerId,
      offerName: isStaffGame
        ? (staffGameScenario === 'custom_scenario'
            ? (staffGameCustomReason.trim() ? `Staff Game (${staffGameCustomReason.trim()} - 100% OFF)` : 'Staff Game (Custom Scenario - 100% OFF)')
            : staffGameScenario === 'staff_training'
              ? 'Staff Game (Staff Training - 100% OFF)'
              : 'Staff Game (Customer Requested - 100% OFF)')
        : offerId === 'custom_discount' ? (customDiscountReason.trim() || 'Custom Discount') : pricingInfo.offerName,
      staffGameScenario: isStaffGame ? staffGameScenario : null,
      staffGameCustomReason: isStaffGame && staffGameScenario === 'custom_scenario' ? staffGameCustomReason.trim() : null,
      customDiscountReason: offerId === 'custom_discount' ? customDiscountReason.trim() : '',
      customNote: customNote.trim(),
      discountPercentage: pricingInfo.discountPercentage,
      discountAmount: pricingInfo.discountAmount,
      referencePerson: (
        pricingInfo.discountPercentage > 0 && 
        offerId !== 'none' && 
        offerId !== 'district_app' && 
        offerId !== 'website_booking' && 
        offerId !== 'activity_kids' &&
        offerId !== 'custom_discount'
      ) ? (referencePerson || 'Nayeem Sir') : null,
      categoryOverride: (activeVenue === VENUES.ESCAPE_TIME) ? chosenCat : null,
      customCategory: (activeVenue === VENUES.ESCAPE_TIME)
        ? (chosenCat === '2-3' 
            ? '2-3 Players Category' 
            : chosenCat === '4-6' 
              ? '4-6 Players Category' 
              : '7+ Players Category') 
        : null,
      baseTotal: pricingInfo.baseTotal,
      totalAmount: finalTotalAmount,
      payments: numericPayments,
      isAdvanceBooking: isAdvanceActive,
      advanceNonRefundable: isAdvanceActive,
      advanceAmount: isAdvanceActive ? thisEntryAdvance : 0,
      advancePayments: entryAdvancePayments,
      advanceDate: isAdvanceActive ? advanceDate : null,
      advanceMethod: entryAdvanceMethod,
      advancePercentage: isAdvanceActive
        ? (isEditingExistingAdvance && !isAdvancePoolModified ? (editingBooking.advancePercentage ?? null) : advancePercentage)
        : null,
      advanceCardUtrLast4: isAdvanceActive && advCard > 0 ? advanceCardUtrLast4.trim().toUpperCase() : '',
      advanceUpiUtrLast4: isAdvanceActive && advUpi > 0 ? advanceUpiUtrLast4.trim().toUpperCase() : '',
      advanceUtrLast4: isDigitalAdvance ? combinedAdvanceUtr : '',
      advanceProofImage: isDigitalAdvance ? (advanceProofImage || '') : '',
      ...(!isAdvanceActive && isEditingExistingAdvance
        ? {
            advancePoolOverride: 0,
            advancePoolPaymentsOverride: { Cash: 0, Card: 0, 'UPI-New Pay': 0 }
          }
        : shouldOverrideAdvancePool
          ? {
              advancePoolOverride: advanceAmountNum,
              advancePoolPaymentsOverride: numericAdvancePayments
            }
          : {}),
      status: shouldBeConfirmed ? 'Confirmed' : 'Pending'
    };

    try {
      await onSubmitBooking(bookingPayload, editingBooking?.id);
      setShowComplimentaryCategoryConfirm(false);
      onClose();
    } catch (err) {
      console.error('Booking save error:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    // Before saving any complimentary game in Escape Time, preview category to cross-verify and change before saving
    if (isComplimentary && activeVenue === VENUES.ESCAPE_TIME) {
      setShowComplimentaryCategoryConfirm(true);
      return;
    }

    await executeSubmitBooking();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-slate-900/60 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-50 border border-slate-300 rounded-2xl sm:rounded-3xl max-w-3xl lg:max-w-4xl w-full p-4 sm:p-8 shadow-2xl relative my-2 sm:my-6 overflow-hidden max-h-[96vh] sm:max-h-[92vh] flex flex-col justify-between">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 sm:pb-4 border-b border-slate-300 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className={`p-2 sm:p-3 rounded-xl sm:rounded-2xl border ${
              activeVenue === VENUES.ESCAPE_TIME 
                ? 'bg-red-100 text-red-700 border-red-300 shadow-sm' 
                : 'bg-cyan-100 text-cyan-700 border-cyan-300 shadow-sm'
            }`}>
              {editingBooking ? <Edit3 className="w-5 h-5 sm:w-6 sm:h-6" /> : activeVenue === VENUES.ESCAPE_TIME ? <Lock className="w-5 h-5 sm:w-6 sm:h-6" /> : <Gamepad2 className="w-5 h-5 sm:w-6 sm:h-6" />}
            </div>
            <div>
              <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
                <span>{editingBooking ? 'Edit Game Entry' : 'New Game Entry'}</span>
                {customerDateTotals.totalAdvancePaid > 0 && (
                  <span className="text-[11px] font-mono font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
                    Total Adv Paid: ₹{customerDateTotals.totalAdvancePaid.toLocaleString()} • Left to Collect: ₹{customerDateTotals.remainingLeftToCollect.toLocaleString()}
                  </span>
                )}
              </h2>
              <p className="text-[11px] sm:text-sm text-slate-600 font-mono font-semibold">
                {activeVenue} • Fast Entry Form
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-slate-200/80 text-slate-600 hover:text-slate-900 hover:bg-slate-300 transition-all"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4 sm:space-y-5 my-4 overflow-y-auto pr-1">
          
          {/* Customer Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            
            {/* Name */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Customer Name <span className="text-red-600">*</span>
                </label>
                {customerDateTotals.totalAdvancePaid > 0 && (
                  <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
                    Total Adv Paid: ₹{customerDateTotals.totalAdvancePaid.toLocaleString()} • Left to Collect: ₹{customerDateTotals.remainingLeftToCollect.toLocaleString()}
                  </span>
                )}
              </div>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  autoComplete="off"
                  placeholder="FULL CUSTOMER NAME"
                  value={customerName}
                  onFocus={() => {
                    if (!editingBooking && customerName.trim().length > 0) {
                      setIsNameDropdownOpen(true);
                    }
                  }}
                  onBlur={() => {
                    setTimeout(() => setIsNameDropdownOpen(false), 150);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setIsNameDropdownOpen(false);
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value.toUpperCase();
                    setCustomerName(nextVal);
                    if (!editingBooking) {
                      setIsNameDropdownOpen(nextVal.trim().length > 0);
                    }
                  }}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 focus:outline-none font-semibold shadow-sm uppercase"
                />

                {!editingBooking && isNameDropdownOpen && matchingNameSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-300 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                    <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Matching Same-Day Entry ({matchingNameSuggestions.length})
                    </div>
                    {matchingNameSuggestions.map((s) => {
                      const sTotals = getCustomerDateTotals(bookings, { customerName: s.name, phone: s.phone, date });
                      return (
                        <button
                          key={s.name}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectCustomerSuggestion(s)}
                          className="w-full px-3 py-2 text-left hover:bg-cyan-50 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">{s.name}</div>
                            {s.gameName && (
                              <div className="text-[10px] text-slate-500 truncate">
                                {s.gameName}{s.timeSlot ? ` • ${s.timeSlot}` : ''}
                              </div>
                            )}
                            {sTotals.totalAdvancePaid > 0 && (
                              <div className="text-[10px] font-mono font-bold text-emerald-700 truncate">
                                Total Adv Paid: ₹{sTotals.totalAdvancePaid.toLocaleString()} • Left to Collect: ₹{sTotals.remainingLeftToCollect.toLocaleString()}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0 font-mono text-[11px] font-bold text-cyan-800">
                            {s.phone && <div>{s.phone}</div>}
                            {s.paxCount && <div className="text-[10px] text-slate-600">{s.paxCount} Pax</div>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {!editingBooking && autoFilledFromToday && (
                <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-[11px] font-bold text-emerald-800 shadow-2xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Auto-filled matching details from today&apos;s booking</span>
                </div>
              )}
            </div>

            {/* Phone */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                Phone Number <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="tel"
                  required
                  autoComplete="off"
                  placeholder="+91 Mobile number"
                  value={phone}
                  onFocus={() => {
                    if (!editingBooking && phone.trim().length >= 3) {
                      setIsPhoneDropdownOpen(true);
                    }
                  }}
                  onBlur={() => {
                    setTimeout(() => setIsPhoneDropdownOpen(false), 150);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setIsPhoneDropdownOpen(false);
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setPhone(nextVal);
                    if (!editingBooking) {
                      setIsPhoneDropdownOpen(nextVal.trim().length >= 3);
                    }
                  }}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 focus:outline-none font-mono font-bold shadow-sm"
                />

                {!editingBooking && isPhoneDropdownOpen && matchingPhoneSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-300 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                    <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Matching Same-Day Entry ({matchingPhoneSuggestions.length})
                    </div>
                    {matchingPhoneSuggestions.map((s) => {
                      const sTotals = getCustomerDateTotals(bookings, { customerName: s.name, phone: s.phone, date });
                      return (
                        <button
                          key={s.name}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectCustomerSuggestion(s)}
                          className="w-full px-3 py-2 text-left hover:bg-cyan-50 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">{s.name}</div>
                            {s.gameName && (
                              <div className="text-[10px] text-slate-500 truncate">
                                {s.gameName}{s.timeSlot ? ` • ${s.timeSlot}` : ''}
                              </div>
                            )}
                            {sTotals.totalAdvancePaid > 0 && (
                              <div className="text-[10px] font-mono font-bold text-emerald-700 truncate">
                                Total Adv Paid: ₹{sTotals.totalAdvancePaid.toLocaleString()} • Left to Collect: ₹{sTotals.remainingLeftToCollect.toLocaleString()}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0 font-mono text-[11px] font-bold text-cyan-800">
                            {s.phone && <div>{s.phone}</div>}
                            {s.paxCount && <div className="text-[10px] text-slate-600">{s.paxCount} Pax</div>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                Email <span className="text-slate-500 font-normal lowercase">(optional)</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="email"
                  autoComplete="off"
                  placeholder="customer@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 focus:outline-none font-medium shadow-sm"
                />
              </div>
            </div>

            {/* Game Selector */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                Game Selection <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm font-bold text-slate-900 focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 focus:outline-none cursor-pointer shadow-sm"
              >
                <option value="">-- Select Game --</option>
                {currentVenueDetails.games.map((g) => (
                  <option key={g.id} value={g.name}>
                    {g.name} ({g.duration}m)
                  </option>
                ))}
              </select>
            </div>

            {/* Pax Count */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                Number of Players <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Users className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="number"
                  min="1"
                  max="50"
                  required
                  placeholder="Enter number of players"
                  value={paxCount}
                  onChange={(e) => setPaxCount(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm font-mono font-extrabold text-slate-900 placeholder-slate-400 focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none shadow-sm"
                />
              </div>
            </div>

            {/* Date & Dynamic 12-Hour Operating Hours Time Slot */}
            <div className="grid grid-cols-2 gap-2.5">
              <div 
                onClick={(e) => {
                  const inp = e.currentTarget.querySelector('input[type="date"]');
                  try { inp?.showPicker(); } catch (_) {}
                }}
                className="p-2.5 rounded-2xl bg-cyan-100/60 border border-cyan-300 cursor-pointer hover:bg-cyan-100/80 transition-all shadow-2xs"
              >
                <label className="block text-[11px] font-black text-cyan-800 mb-1 uppercase tracking-wider flex items-center gap-1 cursor-pointer">
                  <CalendarIcon className="w-3.5 h-3.5 text-cyan-700" /> Date
                </label>
                <input
                  type="date"
                  value={date}
                  onClick={(e) => { try { e.target.showPicker(); } catch (_) {} }}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setShowAllDaySlots(false);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-white border border-cyan-300 text-xs sm:text-sm font-mono font-bold text-slate-900 focus:outline-none cursor-pointer shadow-xs"
                />
              </div>
              
              <div className="p-2.5 rounded-2xl bg-amber-100/60 border border-amber-300">
                <div className="flex items-center justify-between gap-1 mb-1 flex-wrap">
                  <label className="block text-[11px] font-black text-amber-800 uppercase tracking-wider flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-amber-700" /> Time Slot (Till 12 AM)
                  </label>
                  <div className="flex items-center gap-1">
                    {!isCustomTimeMode && canToggleShowAllSlots && (
                      <button
                        type="button"
                        onClick={() => setShowAllDaySlots(prev => !prev)}
                        className="text-[10px] font-mono font-bold text-amber-900 bg-white/90 hover:bg-amber-200 border border-amber-300 px-1.5 py-0.5 rounded transition-all"
                      >
                        {showAllDaySlots ? 'Recent+Upcoming' : 'Show All'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsCustomTimeMode(!isCustomTimeMode)}
                      className="text-[10px] font-mono font-bold text-amber-900 bg-amber-200 hover:bg-amber-300 px-1.5 py-0.5 rounded transition-all"
                    >
                      {isCustomTimeMode ? 'Pick from List' : 'Custom Time'}
                    </button>
                  </div>
                </div>
                {isCustomTimeMode ? (
                  <input
                    type="text"
                    placeholder="e.g. 10:45 PM or 23:15"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs sm:text-sm font-mono font-bold text-amber-900 focus:outline-none"
                  />
                ) : (
                  <select
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs sm:text-sm font-mono font-bold text-amber-900 focus:outline-none cursor-pointer"
                  >
                    {visibleTimeSlotOptions.some(s => !s.isLate) && (
                      <optgroup label="Standard Operating Hours">
                        {visibleTimeSlotOptions.filter(s => !s.isLate).map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {visibleTimeSlotOptions.some(s => s.isLate) && (
                      <optgroup label="🌙 Extended / Late Night Slots (Till 1 AM)">
                        {visibleTimeSlotOptions.filter(s => s.isLate).map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                )}
              </div>
            </div>

            {/* Escape Room Category Bracket Switcher */}
            {activeVenue === VENUES.ESCAPE_TIME && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-amber-700" />
                    Escape Room Category Bracket
                  </label>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 border border-amber-400">
                    {offerId === 'complimentary' ? `Complimentary Category: ${currentEscapeCategory} Players` : 'Customizable'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: '2-3', label: '2-3 Players' },
                    { id: '4-6', label: '4-6 Players' },
                    { id: '7+', label: '7+ Players' }
                  ].map(cat => {
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryOverride(cat.id)}
                        className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all border ${
                          currentEscapeCategory === cat.id
                            ? 'bg-amber-600 text-white border-amber-700 shadow-md scale-95'
                            : 'bg-white text-amber-950 border-amber-300 hover:bg-amber-100'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Pricing Rate Tier Switcher (Choose between Weekday and Weekend per entry) */}
            <div className="p-3 rounded-2xl bg-slate-100/90 border border-slate-300 space-y-2 sm:col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  Pricing Rate Tier
                </label>
                <span className="text-xs font-mono font-semibold text-slate-500">
                  Default for Date: <strong className="text-slate-800">{isWeekend(date) ? 'Weekend' : 'Weekday'}</strong>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-200/80 border border-slate-300">
                <button
                  type="button"
                  onClick={() => setRateMode('weekday')}
                  className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-2 ${
                    rateMode === 'weekday'
                      ? 'bg-cyan-600 text-white shadow-md'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-300/50'
                  }`}
                >
                  <Zap className="w-4 h-4" />
                  <span>Weekday Rate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRateMode('weekend')}
                  className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-2 ${
                    rateMode === 'weekend'
                      ? 'bg-amber-600 text-white shadow-md'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-300/50'
                  }`}
                >
                  <Flame className="w-4 h-4" />
                  <span>Weekend Rate</span>
                </button>
              </div>
            </div>

          </div>

          {/* Offers Dropdown */}
          <div className="p-4 rounded-2xl bg-slate-100/90 border border-slate-300 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-amber-800">
                <Tag className="w-4 h-4 text-amber-700" />
                <span>Select Offer / Discount</span>
              </div>
              {pricingInfo.discountPercentage > 0 && offerId !== 'custom_discount' && (
                <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-amber-200 text-amber-900 border border-amber-400">
                  Ref: {referencePerson || 'Nayeem Sir'}
                </span>
              )}
            </div>

            <select
              value={offerId}
              onChange={(e) => handleOfferChange(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-xs sm:text-sm font-bold text-amber-900 focus:border-amber-600 focus:outline-none cursor-pointer shadow-sm"
            >
              {OFFERS.filter(o => !o.venue || o.venue === activeVenue).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>

            {/* Staff Game Scenario Selection (100% OFF) */}
            {offerId === 'staff_game' && (
              <div className="pt-3 space-y-3 border-t border-slate-200 mt-2 bg-indigo-50/80 p-3.5 rounded-2xl border border-indigo-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-indigo-950 uppercase tracking-wide flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                    Select Staff Game Scenario (100% OFF)
                  </span>
                  <span className="text-[10px] font-mono font-black text-indigo-800 bg-white px-2 py-0.5 rounded border border-indigo-300">
                    ₹0 Charged • 100% Free
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStaffGameScenario('customer_request');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                      staffGameScenario === 'customer_request'
                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm font-bold'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50 font-medium'
                    }`}
                  >
                    <div className="font-black">👥 Customer Requested</div>
                    <div className="text-[10px] opacity-90 mt-0.5">Staff joined group as player count was lesser</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStaffGameScenario('staff_training');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                      staffGameScenario === 'staff_training'
                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm font-bold'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50 font-medium'
                    }`}
                  >
                    <div className="font-black">🎓 Staff Training</div>
                    <div className="text-[10px] opacity-90 mt-0.5">Staff playing to learn, test, or master game</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStaffGameScenario('custom_scenario');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                      staffGameScenario === 'custom_scenario'
                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm font-bold'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50 font-medium'
                    }`}
                  >
                    <div className="font-black">✏️ Custom Scenario</div>
                    <div className="text-[10px] opacity-90 mt-0.5">Write your own custom staff scenario</div>
                  </button>
                </div>

                {/* Custom Scenario Text Box */}
                {staffGameScenario === 'custom_scenario' && (
                  <div className="pt-1">
                    <label className="block text-xs font-bold text-indigo-950 mb-1.5 uppercase tracking-wider">
                      Write Custom Staff Scenario <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. VIP guest companion, laser tag sensor testing, tournament dry run..."
                      value={staffGameCustomReason}
                      onChange={(e) => setStaffGameCustomReason(formatSentenceCaseInput(e.target.value))}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-indigo-300 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 focus:outline-none font-semibold shadow-sm"
                    />
                  </div>
                )}

                {/* Direct Reference Selector for Staff Game */}
                <div className="pt-2 border-t border-indigo-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-950 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-indigo-600" />
                      Whose Reference Approved This Staff Game?
                    </span>
                    <span className="text-[10px] font-mono font-bold text-indigo-800 bg-white px-2 py-0.5 rounded border border-indigo-300">
                      Ref: {referencePerson || 'Nayeem Sir'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setReferencePerson('Nayeem Sir')}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all ${
                        referencePerson === 'Nayeem Sir'
                          ? 'bg-indigo-600 text-white shadow-sm font-extrabold'
                          : 'bg-white text-indigo-950 hover:bg-indigo-100 border border-indigo-300'
                      }`}
                    >
                      Nayeem Sir (Default)
                    </button>

                    <button
                      type="button"
                      onClick={() => setReferencePerson('Khaja Sir')}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all ${
                        referencePerson === 'Khaja Sir'
                          ? 'bg-indigo-600 text-white shadow-sm font-extrabold'
                          : 'bg-white text-indigo-950 hover:bg-indigo-100 border border-indigo-300'
                      }`}
                    >
                      Khaja Sir
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (referencePerson === 'Nayeem Sir' || referencePerson === 'Khaja Sir') {
                          setReferencePerson('');
                        }
                      }}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all ${
                        referencePerson !== 'Nayeem Sir' && referencePerson !== 'Khaja Sir'
                          ? 'bg-indigo-600 text-white shadow-sm font-extrabold'
                          : 'bg-white text-indigo-950 hover:bg-indigo-100 border border-indigo-300'
                      }`}
                    >
                      ✏️ Custom Ref
                    </button>
                  </div>

                  {referencePerson !== 'Nayeem Sir' && referencePerson !== 'Khaja Sir' && (
                    <div className="pt-1">
                      <input
                        type="text"
                        placeholder="Type reference person name (e.g. Director, Manager Name)..."
                        value={referencePerson}
                        onChange={(e) => setReferencePerson(formatSentenceCaseInput(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-600 focus:outline-none font-semibold shadow-sm"
                      />
                    </div>
                  )}

                  {referencePerson === 'Khaja Sir' && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 flex items-center gap-2 font-bold shadow-sm">
                      <Camera className="w-4 h-4 text-amber-800 flex-shrink-0" />
                      <span>📸 Mandatory: Take screenshot of Khaja Sir approval and attach in closing message.</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Custom Discount Reason and Percentage */}
            {offerId === 'custom_discount' && (
              <div className="pt-3 space-y-3 border-t border-slate-200 mt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    Custom Discount Reason <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Enter custom reason (e.g. Regular customer, Group negotiation, etc.)"
                    value={customDiscountReason}
                    onChange={(e) => setCustomDiscountReason(formatSentenceCaseInput(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:border-amber-600 focus:ring-2 focus:ring-amber-100 focus:outline-none font-semibold shadow-sm"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Discount Percentage (%) <span className="text-red-600">*</span>
                    </label>
                    <span className="text-xs font-mono font-bold text-amber-700">
                      {customDiscountPercentage || 0}% OFF
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      required
                      placeholder="e.g. 50 or 100"
                      value={customDiscountPercentage}
                      onChange={(e) => setCustomDiscountPercentage(e.target.value)}
                      className="w-32 px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm font-mono font-bold text-slate-900 focus:border-amber-600 focus:outline-none shadow-sm"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {['10', '20', '30', '50', '100'].map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setCustomDiscountPercentage(p)}
                          className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-mono font-bold border transition-all ${
                            customDiscountPercentage === p
                              ? 'bg-amber-600 text-white border-amber-600 shadow-md'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {p}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Custom Note for any selected offer or booking */}
            {offerId !== 'custom_discount' && (
              <div className="pt-2 border-t border-slate-200 mt-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider flex items-center justify-between">
                  <span>Custom Note / Remarks (Optional)</span>
                  <span className="text-[10px] font-mono font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                    Auto-populates in Sales & Closing
                  </span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. 2 players website booking + 1 player cash add-on, special customer note..."
                  value={customNote}
                  onChange={(e) => setCustomNote(formatSentenceCaseInput(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:border-amber-600 focus:ring-2 focus:ring-amber-100 focus:outline-none font-semibold shadow-sm"
                />
              </div>
            )}
          </div>

          {/* Reference Approval Selector when discount or special offer selected — NOT for custom notes, custom reason, or staff game (which has its own dedicated selector) */}
          {(
            offerId !== 'none' && 
            offerId !== 'district_app' && 
            offerId !== 'website_booking' && 
            offerId !== 'activity_kids' && 
            offerId !== 'custom_discount' &&
            offerId !== 'staff_game'
          ) && (
            <div className="p-4 rounded-2xl bg-amber-100/80 border border-amber-300 space-y-2.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between font-bold text-amber-900">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  Whose Reference Approved This Discount? (Default: Nayeem Sir)
                </span>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-amber-200 border border-amber-400 text-amber-950">
                  Ref: {referencePerson || 'Nayeem Sir'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setReferencePerson('Nayeem Sir')}
                  className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-bold font-mono transition-all ${
                    referencePerson === 'Nayeem Sir'
                      ? 'bg-amber-600 text-white shadow-md font-extrabold scale-95'
                      : 'bg-white text-amber-900 hover:bg-amber-200 border border-amber-300'
                  }`}
                >
                  Nayeem Sir (Default)
                </button>
                <button
                  type="button"
                  onClick={() => setReferencePerson('Khaja Sir')}
                  className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-bold font-mono transition-all ${
                    referencePerson === 'Khaja Sir'
                      ? 'bg-amber-600 text-white shadow-md font-extrabold scale-95'
                      : 'bg-white text-amber-900 hover:bg-amber-200 border border-amber-300'
                  }`}
                >
                  Khaja Sir
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (referencePerson === 'Nayeem Sir' || referencePerson === 'Khaja Sir') {
                      setReferencePerson('');
                    }
                  }}
                  className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-bold font-mono transition-all ${
                    referencePerson !== 'Nayeem Sir' && referencePerson !== 'Khaja Sir'
                      ? 'bg-amber-600 text-white shadow-md font-extrabold scale-95'
                      : 'bg-white text-amber-900 hover:bg-amber-200 border border-amber-300'
                  }`}
                >
                  ✏️ Custom Ref
                </button>
              </div>

              {referencePerson !== 'Nayeem Sir' && referencePerson !== 'Khaja Sir' && (
                <div className="pt-1">
                  <input
                    type="text"
                    placeholder="Enter reference person name (e.g. Director, Manager Name)..."
                    value={referencePerson}
                    onChange={(e) => setReferencePerson(formatSentenceCaseInput(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-amber-400 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:border-amber-600 focus:outline-none font-semibold shadow-sm"
                  />
                </div>
              )}

              {referencePerson === 'Khaja Sir' && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs sm:text-sm text-amber-950 flex items-center gap-2 font-bold shadow-sm">
                  <Camera className="w-4 h-4 text-amber-800 flex-shrink-0" />
                  <span>📸 Mandatory: Take a screenshot of Khaja Sir reference approval and attach in closing message.</span>
                </div>
              )}
            </div>
          )}

          {/* Pricing Calculation Display */}
          <div className="p-4 rounded-2xl bg-slate-100/90 border border-slate-300">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-800">
                <Calculator className="w-4 h-4 text-cyan-700" />
                <span>Auto-Pricing Engine</span>
              </div>
              <span className={`text-[10px] sm:text-xs font-mono font-bold px-2.5 py-1 rounded-full ${
                pricingInfo.isWeekend ? 'bg-amber-200 text-amber-900 border border-amber-400' : 'bg-cyan-200 text-cyan-900 border border-cyan-400'
              }`}>
                {pricingInfo.dayType}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2.5 text-center">
              <div className="p-2.5 rounded-xl bg-white border border-slate-300 shadow-sm">
                <div className="text-[10px] sm:text-xs text-slate-600 font-bold uppercase">Rate/Player</div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 font-mono mt-0.5">₹{pricingInfo.ratePerPax}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-300 shadow-sm">
                <div className="text-[10px] sm:text-xs text-slate-600 font-bold uppercase">Base Total</div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 font-mono mt-0.5">₹{pricingInfo.baseTotal.toLocaleString()}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-300 shadow-sm">
                <div className="text-[10px] sm:text-xs text-amber-700 font-bold uppercase">Discount</div>
                <div className="text-xs sm:text-sm font-extrabold text-amber-700 font-mono mt-0.5">-₹{pricingInfo.discountAmount.toLocaleString()}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-100/90 border border-emerald-300 shadow-sm">
                <div className="text-[10px] sm:text-xs text-emerald-800 font-extrabold uppercase">Final Total</div>
                <div className="text-sm sm:text-base font-black text-emerald-800 font-mono mt-0.5">₹{finalTotalAmount.toLocaleString()}</div>
              </div>
            </div>
          </div>

          {/* Booking Payment Mode Toggles: Pending vs Shortcut-Enabled Advance Booking */}
          {!isFreeGame && (
            <div className="space-y-3">
              <div className={`grid grid-cols-1 ${showAdvanceOption ? 'sm:grid-cols-2' : ''} gap-3`}>
                <label className={`p-3.5 rounded-2xl border flex items-center justify-between flex-wrap gap-2 cursor-pointer text-xs sm:text-sm font-bold transition-all ${
                  isPendingBooking
                    ? 'bg-amber-100 border-amber-400 text-amber-950 shadow-sm'
                    : 'bg-amber-50/70 border-amber-200 text-amber-900 hover:bg-amber-100/70'
                }`}>
                  <span className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={isPendingBooking}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsPendingBooking(checked);
                        if (checked) setIsAdvanceBooking(false);
                      }}
                      className="w-4 h-4 rounded bg-white border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    <Clock3 className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Save as Pending Game (Collect Payment Later)</span>
                  </span>
                  {!showAdvanceOption && (
                    <span
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-bold text-amber-800/90 bg-white/85 px-2 py-1 rounded-lg border border-amber-300/80 shadow-2xs"
                    >
                      <span>Advance:</span>
                      <kbd className="px-1 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 font-black">Ctrl</kbd>
                      <span>+</span>
                      <kbd className="px-1 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 font-black">Alt</kbd>
                      <span>+</span>
                      <kbd className="px-1 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 font-black">P</kbd>
                    </span>
                  )}
                </label>

                {showAdvanceOption && (
                  <label className={`p-3.5 rounded-2xl border flex items-center gap-3 cursor-pointer text-xs sm:text-sm font-bold transition-all ${
                    isAdvanceBooking
                      ? 'bg-emerald-100 border-emerald-500 text-emerald-950 shadow-sm'
                      : 'bg-emerald-50/70 border-emerald-300 text-emerald-900 hover:bg-emerald-100/70'
                  }`}>
                    <input
                      type="checkbox"
                      checked={isAdvanceBooking}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsAdvanceBooking(checked);
                        if (checked) {
                          setIsPendingBooking(false);
                          if (!advanceDate) setAdvanceDate(getLocalDateString());
                        }
                      }}
                      className="w-4 h-4 rounded bg-white border-emerald-500 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Advance Booking Payment (Saved as Pending Until Full Balance Paid)</span>
                  </label>
                )}
              </div>

              {/* Advance Booking Payment Panel */}
              {showAdvanceOption && isAdvanceBooking && (
                <div className="p-4 rounded-2xl bg-emerald-50/90 border-2 border-emerald-400 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-emerald-200">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      <span className="text-xs sm:text-sm font-black text-emerald-950 uppercase tracking-wide">
                        Advance Booking Payment Details
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-700 text-white shadow-2xs">
                      Advance Booking Payment • Saved as Pending Until Complete Balance Paid
                    </span>
                  </div>

                  {customerAdvanceSummary.siblingsAdvanceTotal > 0 && (
                    <div className="p-2.5 rounded-xl bg-cyan-50 border border-cyan-300 text-[11px] font-bold text-cyan-950">
                      {editingBooking
                        ? `Combined Advance Across Customer's Games on ${date}: This Game ₹${(Number(editingBooking.advanceAmount) || 0).toLocaleString()} + Other Games ₹${customerAdvanceSummary.siblingsAdvanceTotal.toLocaleString()} (Editing total pool rebalances across all games)`
                        : `Other games on ${date} already have ₹${customerAdvanceSummary.siblingsAdvanceTotal.toLocaleString()} advance. Enter the combined total advance here to rebalance across all games on save.`}
                    </div>
                  )}

                  {/* Advance Date & Multi-Payment Split Advance Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div
                      onClick={(e) => {
                        const inp = e.currentTarget.querySelector('input[type="date"]');
                        try { inp?.showPicker(); } catch (_) {}
                      }}
                      className="p-3 rounded-xl bg-white border border-emerald-300 cursor-pointer"
                    >
                      <label className="block text-[11px] font-black text-emerald-900 mb-1 uppercase tracking-wider flex items-center gap-1 cursor-pointer">
                        <CalendarIcon className="w-3.5 h-3.5 text-emerald-700" /> Advance Paid Date <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={advanceDate}
                        onClick={(e) => { try { e.target.showPicker(); } catch (_) {} }}
                        onChange={(e) => setAdvanceDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-emerald-50/50 border border-emerald-200 text-xs sm:text-sm font-mono font-bold text-slate-900 focus:outline-none cursor-pointer"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-emerald-300 space-y-2 sm:col-span-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <label className="text-[11px] font-black text-emerald-900 uppercase tracking-wider">
                          Advance Split Payment (₹) <span className="text-red-600">*</span>
                        </label>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-mono font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                            Bill: ₹{finalTotalAmount.toLocaleString()}
                          </span>
                          <span className="text-[11px] font-mono font-black text-emerald-950 bg-emerald-200 px-2 py-0.5 rounded">
                            Advance Paid Total: ₹{advanceAmountNum.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Quick % Presets + 100% Method Auto-Fill Pills */}
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-1 flex-wrap">
                          {[15, 20, 25, 50].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                const targetKey = lastAdvanceMethod || 'UPI-New Pay';
                                setIsAdvancePoolModified(true);
                                setAdvancePercentage(pct);
                                setAdvancePayments({
                                  Cash: '',
                                  Card: '',
                                  'UPI-New Pay': '',
                                  [targetKey]: finalTotalAmount > 0 ? String(Math.round((finalTotalAmount * pct) / 100)) : ''
                                });
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-extrabold border transition-all ${
                                advancePercentage === pct
                                  ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                  : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1 flex-wrap">
                          {ADVANCE_METHODS.map((method) => (
                            <button
                              key={method}
                              type="button"
                              onClick={() => {
                                setIsAdvancePoolModified(true);
                                setAdvancePercentage(null);
                                setLastAdvanceMethod(method);
                                setAdvancePayments({
                                  Cash: '',
                                  Card: '',
                                  'UPI-New Pay': '',
                                  [method]: finalTotalAmount > 0 ? String(finalTotalAmount) : ''
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-800 hover:text-emerald-950 border border-slate-300 hover:border-emerald-400 text-[10px] sm:text-[11px] font-mono font-bold transition-all"
                            >
                              100% {method === 'UPI-New Pay' ? 'UPI' : method}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 3 Advance Split Inputs: Cash, Card, UPI-New Pay */}
                      <div className="grid grid-cols-3 gap-2">
                        {ADVANCE_METHODS.map((method) => (
                          <div key={method} className="bg-slate-50 p-2 rounded-lg border border-emerald-200">
                            <label className="block text-[10px] font-black text-emerald-900 truncate mb-1">
                              {method} (₹)
                            </label>
                            <input
                              type="number"
                              min="0"
                              placeholder="0"
                              value={advancePayments[method]}
                              onChange={(e) => {
                                setIsAdvancePoolModified(true);
                                setAdvancePercentage(null);
                                setLastAdvanceMethod(method);
                                setAdvancePayments((prev) => ({
                                  ...prev,
                                  [method]: e.target.value
                                }));
                              }}
                              onWheel={(e) => e.target.blur()}
                              className="w-full px-2.5 py-1.5 rounded-md bg-white border border-emerald-300 text-xs sm:text-sm font-mono font-black text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </div>
                        ))}
                      </div>

                      {advanceMethodSummaryText && (
                        <div className="text-[11px] font-mono font-bold text-emerald-900">
                          Advance Split: {advanceMethodSummaryText}
                        </div>
                      )}

                      {excessCarryForwardOut > 0 && (
                        <div className="p-2 rounded-lg bg-amber-50 border border-amber-300 text-[11px] font-bold text-amber-900 leading-snug">
                          ₹{finalTotalAmount.toLocaleString()} covers this game • ₹{excessCarryForwardOut.toLocaleString()} excess advance will automatically carry forward to {customerName.trim() || 'this customer'}&apos;s next game on {date}.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card / UPI 4-Digit UTR(s) & Optional Proof Upload */}
                  {(advCard > 0 || advUpi > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                      <div className="p-3 rounded-xl bg-white border border-emerald-300 space-y-2.5">
                        {advCard > 0 && (
                          <div className="space-y-1">
                            <label className="block text-[11px] font-black text-emerald-950 uppercase tracking-wider">
                              Card UTR Last 4 Digits <span className="text-red-600">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={4}
                              placeholder="e.g. 1234"
                              value={advanceCardUtrLast4}
                              onChange={(e) => setAdvanceCardUtrLast4(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-emerald-300 text-sm font-mono font-black tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:font-medium placeholder-slate-400 focus:border-emerald-600 focus:outline-none uppercase"
                            />
                          </div>
                        )}
                        {advUpi > 0 && (
                          <div className="space-y-1">
                            <label className="block text-[11px] font-black text-emerald-950 uppercase tracking-wider">
                              UPI UTR Last 4 Digits <span className="text-red-600">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={4}
                              placeholder="e.g. 4829"
                              value={advanceUpiUtrLast4}
                              onChange={(e) => setAdvanceUpiUtrLast4(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-emerald-300 text-sm font-mono font-black tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:font-medium placeholder-slate-400 focus:border-emerald-600 focus:outline-none uppercase"
                            />
                          </div>
                        )}
                        <p className="text-[11px] font-semibold text-emerald-800">
                          Enter last 4 digits ONLY of Card/UPI UTR ID (for closing verification)
                        </p>
                      </div>

                      <div className="p-3 rounded-xl bg-white border border-emerald-300 space-y-2">
                        <label className="block text-[11px] font-black text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                          <span>UTR / Payment Screenshot</span>
                        </label>
                        <input
                          ref={advancePhotoInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleAdvancePhotoChange}
                          className="hidden"
                        />

                        {advanceProofImage ? (
                          <div className="flex items-center gap-3">
                            <img
                              src={advanceProofImage}
                              alt="Advance Payment Proof"
                              onClick={() => setShowAdvanceProofPreview(true)}
                              className="w-14 h-14 object-cover rounded-lg border border-emerald-300 cursor-pointer hover:opacity-90 shrink-0 shadow-2xs"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => setShowAdvanceProofPreview(true)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-[11px] font-bold border border-emerald-300"
                              >
                                <Eye className="w-3 h-3" /> View Full
                              </button>
                              <button
                                type="button"
                                onClick={() => advancePhotoInputRef.current?.click()}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold border border-slate-300"
                              >
                                <Upload className="w-3 h-3" /> Replace Photo
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdvanceProofImage('');
                                  if (advancePhotoInputRef.current) advancePhotoInputRef.current.value = '';
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold border border-red-200"
                              >
                                <Trash2 className="w-3 h-3" /> Remove Photo
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={compressingAdvanceProof}
                            onClick={() => advancePhotoInputRef.current?.click()}
                            className="w-full py-2 px-3 rounded-lg border border-dashed border-emerald-400 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 text-xs font-bold flex items-center justify-center gap-2 transition-all"
                          >
                            <Upload className="w-4 h-4 text-emerald-700" />
                            <span>{compressingAdvanceProof ? 'Compressing image...' : 'Choose Screenshot / Photo'}</span>
                          </button>
                        )}
                        <p className="text-[11px] font-semibold text-slate-600">
                          Upload UTR / Payment Screenshot (Optional — visible to night closing staff)
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Live Balance Summary */}
                  <div className="p-3 rounded-xl bg-white border border-emerald-300 flex items-center justify-between flex-wrap gap-2">
                    <div className="text-xs font-bold text-slate-700">
                      {isEditingExistingAdvance && !isAdvancePoolModified && customerAdvanceSummary.siblingsAdvanceTotal > 0 ? (
                        <>
                          This Game&apos;s Advance Share: <span className="font-mono font-black text-emerald-700">₹{thisEntryAdvance.toLocaleString()}</span>
                          <span className="text-[11px] text-slate-500 ml-1">(Combined Pool: ₹{advanceAmountNum.toLocaleString()})</span>
                        </>
                      ) : (
                        <>
                          Advance Paid: <span className="font-mono font-black text-emerald-700">₹{thisEntryAdvance.toLocaleString()}</span>
                        </>
                      )}
                      <span className="mx-2 text-slate-300">•</span>
                      <span>Remaining Balance Due on Game Day:</span>
                    </div>
                    <span className="text-sm font-mono font-black text-amber-800 bg-amber-100 px-3 py-1 rounded-lg border border-amber-300">
                      ₹{balanceDueOnGameDay.toLocaleString()}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Split Payment Section */}
          <div className={`p-4 rounded-2xl bg-slate-100/90 border transition-all ${
            isAdvanceActive || hasCarryForward
              ? 'border-emerald-300 bg-emerald-50/40'
              : isPendingBooking
                ? 'opacity-80 border-amber-300 bg-amber-50'
                : 'border-slate-300'
          }`}>
            {hasCarryForward && (
              <div className="mb-3 p-3 rounded-xl bg-gradient-to-r from-emerald-100 to-cyan-100 border border-emerald-400 text-xs font-bold text-emerald-950 flex items-start gap-2 shadow-2xs">
                <Zap className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  ⚡ Auto-Carry Forward Advance Detected: ₹{availableCarryForward.amount.toLocaleString()} unused from {(customerName.trim() || 'this customer')}&apos;s advance (paid {availableCarryForward.advanceDate || 'earlier'} via {availableCarryForward.advanceMethod || 'Advance'}{availableCarryForward.advanceUtrLast4 ? ` • ****${availableCarryForward.advanceUtrLast4}` : ''}) — ₹{autoAppliedCarryForward.toLocaleString()} will automatically apply when you save!
                </span>
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800 flex-wrap">
                <CreditCard className="w-4 h-4 text-cyan-700" />
                <span>{isAdvanceActive || hasCarryForward ? 'Game-Day Balance Payment Entry' : 'Split Payment Entry'}</span>
                {isAdvanceActive && (
                  <span className="text-[11px] font-mono font-black px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950 border border-amber-400">
                    Balance Due on Game Day: ₹{balanceDueOnGameDay.toLocaleString()}
                  </span>
                )}
                {hasCarryForward && (
                  <span className="text-[11px] font-mono font-black px-2.5 py-0.5 rounded-full bg-emerald-200 text-emerald-950 border border-emerald-400">
                    Remaining After Carry-Forward: ₹{balanceAfterCarryForward.toLocaleString()}
                  </span>
                )}
              </div>
              {!isFreeGame && (
                <div className="text-xs text-slate-600 font-semibold flex items-center gap-1 flex-wrap">
                  <span>Auto Fill:</span>
                  {PAYMENT_METHODS.map(m => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleAutoFillSplit(m)}
                      className="px-2 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-200 text-[10px] sm:text-xs text-slate-800 font-mono font-bold transition-all shadow-sm"
                    >
                      100% {m.split(' ')[0]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Payment Fields */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {PAYMENT_METHODS.map((method) => (
                <div key={method} className="bg-white p-2.5 rounded-xl border border-slate-300 shadow-sm">
                  <label className="block text-[11px] sm:text-xs font-bold text-slate-700 truncate mb-1">
                    {method} (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isFreeGame}
                    placeholder={isFreeGame ? '₹0 (Free)' : isAdvanceActive ? '₹0 if paid on game day' : 'Enter amount'}
                    value={isFreeGame ? '' : payments[method]}
                    onChange={(e) => handlePaymentChange(method, e.target.value)}
                    onWheel={(e) => e.target.blur()}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs sm:text-sm font-mono font-bold text-slate-900 placeholder-slate-400 focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:opacity-50"
                  />
                </div>
              ))}
            </div>

            {/* Verification Bar */}
            <div className={`mt-3.5 p-3.5 rounded-xl border flex items-center justify-between transition-all ${
              isStaffGame
                ? 'bg-indigo-100 border-indigo-300 text-indigo-950'
                : isComplimentary
                  ? 'bg-purple-100 border-purple-300 text-purple-950'
                  : isAdvanceActive
                    ? (isAdvanceValid && isAdvanceFullySettled)
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-950'
                      : 'bg-amber-100 border-amber-300 text-amber-950'
                    : hasCarryForward
                      ? (isCarryForwardSplitValid && isCarryForwardFullySettled)
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-950'
                        : 'bg-amber-100 border-amber-300 text-amber-950'
                      : isExactMatch
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-950'
                        : 'bg-amber-100 border-amber-300 text-amber-950'
            }`}>
              <div className="flex items-center gap-2.5">
                {isStaffGame ? (
                  <UserCheck className="w-5 h-5 text-indigo-700 shrink-0" />
                ) : isComplimentary ? (
                  <Gift className="w-5 h-5 text-purple-700 shrink-0" />
                ) : (isAdvanceActive ? (isAdvanceValid && isAdvanceFullySettled) : hasCarryForward ? (isCarryForwardSplitValid && isCarryForwardFullySettled) : isExactMatch) ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                )}
                <div>
                  <div className="text-xs sm:text-sm font-extrabold font-mono">
                    {isStaffGame
                      ? `STAFF GAME (100% OFF) - ₹0 PAYMENT COLLECTED${activeVenue === VENUES.ESCAPE_TIME ? ` [${currentEscapeCategory} Category]` : ''}`
                      : isComplimentary
                        ? `COMPLIMENTARY GAME (UNDER 5 YEARS) - NO PAYMENT COLLECTED${activeVenue === VENUES.ESCAPE_TIME ? ` [${currentEscapeCategory} Category]` : ''}`
                        : isAdvanceActive
                          ? !isAdvanceAmountValid
                            ? 'ENTER VALID ADVANCE AMOUNT (GREATER THAN ₹0)'
                            : !isAdvanceDateValid
                              ? 'SELECT ADVANCE PAID DATE'
                              : !isAdvanceUtrValid
                                ? `ENTER LAST 4 DIGITS OF ${!isCardUtrValid && !isUpiUtrValid ? 'CARD & UPI' : !isCardUtrValid ? 'CARD' : 'UPI'} UTR / REF ID`
                                : !isAdvanceSplitValid
                                  ? `GAME-DAY SPLIT EXCEEDS BALANCE DUE BY ₹${(splitTotal - balanceDueOnGameDay).toLocaleString()}`
                                  : isAdvanceFullySettled
                                    ? (excessCarryForwardOut > 0
                                      ? `FULL PAYMENT SETTLED — SAVED AS CONFIRMED (₹${excessCarryForwardOut.toLocaleString()} EXCESS CARRIES FORWARD)`
                                      : 'FULL PAYMENT SETTLED — SAVED AS CONFIRMED')
                                    : 'ADVANCE COLLECTED — SAVED AS PENDING'
                          : hasCarryForward
                            ? !isCarryForwardSplitValid
                              ? `SPLIT EXCEEDS REMAINING BALANCE AFTER ADVANCE BY ₹${(splitTotal - balanceAfterCarryForward).toLocaleString()}`
                              : isCarryForwardFullySettled
                                ? 'FULL PAYMENT SETTLED — SAVED AS CONFIRMED'
                                : 'ADVANCE COLLECTED — SAVED AS PENDING'
                            : isExactMatch
                              ? 'EXACT MATCH - READY TO SAVE'
                              : isPendingBooking
                                ? 'PENDING ENTRY - COLLECT PAYMENT LATER'
                                : remainingAmount > 0
                                  ? `UNPAID: ₹${remainingAmount.toLocaleString()}`
                                  : `OVERPAID: ₹${Math.abs(remainingAmount).toLocaleString()}`}
                  </div>
                  <div className="text-[10px] sm:text-xs text-slate-700 font-mono font-semibold mt-0.5">
                    {isAdvanceActive
                      ? isAdvanceFullySettled
                        ? `Advance Paid: ₹${Math.min(thisEntryAdvance, finalTotalAmount).toLocaleString()} • Game-Day Paid: ₹${splitTotal.toLocaleString()} / Bill: ₹${finalTotalAmount.toLocaleString()}`
                        : `Advance Paid: ₹${thisEntryAdvance.toLocaleString()} • Remaining Balance Due: ₹${Math.max(0, balanceDueOnGameDay - splitTotal).toLocaleString()} — Excluded from Total Sale until full payment`
                      : hasCarryForward
                        ? isCarryForwardFullySettled
                          ? `Carry-Forward Applied: ₹${autoAppliedCarryForward.toLocaleString()} • Game-Day Paid: ₹${splitTotal.toLocaleString()} / Bill: ₹${finalTotalAmount.toLocaleString()}`
                          : `Advance Paid: ₹${autoAppliedCarryForward.toLocaleString()} • Remaining Balance Due: ₹${Math.max(0, balanceAfterCarryForward - splitTotal).toLocaleString()} — Excluded from Total Sale until full payment`
                        : `Split Paid: ₹${splitTotal.toLocaleString()} / Target Total: ₹${finalTotalAmount.toLocaleString()}`}
                  </div>
                </div>
              </div>
            </div>

            {Boolean(
              Number(payments['Prepaid by District']) > 0 ||
              Number(payments['Razorpay (Website Bookings)']) > 0 ||
              Number(payments['Activity Kids']) > 0
            ) && (
              <div className="mt-3 p-3 bg-purple-50 border border-purple-300 rounded-xl text-xs sm:text-sm text-purple-950 flex items-center gap-2 font-bold shadow-sm">
                <Camera className="w-4 h-4 text-purple-700 flex-shrink-0" />
                <span>📸 Attach booking / payment screenshots in closing.</span>
              </div>
            )}
          </div>

          {/* Complimentary Game Category Bracket Preview Before Saving (Escape Time) */}
          {isComplimentary && activeVenue === VENUES.ESCAPE_TIME && (
            <div className="p-4 rounded-2xl bg-purple-100/90 border-2 border-purple-400 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-purple-800" />
                  <span className="text-xs sm:text-sm font-black text-purple-950 uppercase tracking-wide">
                    Category Bracket Preview (Escape Time)
                  </span>
                </div>
                <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-purple-700 text-white shadow-sm">
                  Selected: {currentEscapeCategory} Players Category
                </span>
              </div>
              <p className="text-xs text-purple-900 font-semibold">
                Cross-verify category before saving. Tap below to change if needed:
              </p>
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                {[
                  { id: '2-3', label: '2-3 Players' },
                  { id: '4-6', label: '4-6 Players' },
                  { id: '7+', label: '7+ Players' }
                ].map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryOverride(cat.id)}
                    className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition-all border flex items-center justify-center gap-1.5 ${
                      currentEscapeCategory === cat.id
                        ? 'bg-purple-700 text-white border-purple-800 shadow-md scale-[1.02] ring-2 ring-purple-400'
                        : 'bg-white text-purple-950 border-purple-300 hover:bg-purple-50'
                    }`}
                  >
                    {currentEscapeCategory === cat.id && <CheckCircle2 className="w-4 h-4 text-purple-200" />}
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="pt-3 flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 hover:text-slate-900 bg-slate-200/80 hover:bg-slate-300 border border-slate-300 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit || submitting}
              className={`px-6 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white transition-all shadow-md flex items-center gap-2 ${
                canSubmit && !submitting
                  ? isStaffGame
                    ? 'bg-indigo-600 hover:bg-indigo-700 active:scale-95'
                    : isComplimentary
                      ? 'bg-purple-600 hover:bg-purple-700 active:scale-95'
                  : isAdvanceActive
                    ? (isAdvanceFullySettled
                      ? 'bg-emerald-600 hover:bg-emerald-700 active:scale-95'
                      : 'bg-amber-600 hover:bg-amber-700 active:scale-95')
                    : hasCarryForward && !isPendingBooking
                      ? (isCarryForwardFullySettled
                        ? 'bg-emerald-600 hover:bg-emerald-700 active:scale-95'
                        : 'bg-amber-600 hover:bg-amber-700 active:scale-95')
                      : isPendingBooking
                        ? 'bg-amber-600 hover:bg-amber-700 active:scale-95'
                        : 'bg-emerald-600 hover:bg-emerald-700 active:scale-95'
                  : 'bg-slate-300 text-slate-500 cursor-not-allowed border border-slate-400'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isStaffGame
                  ? 'Submit Staff Game (100% OFF)'
                  : isComplimentary
                    ? 'Submit Complimentary Game'
                    : isAdvanceActive
                      ? (isAdvanceFullySettled ? 'Confirm & Save Full Payment' : 'Save Pending Advance Entry')
                      : hasCarryForward && !isPendingBooking
                        ? (isCarryForwardFullySettled ? 'Confirm & Save Full Payment' : 'Save Pending Advance Entry')
                        : isPendingBooking
                          ? 'Save Pending Game'
                          : editingBooking
                            ? 'Update Game Entry'
                            : 'Submit & Save Game'}
              </span>
            </button>
          </div>

        </form>

      </div>

      {/* Advance Proof Lightbox Preview */}
      {showAdvanceProofPreview && advanceProofImage && (
        <div
          onClick={() => setShowAdvanceProofPreview(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl border border-slate-300 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="text-sm font-black text-slate-900">
                Advance Payment Proof ({derivedAdvanceMethod || 'Advance'}{combinedAdvanceUtr ? ` • UTR ****${combinedAdvanceUtr}` : ''})
              </span>
              <button
                type="button"
                onClick={() => setShowAdvanceProofPreview(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex justify-center bg-slate-100 rounded-xl p-2">
              <img src={advanceProofImage} alt="Advance Payment Proof Full" className="max-w-full max-h-[70vh] object-contain rounded-lg" />
            </div>
          </div>
        </div>
      )}

      {/* Category Cross-Verification Modal Before Saving Complimentary Game (Escape Time) */}
      {showComplimentaryCategoryConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border-2 border-purple-500 space-y-5 relative">
            <div className="flex items-center justify-between border-b border-purple-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-purple-100 text-purple-700 border border-purple-300">
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                    Cross-Verify Category Bracket
                  </h3>
                  <span className="text-[11px] font-mono font-bold text-purple-700 uppercase tracking-wider">
                    Escape Time • Complimentary Game
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowComplimentaryCategoryConfirm(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-purple-50 p-3.5 rounded-2xl border border-purple-200 space-y-1.5 text-xs">
              <div className="font-bold text-purple-950 flex justify-between">
                <span>Room: <strong>{gameName}</strong></span>
                <span>Date: <strong>{date}</strong></span>
              </div>
              <div className="font-medium text-purple-900">
                Customer: <strong>{customerName || 'Complimentary Guest'}</strong> ({phone || 'No phone'})
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-black text-slate-800 uppercase tracking-wider">
                Cross-Verify Category Bracket (Tap to Change):
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: '2-3', label: '2-3 Players' },
                  { id: '4-6', label: '4-6 Players' },
                  { id: '7+', label: '7+ Players' }
                ].map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryOverride(cat.id)}
                    className={`py-3 px-2 rounded-2xl text-xs sm:text-sm font-black transition-all border flex flex-col items-center justify-center gap-1 ${
                      currentEscapeCategory === cat.id
                        ? 'bg-purple-700 text-white border-purple-800 shadow-lg scale-95 ring-2 ring-purple-300'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-purple-50'
                    }`}
                  >
                    <span>{cat.label}</span>
                    {currentEscapeCategory === cat.id ? (
                      <span className="text-[10px] font-mono font-bold text-purple-200">Selected ✓</span>
                    ) : (
                      <span className="text-[10px] font-mono text-slate-400">Tap to pick</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-purple-100/70 border border-purple-300 text-xs text-purple-950 font-bold flex items-center justify-between">
              <span>Saving under:</span>
              <span className="font-mono text-purple-900 font-black px-2.5 py-0.5 bg-white rounded border border-purple-300">
                {currentEscapeCategory} Players Category
              </span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowComplimentaryCategoryConfirm(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-all"
              >
                Back / Change
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => executeSubmitBooking(currentEscapeCategory)}
                className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white bg-purple-700 hover:bg-purple-800 active:scale-95 transition-all shadow-md flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm & Save Game</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
