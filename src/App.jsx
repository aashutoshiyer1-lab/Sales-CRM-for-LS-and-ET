import React, { useState, useEffect } from 'react';
import { VENUES } from './config/venueData';
import { 
  subscribeBookings, 
  subscribePriceOverrides,
  subscribeManualDiscounts,
  saveBooking, 
  updateBooking, 
  deleteBooking, 
  saveManualDiscount,
  deleteManualDiscount,
  resetAllBookings,
  deduplicateBookings
} from './config/firebase';
import { Navbar } from './components/Navbar';
import { LoginView } from './components/LoginView';
import { VenueSelectionView } from './components/VenueSelectionView';
import { CalendarDashboard } from './components/CalendarDashboard';
import { SalesDashboard } from './components/SalesDashboard';
import { ClosingReportDashboard } from './components/ClosingReportDashboard';
import { BookingModal } from './components/BookingModal';
import { BookingDetailModal } from './components/BookingDetailModal';
import { reconcileCustomerAdvanceCarryForward } from './utils/advanceCarryForward';

export function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return localStorage.getItem('crm_logged_in') === 'true';
  });

  const [currentView, setCurrentView] = useState(() => {
    const savedLoggedIn = localStorage.getItem('crm_logged_in') === 'true';
    const savedView = localStorage.getItem('crm_current_view');
    if (!savedLoggedIn) return 'login';
    return savedView || 'venue_select';
  });

  const [activeVenue, setActiveVenue] = useState(() => {
    return localStorage.getItem('crm_active_venue') || VENUES.ESCAPE_TIME;
  });

  // Initialize with cached bookings immediately for 0ms instant load, updated live via RTDB
  const [bookings, setBookings] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_cached_bookings');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  // Real-time synced manual discounts for Closing Report
  const [manualDiscounts, setManualDiscounts] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_cached_manual_discounts');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [selectedSlotInfo, setSelectedSlotInfo] = useState({});
  const [editingBooking, setEditingBooking] = useState(null);
  const [inspectBooking, setInspectBooking] = useState(null);

  useEffect(() => {
    localStorage.setItem('crm_logged_in', isLoggedIn ? 'true' : 'false');
    if (isLoggedIn) {
      localStorage.setItem('crm_current_view', currentView);
      localStorage.setItem('crm_active_venue', activeVenue);
    }
  }, [isLoggedIn, currentView, activeVenue]);

  const [, setRateOverrideTick] = useState(0);

  // Subscribe to real-time Firebase sync — bookings, price overrides & manual discounts
  useEffect(() => {
    const unsubscribeBookings = subscribeBookings((data) => {
      setBookings(data);
    });
    const unsubscribeDiscounts = subscribeManualDiscounts((data) => {
      setManualDiscounts(data);
    });
    subscribePriceOverrides();
    const handleOverrideUpdate = () => setRateOverrideTick(t => t + 1);
    window.addEventListener('crm_price_override_updated', handleOverrideUpdate);
    return () => {
      unsubscribeBookings();
      unsubscribeDiscounts();
      window.removeEventListener('crm_price_override_updated', handleOverrideUpdate);
    };
  }, []);

  const handleLoginSuccess = () => {
    setIsLoggedIn(true);
    setCurrentView('venue_select');
    localStorage.setItem('crm_logged_in', 'true');
    localStorage.setItem('crm_current_view', 'venue_select');
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    setCurrentView('login');
    localStorage.removeItem('crm_logged_in');
    localStorage.removeItem('crm_current_view');
  };

  const handleSelectVenue = (venue) => {
    setActiveVenue(venue);
    setCurrentView('calendar');
    localStorage.setItem('crm_active_venue', venue);
    localStorage.setItem('crm_current_view', 'calendar');
  };

  const handleOpenNewBookingModal = (date, timeSlot) => {
    setEditingBooking(null);
    setSelectedSlotInfo({ date, timeSlot });
    setIsBookingModalOpen(true);
  };

  const handleOpenEditBookingModal = (booking) => {
    setEditingBooking(booking);
    setActiveVenue(booking.venue || activeVenue);
    setIsBookingModalOpen(true);
  };

  // Save/Update with Optimistic UI Update (0ms instant local rendering) + background cloud sync
  const handleSaveOrUpdateBooking = async (bookingPayload, bookingId) => {
    try {
      const extractSiblingAdvancePatch = (sib) => ({
        isAdvanceBooking: Boolean(sib.isAdvanceBooking),
        advanceNonRefundable: Boolean(sib.advanceNonRefundable),
        advanceAmount: Number(sib.advanceAmount) || 0,
        advancePayments: sib.advancePayments || { Cash: 0, Card: 0, 'UPI-New Pay': 0 },
        advanceDate: sib.advanceDate ?? null,
        advanceMethod: sib.advanceMethod ?? null,
        advancePercentage: sib.advancePercentage ?? null,
        advanceCardUtrLast4: sib.advanceCardUtrLast4 ?? '',
        advanceUpiUtrLast4: sib.advanceUpiUtrLast4 ?? '',
        advanceUtrLast4: sib.advanceUtrLast4 ?? '',
        advanceProofImage: sib.advanceProofImage ?? '',
        status: sib.status
      });

      if (bookingId) {
        const existing = bookings.find(b => b.id === bookingId) || {};
        const updatedRecord = {
          ...existing,
          ...bookingPayload,
          id: bookingId,
          updatedAt: new Date().toISOString()
        };
        const { reconciledChangedBooking, updatedSiblings, nextBookings } =
          reconcileCustomerAdvanceCarryForward(bookings, updatedRecord);

        // Optimistic update for instant local reflection
        setBookings(nextBookings);

        const {
          id: _ignoreId,
          advancePoolOverride: _ignorePool,
          advancePoolPaymentsOverride: _ignorePayPool,
          ...changedFields
        } = reconciledChangedBooking;
        await updateBooking(bookingId, changedFields);
        if (updatedSiblings.length > 0) {
          await Promise.all(
            updatedSiblings.map((sib) => updateBooking(sib.id, extractSiblingAdvancePatch(sib)))
          );
        }
      } else {
        // Create optimistic entry with unique ID for instant local display
        const tempId = `booking-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
        const newBooking = {
          id: tempId,
          ...bookingPayload,
          createdAt: new Date().toISOString()
        };
        const { reconciledChangedBooking, updatedSiblings, nextBookings } =
          reconcileCustomerAdvanceCarryForward(bookings, newBooking);

        setBookings(nextBookings);
        const {
          advancePoolOverride: _ignoreNewPool,
          advancePoolPaymentsOverride: _ignoreNewPayPool,
          ...cleanNewBooking
        } = reconciledChangedBooking;
        await saveBooking(cleanNewBooking);
        if (updatedSiblings.length > 0) {
          await Promise.all(
            updatedSiblings.map((sib) => updateBooking(sib.id, extractSiblingAdvancePatch(sib)))
          );
        }
      }
    } catch (e) {
      console.error('Save/Update failed:', e);
      alert('Failed to save booking. Please check your internet connection and try again.');
    }
  };

  const handleDeleteBooking = async (bookingId) => {
    try {
      // Optimistic local removal
      setBookings(prev => prev.filter(b => b.id !== bookingId));
      await deleteBooking(bookingId);
    } catch (e) {
      console.error('Delete failed:', e);
      alert('Failed to delete booking. Please check your internet connection and try again.');
    }
  };

  const handleResetAllBookings = async () => {
    try {
      await resetAllBookings();
      // No need to manually setBookings — the onValue listener does it automatically!
    } catch (e) {
      console.error('Reset failed:', e);
    }
  };

  const handleAddManualDiscount = async (discountData) => {
    try {
      setManualDiscounts(prev => [discountData, ...prev.filter(d => d.id !== discountData.id)]);
      await saveManualDiscount(discountData);
    } catch (e) {
      console.error('Failed to save manual discount:', e);
    }
  };

  const handleDeleteManualDiscount = async (discountId) => {
    try {
      setManualDiscounts(prev => prev.filter(d => d.id !== discountId));
      await deleteManualDiscount(discountId);
    } catch (e) {
      console.error('Failed to delete manual discount:', e);
    }
  };

  if (!isLoggedIn || currentView === 'login') {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  if (currentView === 'venue_select') {
    return <VenueSelectionView onSelectVenue={handleSelectVenue} />;
  }

  return (
    <div className="min-h-screen bg-[#fffff0] text-slate-900 flex flex-col font-sans selection:bg-amber-500 selection:text-white">
      
      {/* Navbar */}
      <Navbar
        currentView={currentView}
        setCurrentView={(view) => {
          setCurrentView(view);
          localStorage.setItem('crm_current_view', view);
        }}
        activeVenue={activeVenue}
        setActiveVenue={(venue) => {
          setActiveVenue(venue);
          localStorage.setItem('crm_active_venue', venue);
        }}
        onLogout={handleLogout}
        onOpenBookingModal={() => handleOpenNewBookingModal()}
      />

      {/* Main View */}
      <main className="flex-1">
        {currentView === 'calendar' && (
          <CalendarDashboard
            activeVenue={activeVenue}
            setActiveVenue={setActiveVenue}
            bookings={bookings}
            onSelectSlot={(date, slot) => handleOpenNewBookingModal(date, slot)}
            onSelectBooking={(b) => setInspectBooking(b)}
            onEditBooking={(b) => handleOpenEditBookingModal(b)}
            onDeleteBooking={handleDeleteBooking}
          />
        )}

        {currentView === 'sales' && (
          <SalesDashboard
            bookings={bookings}
            onSelectBooking={(b) => setInspectBooking(b)}
            onEditBooking={(b) => handleOpenEditBookingModal(b)}
            onDeleteBooking={handleDeleteBooking}
            onResetAllBookings={handleResetAllBookings}
            onUpdateBooking={(bookingId, updates) => handleSaveOrUpdateBooking(updates, bookingId)}
          />
        )}

        {currentView === 'closing' && (
          <ClosingReportDashboard
            bookings={bookings}
            manualDiscounts={manualDiscounts}
            onAddManualDiscount={handleAddManualDiscount}
            onDeleteManualDiscount={handleDeleteManualDiscount}
            onEditBooking={(b) => handleOpenEditBookingModal(b)}
            onDeleteBooking={handleDeleteBooking}
            onUpdateBooking={(bookingId, updates) => handleSaveOrUpdateBooking(updates, bookingId)}
          />
        )}
      </main>

      {/* Booking Modal */}
      <BookingModal
        isOpen={isBookingModalOpen}
        onClose={() => {
          setIsBookingModalOpen(false);
          setEditingBooking(null);
        }}
        activeVenue={activeVenue}
        initialSlot={selectedSlotInfo}
        editingBooking={editingBooking}
        bookings={bookings}
        onSubmitBooking={handleSaveOrUpdateBooking}
      />

      {/* Inspection Modal */}
      <BookingDetailModal
        booking={inspectBooking}
        bookings={bookings}
        onClose={() => setInspectBooking(null)}
        onDeleteBooking={handleDeleteBooking}
      />

    </div>
  );
}

export default App;
