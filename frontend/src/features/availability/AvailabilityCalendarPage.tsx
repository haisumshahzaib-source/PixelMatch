import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/AppToastContext';
import AppShell from '@/components/layout/AppShell';
// @ts-ignore
import { getStoredUser } from '@/utils/user.utils';
import {
  getAvailability,
  setAvailabilitySlot,
  updateWorkingConfig,
  AvailabilityCalendarData,
  DateEntry
} from '../../api/availability.api';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const AvailabilityCalendarPage: React.FC = () => {
  const { photographerId } = useParams<{ photographerId?: string }>();
  const { user } = useAuth();
  const storedUser = getStoredUser();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const currentUser = storedUser || user;

  // If no photographerId provided in route, default to logged in user's ID
  const activePhotographerId = photographerId || currentUser?._id || currentUser?.id || '';
  const isOwner = currentUser && (currentUser.role === 'PHOTOGRAPHER' || currentUser.role === 'photographer') && (!photographerId || photographerId === currentUser.id || photographerId === currentUser._id);

  const [calendarData, setCalendarData] = useState<AvailabilityCalendarData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
  
  // Working Config State
  const [workingDays, setWorkingDays] = useState<string[]>(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  const [startTime, setStartTime] = useState<string>('09:00');
  const [endTime, setEndTime] = useState<string>('18:00');
  const [savingConfig, setSavingConfig] = useState<boolean>(false);

  useEffect(() => {
    if (!activePhotographerId) {
      setLoading(false);
      return;
    }

    const fetchCalendar = async () => {
      setLoading(true);
      try {
        const data = await getAvailability(activePhotographerId);
        setCalendarData(data);
        if (data.workingDays) setWorkingDays(data.workingDays);
        if (data.workingHours) {
          setStartTime(data.workingHours.startTime || '09:00');
          setEndTime(data.workingHours.endTime || '18:00');
        }
      } catch (err: any) {
        showToast(err.response?.data?.message || 'Failed to load availability calendar', 'error');
      } finally {
        setLoading(false);
      }
    };

    fetchCalendar();
  }, [activePhotographerId]);

  // Calendar calculations
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();

  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);
  
  const startingDayOfWeek = firstDayOfMonth.getDay(); // 0 for Sunday
  const totalDays = lastDayOfMonth.getDate();

  const prevMonth = () => setCurrentMonth(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentMonth(new Date(year, month + 1, 1));

  // Helper to format date key YYYY-MM-DD
  const formatDateKey = (dayNum: number) => {
    const d = new Date(year, month, dayNum);
    return d.toISOString().split('T')[0];
  };

  const getDateEntry = (dayNum: number): DateEntry | undefined => {
    const key = formatDateKey(dayNum);
    return calendarData?.dates?.find((item) => {
      const itemKey = new Date(item.date).toISOString().split('T')[0];
      return itemKey === key;
    });
  };

  const getDayOfWeekName = (dayNum: number) => {
    const d = new Date(year, month, dayNum);
    return DAYS_OF_WEEK[d.getDay()];
  };

  // Handle slot date status change by photographer owner
  const handleDateClick = async (dayNum: number) => {
    const dateStr = formatDateKey(dayNum);
    const existing = getDateEntry(dayNum);

    if (!isOwner) {
      // Client mode: Redirect to booking form with date pre-selected
      if (existing?.status === 'blocked' || existing?.status === 'booked') {
        showToast('This date is unavailable for booking', 'warning');
        return;
      }
      if (!activePhotographerId || activePhotographerId === 'undefined') {
        showToast('A photographer must be selected before booking.', 'error');
        return;
      }
      const targetId = activePhotographerId;
      navigate(`/booking/new?photographer=${targetId}&date=${dateStr}`);
      return;
    }

    // Cycle status: default -> blocked -> available -> reset
    let nextStatus: 'available' | 'blocked' | 'booked' | 'reset' = 'blocked';
    if (!existing) {
      nextStatus = 'blocked';
    } else if (existing.status === 'blocked') {
      nextStatus = 'available';
    } else if (existing.status === 'available') {
      nextStatus = 'reset';
    } else if (existing.status === 'booked') {
      showToast('Cannot change status of already booked dates', 'info');
      return;
    }

    try {
      const updated = await setAvailabilitySlot({ date: dateStr, status: nextStatus });
      setCalendarData(updated);
      showToast(`Updated ${dateStr} status to ${nextStatus}`, 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to update date status', 'error');
    }
  };

  const toggleWorkingDay = (day: string) => {
    if (workingDays.includes(day)) {
      setWorkingDays(workingDays.filter((d) => d !== day));
    } else {
      setWorkingDays([...workingDays, day]);
    }
  };

  const handleSaveWorkingConfig = async () => {
    setSavingConfig(true);
    try {
      const updated = await updateWorkingConfig({
        workingDays,
        workingHours: { startTime, endTime }
      });
      setCalendarData(updated);
      showToast('Working schedule configuration saved successfully!', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to save working schedule', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <AppShell>
      <div className="w-full space-y-8 pb-12">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">
              {isOwner ? 'Smart Availability & Schedule' : 'Photographer Availability Calendar'}
            </h1>
            <p className="text-slate-400 mt-1">
              {isOwner
                ? 'Manage your available dates, blackout days, and default working hours for instant client booking.'
                : 'Check availability and select an open slot to request a photo session.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-400 bg-emerald-950/60 border border-emerald-800/50 px-3 py-1.5 rounded-full">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Live Sync Enabled
            </span>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="mt-4 text-slate-400">Syncing availability calendar...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* Main Calendar View (2 cols) */}
            <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md shadow-xl">
              
              {/* Calendar Controls */}
              <div className="flex items-center justify-between mb-6">
                <button
                  onClick={prevMonth}
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                
                <h2 className="text-xl font-bold text-slate-100">
                  {currentMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                </h2>

                <button
                  onClick={nextMonth}
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>

              {/* Days Header */}
              <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="py-2">{d}</div>
                ))}
              </div>

              {/* Date Grid */}
              <div className="grid grid-cols-7 gap-2">
                {/* Empty cells before month start */}
                {Array.from({ length: startingDayOfWeek }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="h-20 md:h-24 rounded-xl bg-slate-950/30 border border-slate-900" />
                ))}

                {/* Days of month */}
                {Array.from({ length: totalDays }).map((_, idx) => {
                  const dayNum = idx + 1;
                  const entry = getDateEntry(dayNum);
                  const dayName = getDayOfWeekName(dayNum);
                  const isRegularWorkingDay = workingDays.includes(dayName);

                  let statusClass = 'bg-slate-950/60 border-slate-800 hover:border-slate-600 text-slate-300';
                  let badgeText = isRegularWorkingDay ? 'Open' : 'Off';
                  let badgeColor = isRegularWorkingDay ? 'bg-slate-800 text-slate-300' : 'bg-slate-900 text-slate-500';

                  if (entry?.status === 'available') {
                    statusClass = 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200 hover:border-emerald-500';
                    badgeText = 'Available';
                    badgeColor = 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40';
                  } else if (entry?.status === 'blocked') {
                    statusClass = 'bg-rose-950/30 border-rose-900/60 text-rose-300 hover:border-rose-700';
                    badgeText = 'Blocked';
                    badgeColor = 'bg-rose-500/20 text-rose-400 border border-rose-500/40';
                  } else if (entry?.status === 'booked') {
                    statusClass = 'bg-amber-950/40 border-amber-800/60 text-amber-200';
                    badgeText = 'Booked';
                    badgeColor = 'bg-amber-500/20 text-amber-400 border border-amber-500/40';
                  }

                  return (
                    <button
                      key={dayNum}
                      onClick={() => handleDateClick(dayNum)}
                      className={`h-20 md:h-24 p-2 rounded-xl border flex flex-col justify-between transition-all text-left ${statusClass}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm md:text-base">{dayNum}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${badgeColor}`}>
                          {badgeText}
                        </span>
                      </div>
                      
                      <span className="text-[11px] text-slate-400 truncate">
                        {isOwner ? (entry ? `Tap to cycle` : 'Tap to block') : (badgeText === 'Booked' ? 'Unavailable' : 'Select')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-6 mt-6 pt-4 border-t border-slate-800/80 text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-500"></span>
                  <span>Explicitly Available</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-500"></span>
                  <span>Blocked / Blackout</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-500"></span>
                  <span>Booked Shoot</span>
                </div>
              </div>

            </div>

            {/* Sidebar Settings & Summary (1 col) */}
            <div className="space-y-6">
              
              {isOwner ? (
                <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md shadow-xl space-y-6">
                  <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                    <svg className="w-5 h-5 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Working Schedule Config
                  </h3>

                  {/* Weekly Working Days */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                      Regular Working Days
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {DAYS_OF_WEEK.map((day) => {
                        const active = workingDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => toggleWorkingDay(day)}
                            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                              active
                                ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200'
                                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Working Hours */}
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Daily Business Hours
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-xs text-slate-400 block mb-1">Start Time</span>
                        <input
                          type="time"
                          value={startTime}
                          onChange={(e) => setStartTime(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <span className="text-xs text-slate-400 block mb-1">End Time</span>
                        <input
                          type="time"
                          value={endTime}
                          onChange={(e) => setEndTime(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={handleSaveWorkingConfig}
                    disabled={savingConfig}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/20 transition-all disabled:opacity-50"
                  >
                    {savingConfig ? 'Saving Schedule...' : 'Save Schedule Settings'}
                  </button>
                </div>
              ) : (
                <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md shadow-xl space-y-4">
                  <h3 className="text-lg font-bold text-slate-100">Booking Help</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Click on any open or available date in the calendar to start your booking request with this photographer.
                  </p>
                  <div className="p-4 rounded-xl bg-indigo-950/40 border border-indigo-800/40 text-xs text-indigo-300">
                    💡 Photographers usually respond to date availability requests within 2 hours.
                  </div>
                </div>
              )}

            </div>

          </div>
        )}

      </div>
    </AppShell>
  );
};

export default AvailabilityCalendarPage;
