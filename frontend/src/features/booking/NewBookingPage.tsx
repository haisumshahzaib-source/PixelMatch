import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useToast } from '../../context/AppToastContext';
import { createBooking } from '../../api/booking.api';
import {
  BookingTimePicker,
  browserTimeZone,
  formatHHMM,
  slotStartTimes,
  zoneOffsetLabel,
  type BookingSlotKey,
} from '../../components/booking/BookingTimePicker';
import { getPhotographerById, PhotographerProfileData } from '../../api/photographer.api';
import AppShell from '@/components/layout/AppShell';

export const NewBookingPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const rawId = searchParams.get('photographer') || searchParams.get('photographerId') || '';
  const photographerId = rawId && rawId !== 'undefined' ? rawId : '';
  const initialDate = searchParams.get('date') || '';
  
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [photographer, setPhotographer] = useState<PhotographerProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Form fields
  const [eventDate, setEventDate] = useState<string>(initialDate);
  const [eventType, setEventType] = useState<string>('Wedding Photography');
  const [timeSlot, setTimeSlot] = useState<BookingSlotKey>('evening');
  const [startTime, setStartTime] = useState<string>('18:00');
  const [timeZone, setTimeZone] = useState<string>(browserTimeZone());
  const [location, setLocation] = useState<string>('');
  const [duration, setDuration] = useState<number>(4);
  const [notes, setNotes] = useState<string>('');
  const [agreedPrice, setAgreedPrice] = useState<number>(15000);

  useEffect(() => {
    const fetchPhotographer = async () => {
      const isValidMongo = /^[a-f\d]{24}$/i.test(photographerId);
      if (!isValidMongo) {
        setPhotographer(null);
        showToast('A valid photographer must be selected before booking.', 'error');
        setLoading(false);
        return;
      }

      try {
        const data = await getPhotographerById(photographerId);
        setPhotographer(data);
        if (data.basePrice) {
          setAgreedPrice(data.basePrice * duration);
        }
      } catch (err: any) {
        setPhotographer(null);
        showToast(err?.response?.data?.message || 'Unable to load photographer details.', 'error');
      } finally {
        setLoading(false);
      }
    };

    fetchPhotographer();
  }, [photographerId, duration]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDate || !location) {
      showToast('Please fill in all required fields', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createBooking({
        photographerId,
        eventDate,
        startTime,
        timeSlot,
        timeZone,
        eventType,
        location,
        duration,
        notes,
        agreedPrice,
      });

      showToast('Booking request sent successfully!', 'success');
      navigate(`/bookings/${res._id}`);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to submit booking request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="min-h-[60vh] flex items-center justify-center p-4">
          <div className="w-10 h-10 border-4 border-accent-blue border-t-transparent rounded-full animate-spin"></div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-8 pb-12">
        
        {/* Header */}
        <div className="border-b border-border-subtle pb-6">
          <h1 className="text-h1 font-bold text-text-primary">
            Request Photography Booking
          </h1>
          <p className="text-body-sm text-text-muted mt-1">
            Book a session with <span className="font-semibold text-accent-blue">{photographer?.user?.fullName || 'Photographer'}</span>. Fast confirmation & escrow protection.
          </p>
        </div>

        {/* Photographer Summary Card */}
        {photographer && (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 flex items-center gap-4 shadow-md">
            <img
              src={photographer.user?.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&q=80'}
              alt={photographer.user?.fullName}
              className="w-16 h-16 rounded-2xl object-cover border-2 border-accent-blue/40"
            />
            <div>
              <h3 className="font-bold text-h3 text-text-primary">{photographer.user?.fullName}</h3>
              <p className="text-body-sm text-text-muted">{photographer.location?.city}, {photographer.location?.country}</p>
              <div className="flex items-center gap-3 mt-1">
                <span className="text-body-sm font-semibold text-accent-blue">
                  Rs. {(photographer.basePrice || 15000).toLocaleString()}/hr
                </span>
                <span className="text-body-sm text-star-gold">⭐ {photographer.averageRating || '4.9'} ({photographer.totalReviews || 64} reviews)</span>
              </div>
            </div>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="bg-bg-surface border border-border-subtle rounded-2xl p-6 md:p-8 space-y-6 shadow-xl">
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Event Date */}
            <div>
              <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">
                Event / Shoot Date *
              </label>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full bg-bg-surface-2 border border-border-subtle rounded-xl px-4 py-3 text-text-primary focus:outline-none focus:border-accent-blue text-body-sm"
              />
            </div>

            {/* Event Type */}
            <div>
              <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">
                Event Category *
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="w-full bg-bg-surface-2 border border-border-subtle rounded-xl px-4 py-3 text-text-primary focus:outline-none focus:border-accent-blue text-body-sm"
              >
                <option value="Wedding Photography">Wedding Photography</option>
                <option value="Portrait Session">Portrait Session</option>
                <option value="Fashion / Editorial">Fashion / Editorial</option>
                <option value="Corporate / Event">Corporate / Event</option>
                <option value="Product Photography">Product Photography</option>
              </select>
            </div>

          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Location */}
            <div>
              <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">
                Venue Location & City *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Royal Palm Golf Club, Lahore"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full bg-bg-surface-2 border border-border-subtle rounded-xl px-4 py-3 text-text-primary focus:outline-none focus:border-accent-blue text-body-sm"
              />
            </div>

            {/* Duration */}
            <div>
              <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">
                Estimated Duration (Hours)
              </label>
              <input
                type="number"
                min="1"
                max="24"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full bg-bg-surface-2 border border-border-subtle rounded-xl px-4 py-3 text-text-primary focus:outline-none focus:border-accent-blue text-body-sm"
              />
            </div>

          </div>

          <BookingTimePicker
            date={eventDate}
            slot={timeSlot}
            startTime={startTime}
            timeZone={timeZone}
            onSlot={(s) => {
              setTimeSlot(s);
              const times = slotStartTimes(s);
              if (!times.includes(startTime)) setStartTime(times[0]);
            }}
            onTime={setStartTime}
            onZone={setTimeZone}
          />

          {eventDate && (
            <div className="rounded-xl border border-accent-violet/40 bg-accent-violet/10 px-4 py-3 text-sm text-text-primary flex items-center gap-2">
              <span aria-hidden>🗓️</span>
              <span>
                {new Date(`${eventDate}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
                {' · '}<strong>{formatHHMM(startTime)}</strong>
                {' · '}{timeZone.replace(/_/g, ' ')} ({zoneOffsetLabel(timeZone)})
              </span>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">
              Special Notes / Requirements
            </label>
            <textarea
              rows={4}
              placeholder="Detail your requirements, shot list, or theme preference..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-bg-surface-2 border border-border-subtle rounded-xl px-4 py-3 text-text-primary focus:outline-none focus:border-accent-blue text-body-sm"
            />
          </div>

          {/* Price Summary */}
          <div className="p-4 rounded-xl bg-bg-surface-2 border border-border-subtle flex items-center justify-between">
            <div>
              <span className="text-caption text-text-muted block">Estimated Agreed Price</span>
              <span className="text-h2 font-extrabold text-accent-blue">
                Rs. {agreedPrice?.toLocaleString()}
              </span>
            </div>
            <span className="text-caption text-text-muted max-w-[200px] text-right">
              Payment is held securely in escrow until shoot completion.
            </span>
          </div>

          <div className="flex items-center gap-4 pt-4">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="px-6 py-3 rounded-xl bg-bg-surface-2 border border-border-subtle hover:bg-border-subtle text-text-primary font-semibold text-body-sm transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-3 rounded-xl bg-accent-blue hover:opacity-90 text-white font-bold text-body-sm shadow-lg transition-all disabled:opacity-50"
            >
              {submitting ? 'Submitting Request...' : 'Send Booking Request'}
            </button>
          </div>

        </form>

      </div>
    </AppShell>
  );
};

export default NewBookingPage;
