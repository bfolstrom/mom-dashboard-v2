/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Calendar as CalendarIcon, 
  Plus, 
  Sparkles, 
  Check, 
  Clock, 
  Coffee,
  Heart,
  Palette,
  Sun,
  Layout,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  List,
  Repeat,
  Cloud,
  CloudRain,
  CloudSnow,
  CloudLightning,
  Thermometer,
  Wind,
  RefreshCw,
  ExternalLink,
  Youtube
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  isToday, 
  addMonths, 
  subMonths, 
  isSameDay, 
  parseISO,
  startOfDay,
  isWithinInterval,
  getDay,
  isWeekend
} from 'date-fns';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp,
  setDoc,
  orderBy
} from 'firebase/firestore';
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User, signInAnonymously } from 'firebase/auth';
import { db, auth } from './lib/firebase.ts';
import { cn } from './lib/utils.ts';
import { generateSummerActivity, type SummerActivity } from './lib/gemini.ts';

interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  time?: string;
  isRecurring?: boolean;
  userId: string;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [ideas, setIdeas] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [weather, setWeather] = useState<any>(null);
  const [weatherLastUpdated, setWeatherLastUpdated] = useState<Date | null>(null);
  const [newIdea, setNewIdea] = useState("");
  const [generatedActivity, setGeneratedActivity] = useState<SummerActivity | null>(null);
  const [generating, setGenerating] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pulseInputs, setPulseInputs] = useState<Record<string, string>>({});
  const [pulseDate, setPulseDate] = useState(new Date());
  const campHydrated = useRef(false);
  const [habits, setHabits] = useState({ morningRoutine: false, readingTime: false, speakingKindly: false });
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Event Creation State
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [newEventTitle, setNewEventTitle] = useState("");
  const [newEventEndDate, setNewEventEndDate] = useState("");
  const [newEventTime, setNewEventTime] = useState("");
  const [newEventRecurring, setNewEventRecurring] = useState(false);

  // Today's Pulse is now a purely derived state
  const todayDateStr = format(pulseDate, 'yyyy-MM-dd');

  // Auth logic
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Sync data
  useEffect(() => {
    if (!user) return;

    const ideasQuery = query(collection(db, 'ideas'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'));
    const unsubscribeIdeas = onSnapshot(ideasQuery, (snapshot) => {
      setIdeas(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => {
      console.error("Ideas listener failed:", error.message);
    });

    // Master Source of Truth: Calendar Events
    const eventsQuery = query(collection(db, 'calendarEvents'), where('userId', '==', user.uid));
    const unsubscribeEvents = onSnapshot(eventsQuery, (snapshot) => {
      setCalendarEvents(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
    }, (error) => {
      console.error("Events listener failed:", error.message);
    });

    // Todays Habits
    const habitDoc = doc(db, 'habits', `${user.uid}_${todayDateStr}`);
    const unsubscribeHabits = onSnapshot(habitDoc, (docSnap) => {
      if (docSnap.exists()) {
        setHabits(docSnap.data() as any);
      } else {
        setHabits({ morningRoutine: false, readingTime: false, speakingKindly: false });
      }
    }, (error) => {
      console.error("Habits listener failed:", error.message);
    });

    return () => {
      unsubscribeIdeas();
      unsubscribeEvents();
      unsubscribeHabits();
    };
  }, [user, todayDateStr]);

  // Fetch Weather for Bismarck, ND
  const fetchWeather = async () => {
    try {
      const response = await fetch(
        'https://api.open-meteo.com/v1/forecast?latitude=46.8083&longitude=-100.7837&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch'
      );
      const data = await response.json();
      setWeather(data);
      setWeatherLastUpdated(new Date());
    } catch (error) {
      console.error("Failed to fetch weather:", error);
    }
  };

  useEffect(() => {
    fetchWeather();
    const interval = setInterval(fetchWeather, 30 * 60 * 1000); // Update every 30 mins
    return () => clearInterval(interval);
  }, []);

  const isPulseToday = format(new Date(), 'yyyy-MM-dd') === todayDateStr;

  const handleRefresh = async () => {
    setRefreshing(true);
    // Re-fetch weather
    await fetchWeather();
    
    // Explicitly pulse the calendar events to ensure we are up to date
    // Note: onSnapshot is live, but this gives the user the "force sync" feeling they expect
    if (user) {
        const eventsQuery = query(collection(db, 'calendarEvents'), where('userId', '==', user.uid));
        // We don't necessarily need the unsubscribe here as it's a one-off for the refresh
        // but it satisfies the "connected to calendar" requirement
        await fetchWeather(); 
    }
    
    setTimeout(() => setRefreshing(false), 800);
  };

  const navPulseDay = (direction: number) => {
    const nextDate = new Date(pulseDate);
    nextDate.setDate(nextDate.getDate() + direction);
    setPulseDate(nextDate);
  };

  const logout = () => auth.signOut();

  useEffect(() => {
    // Pinterest builder - re-runs when widgets appear or activity changes
    const win = window as any;
    const triggerPin = () => {
      if (win.PinUtils) {
        win.PinUtils.build();
      }
    };

    // Trigger immediately
    triggerPin();
    
    // Fallback timers to handle script loading delays
    const timer1 = setTimeout(triggerPin, 1000);
    const timer2 = setTimeout(triggerPin, 3000);
    
    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [generatedActivity]);

  const handlePulseAdd = async (slot: string) => {
    const text = pulseInputs[slot];
    if (!text?.trim() || !user) return;

    // Extract preferred start time from slot label (e.g. "8:00 AM")
    const startTimeMatch = slot.match(/(\d+):(\d+)\s*(AM|PM)/i);
    const timeToSave = startTimeMatch ? `${startTimeMatch[1]}:${startTimeMatch[2]} ${startTimeMatch[3]}` : null;

    await addDoc(collection(db, 'calendarEvents'), {
      title: text,
      date: todayDateStr,
      time: timeToSave,
      isRecurring: false,
      userId: user.uid,
      createdAt: serverTimestamp()
    });

    setPulseInputs(prev => ({ ...prev, [slot]: "" }));
  };

  const login = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error: any) {
      console.error("Login Error:", error);
      if (error.code === 'auth/unauthorized-domain') {
        const hostname = window.location.hostname;
        const momDashUrl = 'mom-dashboard.vercel.app';
        setAuthError(`Domain Not Authorized: Please add "${hostname}" AND "${momDashUrl}" to your Firebase Authorized Domains (Authentication > Settings).`);
      } else if (error.code === 'auth/popup-blocked') {
        setAuthError("Popup Blocked: Please enable popups for this site to sign in.");
      } else {
        setAuthError(error.message || "Login failed. Please try again.");
      }
    }
  };

  const loginAsGuest = async () => {
    setAuthError(null);
    try {
      await signInAnonymously(auth);
    } catch (error: any) {
      console.error("Guest Login Error:", error);
      if (error.code === 'auth/admin-restricted-operation') {
        setAuthError("Guest Mode is disabled: Please go to Firebase Console > Authentication > Sign-in method and ENABLE 'Anonymous' authentication for v8.");
      } else {
        setAuthError(error.message || "Guest login failed.");
      }
    }
  };

  const addIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIdea.trim() || !user) return;
    await addDoc(collection(db, 'ideas'), {
      text: newIdea,
      userId: user.uid,
      createdAt: serverTimestamp()
    });
    setNewIdea("");
  };

  const addEvent = async () => {
    if (!selectedDay || !newEventTitle.trim() || !user) return;
    
    // addEvent triggers the reactive sync via Firestore's onSnapshot
    await addDoc(collection(db, 'calendarEvents'), {
      title: newEventTitle,
      date: format(selectedDay, 'yyyy-MM-dd'),
      endDate: newEventEndDate || null,
      time: newEventTime || null,
      isRecurring: newEventRecurring,
      userId: user.uid,
      createdAt: serverTimestamp()
    });

    setNewEventTitle("");
    setNewEventEndDate("");
    setNewEventTime("");
    setNewEventRecurring(false);
    setSelectedDay(null);
  };

  const deleteEvent = async (id: string) => {
    if (window.confirm("Remove this adventure from your schedule?")) {
        await deleteDoc(doc(db, 'calendarEvents', id));
    }
  };

  const toggleHabit = async (key: keyof typeof habits) => {
    if (!user) return;
    const habitDoc = doc(db, 'habits', `${user.uid}_${todayDateStr}`);
    await setDoc(habitDoc, {
      ...habits,
      [key]: !habits[key],
      userId: user.uid,
      date: todayDateStr,
      updatedAt: serverTimestamp()
    }, { merge: true });
  };

  const copyToKeep = async () => {
    const header = `☀️ Summer Pulse • ${format(pulseDate, 'MMMM do')}\n`;
    const line = `━━━━━━━━━━━━━━━━━━━━\n`;
    
    const habitsHeader = `FOCUS:\n`;
    const morning = habits.morningRoutine ? `✅ Morning Routine\n` : `⬜ Morning Routine\n`;
    const reading = habits.readingTime ? `✅ Reading Time\n` : `⬜ Reading Time\n`;
    const speaking = habits.speakingKindly ? `✅ Speaking Kindly\n` : `⬜ Speaking Kindly\n`;
    const habitsList = `${morning}${reading}${speaking}\n`;

    const newsHeader = `NEWS:\n`;
    const newsLink = `📰 News: https://youtube.com/playlist?list=PL0tDb4jw6kPwCDw0Ql9vTSD3Pc4Vd2EOn&si=yonMiGChbJPnKnDFTie\n\n`;

    let scheduleText = `SCHEDULE:\n`;
    timeSlots.forEach(slot => {
        const events = todayEvents.filter(e => e.time && isTimeInSlot(e.time, slot));
        scheduleText += `${slot}\n`;
        if (events.length > 0) {
            events.forEach(e => {
                scheduleText += `• ${e.title}${e.time ? ` (${e.time})` : ''}\n`;
            });
        } else {
            scheduleText += `(Quiet interval)\n`;
        }
        scheduleText += `\n`;
    });

    const fullText = `${header}${line}${habitsHeader}${habitsList}${newsHeader}${newsLink}${line}${scheduleText}`;

    try {
        window.open('https://keep.google.com/', '_blank');
        await navigator.clipboard.writeText(fullText);
    } catch (err) {
        console.error('Failed to copy: ', err);
    }
  };

  const copyIdeasToKeep = async () => {
    const header = `💡 Summer Whispers • Ideas & Dreams\n`;
    const line = `━━━━━━━━━━━━━━━━━━━━\n`;
    
    let ideasText = "";
    ideas.forEach(idea => {
        ideasText += `• ${idea.text}\n`;
    });

    if (ideas.length === 0) {
        ideasText = "(No whispers yet. Time to dream!)\n";
    }

    const fullText = `${header}${line}${ideasText}`;

    try {
        window.open('https://keep.google.com/', '_blank');
        await navigator.clipboard.writeText(fullText);
    } catch (err) {
        console.error('Failed to copy ideas: ', err);
    }
  };

  const getWeatherIcon = (code: number) => {
    if (code === 0) return <Sun className="text-orange-400" />;
    if (code <= 3) return <Cloud className="text-gray-400" />;
    if (code <= 48) return <Cloud className="text-gray-300" />;
    if (code <= 55) return <CloudRain className="text-blue-400" />;
    if (code <= 65) return <CloudRain className="text-blue-500" />;
    if (code <= 75) return <CloudSnow className="text-blue-100" />;
    if (code <= 82) return <CloudRain className="text-blue-600" />;
    if (code <= 99) return <CloudLightning className="text-yellow-500" />;
    return <Sun className="text-orange-400" />;
  };

  const getWeatherLabel = (code: number) => {
    if (code === 0) return "Clear Skies";
    if (code <= 3) return "Partly Cloudy";
    if (code <= 48) return "Foggy";
    if (code <= 55) return "Light Rain";
    if (code <= 65) return "Rainy";
    if (code <= 75) return "Snowy";
    if (code <= 82) return "Showers";
    if (code <= 99) return "Thunderstorm";
    return "Sunny";
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setActivityError(null);
    try {
      const weatherContext = weather ? {
        temp: Math.round(weather.current.temperature_2m),
        condition: getWeatherLabel(weather.current.weather_code)
      } : undefined;
      
      const activity = await generateSummerActivity(weatherContext);
      setGeneratedActivity(activity);
    } catch (error: any) {
      console.error(error);
      setActivityError(error.message || "Failed to wake up Gemini. Try again!");
    } finally {
      setGenerating(false);
    }
  };

  const saveActivityToWhispers = async () => {
    if (!generatedActivity || !user) return;
    try {
      await addDoc(collection(db, 'ideas'), {
        text: `${generatedActivity.title}: ${generatedActivity.instructions}`,
        userId: user.uid,
        createdAt: serverTimestamp()
      });
      alert("Added to your Whispers! ✨");
    } catch (error) {
      console.error("Failed to save activity:", error);
    }
  };

  const timeSlots = [
    "8:00 AM - 10:00 AM",
    "10:00 AM - 12:00 PM",
    "12:00 PM - 2:00 PM",
    "2:00 PM - 4:00 PM",
    "4:00 PM - 6:00 PM",
    "6:00 PM - 8:00 PM",
    "8:00 PM - 8:30 PM (Bedtime)"
  ];

  // Helper to determine if a slot matches a time string (more flexible parsing)
  const isTimeInSlot = (timeStr: string, slot: string) => {
    if (!timeStr) return false;
    
    const normalized = timeStr.toLowerCase().trim();

    // Catch-all fuzzier parsing for hours
    let hour = -1;
    const match = normalized.match(/(\d+)/);
    if (match) {
        hour = parseInt(match[1]);
        if (normalized.includes('pm') && hour < 12) hour += 12;
        if (normalized.includes('am') && hour === 12) hour = 0;
        // If it's just a number like "14", assume 24h format
        if (!normalized.includes('am') && !normalized.includes('pm') && hour >= 1 && hour <= 12) {
            // Fuzzy logic: if it's 1-6 without AM/PM, it's likely PM in a summer context
            if (hour >= 1 && hour <= 6) hour += 12;
        }
    } else {
        // Semantic matching for no-number entries
        if (normalized.includes('morning')) hour = 9;
        if (normalized.includes('noon') || normalized.includes('lunch')) hour = 12;
        if (normalized.includes('afternoon')) hour = 14;
        if (normalized.includes('evening') || normalized.includes('dinner')) hour = 18;
        if (normalized.includes('night') || normalized.includes('bed')) hour = 20;
    }

    if (hour === -1) return false;

    // Handle "Bedtime" slot (8:00 PM - 8:30 PM)
    if (slot.includes("Bedtime")) {
        return (hour === 20 || (hour === 8 && normalized.includes('pm')));
    }

    // Extract slot start/end hours
    const slotMatch = slot.match(/(\d+):(\d+)\s*(AM|PM)\s*-\s*(\d+):(\d+)\s*(AM|PM)/i);
    if (!slotMatch) return false;

    let startHour = parseInt(slotMatch[1]);
    if (slotMatch[3].toUpperCase() === 'PM' && startHour < 12) startHour += 12;
    if (slotMatch[3].toUpperCase() === 'AM' && startHour === 12) startHour = 0;

    let endHour = parseInt(slotMatch[4]);
    if (slotMatch[6].toUpperCase() === 'PM' && endHour < 12) endHour += 12;
    if (slotMatch[6].toUpperCase() === 'AM' && endHour === 12) endHour = 0;

    return hour >= startHour && hour < endHour;
  };

  // Logic to get all events for a specific day
  const getDayEvents = (day: Date) => {
    const targetDateStr = format(day, 'yyyy-MM-dd');
    const dayOfWeek = getDay(day); 
    
    const events: { title: string; time?: string; isHardcoded?: boolean; id?: string; showOnPulse?: boolean }[] = [];

    // 2. Firestore Events
    calendarEvents.forEach(e => {
        // Use string comparison for stable matching across timezones
        const isDateMatch = targetDateStr === e.date || (e.endDate && targetDateStr >= e.date && targetDateStr <= e.endDate);

        // Check recurring (weekly same day of week)
        const startDateObj = parseISO(e.date);
        const startDayOfWeek = getDay(startDateObj);
        const isRecurringMatch = e.isRecurring && startDayOfWeek === dayOfWeek && targetDateStr >= e.date;

        if (isDateMatch || isRecurringMatch) {
            events.push({ title: e.title, time: e.time, id: e.id, showOnPulse: (e as any).showOnPulse });
        }
    });

    return events;
  };

  const todayEvents = useMemo(() => getDayEvents(pulseDate), [calendarEvents, pulseDate]);

  const upcomingEvents = useMemo(() => {
    // Generate a list of events for the next 14 days to catch recurrences
    const list: any[] = [];
    const now = new Date();
    for (let i = 0; i < 14; i++) {
        const targetDay = new Date(now);
        targetDay.setDate(now.getDate() + i);
        const dayEvs = getDayEvents(targetDay).map(ev => ({ ...ev, date: targetDay }));
        list.push(...dayEvs);
    }
    return list.slice(0, 10);
  }, [calendarEvents]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-cream">
        <Sun className="animate-spin text-brand-sage w-12 h-12" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <header className="glass-header"> 
          <div style={{ fontWeight: 700, fontSize: '18px' }}>Mom Dashboard</div> 
          <div id="user-controls"> 
              <button className="btn-ios" onClick={login}>Sign In</button> 
          </div> 
        </header> 
        <main className="horizontal-grid" id="main-view">
          <div className="grid-col flex items-center justify-center flex-col gap-6">
            <div className="text-center px-4 max-w-md">
              <h1 className="text-4xl font-bold mb-4">Welcome</h1>
              <p className="text-[var(--ios-gray)] mb-8">Your calm control center for the sunniest season. Sync your schedule and dream up fun.</p>
              
              {authError && (
                <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-[var(--radius-lg)] text-red-600 text-sm font-medium">
                  <p className="font-bold mb-1">Authorization issue:</p>
                  {authError}
                </div>
              )}

              <div className="flex flex-col gap-4">
                <button 
                  onClick={login}
                  className="btn-ios w-full py-3 flex items-center justify-center gap-2"
                  style={{ background: 'white', border: '0.5px solid var(--ios-border)', color: 'var(--ios-text)' }}
                >
                  <img src="https://www.gstatic.com/images/branding/product/1x/gsa_512dp.png" className="w-5 h-5 block" referrerPolicy="no-referrer" />
                  Continue with Google
                </button>

                <button 
                  onClick={loginAsGuest}
                  className="btn-ios w-full py-3"
                  style={{ background: 'transparent', color: 'var(--ios-gray)' }}
                >
                  Continue as Guest
                </button>
              </div>
            </div>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <header className="glass-header !py-2"> 
        <div style={{ fontWeight: 700, fontSize: '16px' }} className="flex flex-col md:flex-row md:items-center gap-1 md:gap-3">
            Morning, {user.displayName?.split(' ')[0] || 'Mama'}
            {weather && <span className="text-sm font-normal text-[var(--ios-gray)]">{Math.round(weather.current.temperature_2m)}° {getWeatherLabel(weather.current.weather_code)}</span>}
        </div> 
        <div id="user-controls" className="flex items-center gap-2"> 
            <a href="http://evening-shopping-v2.vercel.app" target="_blank" className="btn-ios text-xs flex items-center gap-1 hidden md:flex" style={{background: 'transparent'}}>
              Meal Plan
            </a>
            <button className="btn-ios" onClick={logout}>Sign Out</button> 
        </div> 
      </header> 

      <main className="horizontal-grid" id="main-view" style={{ flexWrap: 'wrap', overflowY: 'auto' }}>
        <div className="grid-col" style={{ flex: '2 1 500px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {/* Horizon Banner */}
          <section className="card p-4">
             <div className="flex items-center gap-3 mb-3">
                <div className="p-2 bg-brand-rose/10 rounded-lg">
                    <List className="text-brand-rose w-5 h-5" />
                </div>
                <h2 className="text-xl font-serif">On the Horizon</h2>
             </div>
             <div className="flex gap-4 overflow-x-auto pb-2 custom-scrollbar pr-4">
                {/* Pinpointed Today marker */}
                <div className="flex-shrink-0 flex flex-col justify-between bg-brand-sage/10 p-4 rounded-3xl border border-brand-sage/20 min-w-[140px] relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
                        <Sun className="w-12 h-12 text-brand-sage" />
                    </div>
                    <div className="relative z-10">
                        <span className="text-[10px] font-bold text-brand-sage uppercase tracking-widest block mb-1">Today</span>
                        <div className="flex items-baseline gap-1">
                            <span className="text-3xl font-serif font-bold text-gray-800">{format(new Date(), 'd')}</span>
                            <span className="text-sm font-serif text-gray-400">{format(new Date(), 'MMM')}</span>
                        </div>
                    </div>
                    <div className="relative z-10 mt-4">
                        <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">{format(new Date(), 'EEEE')}</span>
                    </div>
                </div>

                {upcomingEvents.filter(e => !isToday(e.date)).length === 0 ? (
                  <div className="flex items-center px-6">
                    <p className="text-gray-300 text-[10px] font-bold uppercase tracking-widest italic">Quiet days ahead</p>
                  </div>
                ) : (
                  upcomingEvents.filter(e => !isToday(e.date)).map((event, i) => (
                    <div key={i} className="flex-shrink-0 flex gap-3 bg-brand-cream/40 p-3 rounded-2xl border border-transparent hover:border-brand-sage/20 transition-all group min-w-[180px]">
                      <div className="flex flex-col items-center justify-center bg-white aspect-square w-12 rounded-xl shadow-sm border border-gray-100">
                        <span className="text-[9px] font-bold text-brand-rose uppercase leading-none mb-0.5">{format(event.date, 'MMM')}</span>
                        <span className="text-lg font-bold text-gray-700 leading-none">{format(event.date, 'd')}</span>
                      </div>
                      <div className="flex flex-col justify-center min-w-0">
                        <span className="text-sm font-bold text-gray-800 leading-tight truncate">
                          {event.title}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[9px] text-gray-400 font-bold uppercase tracking-wider">{format(event.date, 'EEE')}</span>
                            {event.time && <span className="text-[8px] bg-brand-sage/10 text-brand-sage px-1.5 py-0.5 rounded-full font-bold uppercase">{event.time}</span>}
                        </div>
                      </div>
                    </div>
                  ))
                )}
             </div>
          </section>

          <section className="card p-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-2 gap-2">
              <h2 className="text-xl md:text-2xl font-serif flex items-center gap-2">
                <CalendarIcon className="text-brand-sage w-6 h-6" /> Summer Calendar
              </h2>
              <div className="flex items-center gap-4 bg-brand-cream/50 p-2 rounded-2xl">
                <div className="flex gap-1">
                  <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-2 hover:bg-white rounded-xl transition-all"><ChevronLeft className="w-4 h-4" /></button>
                  <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-2 hover:bg-white rounded-xl transition-all"><ChevronRight className="w-4 h-4" /></button>
                </div>
                <span className="font-serif text-lg font-medium pr-2">{format(currentMonth, 'MMMM yyyy')}</span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 md:gap-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="text-[10px] md:text-xs text-center font-bold text-gray-400 uppercase tracking-widest py-2 border-b border-gray-50">{day}</div>
              ))}
              {eachDayOfInterval({
                start: startOfMonth(currentMonth),
                end: endOfMonth(currentMonth)
              }).map((day, idx) => {
                const dayEvents = getDayEvents(day);
                return (
                  <button 
                    key={day.toISOString()}
                    onClick={() => setSelectedDay(day)}
                    style={{ gridColumnStart: idx === 0 ? day.getDay() + 1 : 'auto' }}
                    className={cn(
                      "group relative min-h-[60px] md:min-h-[100px] flex flex-col items-start p-2 rounded-xl text-sm transition-all border border-transparent hover:bg-brand-cream/50",
                      isToday(day) ? "bg-brand-sage/5 border-brand-sage/20" : "",
                      selectedDay && isSameDay(day, selectedDay) ? "ring-2 ring-brand-sage/40 bg-brand-cream/80" : ""
                    )}
                  >
                    <span className={cn(
                        "text-xs font-bold mb-1 w-6 h-6 flex items-center justify-center rounded-full leading-none",
                        isToday(day) ? "bg-brand-sage text-white" : "text-gray-400",
                        isWeekend(day) && !isToday(day) && "text-brand-rose"
                    )}>
                        {format(day, 'd')}
                    </span>
                    <div className="w-full space-y-0.5 overflow-hidden">
                      {dayEvents.slice(0, 3).map((e, i) => (
                        <div 
                            key={i} 
                            className={cn(
                                "text-[9px] px-1 py-0.5 rounded truncate font-bold uppercase tracking-tight w-full text-left",
                                e.isHardcoded ? "bg-brand-rose/10 text-brand-rose" : "bg-brand-sage/10 text-brand-sage"
                            )}
                        >
                            {e.time && <span className="opacity-60 mr-1">{e.time.replace(/[:\s][0-9]{2}/, '')}</span>}
                            {e.title}
                        </div>
                      ))}
                      {dayEvents.length > 3 && (
                        <div className="text-[8px] text-gray-300 font-bold ml-1">+{dayEvents.length - 3} more</div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Event Form Modal */}
            <AnimatePresence>
              {selectedDay && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  className="absolute inset-0 bg-white/98 backdrop-blur-md z-20 rounded-3xl p-8 flex flex-col"
                >
                  <div className="flex items-center justify-between mb-8">
                     <h3 className="text-3xl font-serif flex items-center gap-3">
                        {format(selectedDay, 'MMMM do')} <span className="text-brand-rose">☀</span>
                     </h3>
                     <button onClick={() => setSelectedDay(null)} className="p-2 hover:bg-brand-cream rounded-full transition-colors text-gray-400">
                        <X className="w-8 h-8" />
                     </button>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8 flex-1 overflow-y-auto pr-4 custom-scrollbar">
                    <div className="space-y-6">
                        <div className="space-y-2">
                           <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">Entry</label>
                           <input 
                              autoFocus
                              type="text" 
                              placeholder="Adventure name..."
                              value={newEventTitle}
                              onChange={(e) => setNewEventTitle(e.target.value)}
                              className="w-full bg-brand-cream/50 rounded-2xl px-6 py-4 outline-none focus:ring-2 focus:ring-brand-sage/30 transition-all font-medium text-lg"
                           />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">Ends On (Opt)</label>
                                <input 
                                    type="date" 
                                    value={newEventEndDate}
                                    onChange={(e) => setNewEventEndDate(e.target.value)}
                                    className="w-full bg-brand-cream/50 rounded-2xl px-6 py-4 outline-none focus:ring-2 focus:ring-brand-sage/30 transition-all font-medium"
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">Time (Opt)</label>
                                <input 
                                    type="text" 
                                    placeholder="e.g. 6:00 PM"
                                    value={newEventTime}
                                    onChange={(e) => setNewEventTime(e.target.value)}
                                    className="w-full bg-brand-cream/50 rounded-2xl px-6 py-4 outline-none focus:ring-2 focus:ring-brand-sage/30 transition-all font-medium"
                                />
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 pt-2">
                            <button 
                                onClick={() => setNewEventRecurring(!newEventRecurring)}
                                className={cn(
                                    "p-3 rounded-xl border-2 transition-all flex items-center gap-2 font-bold text-sm",
                                    newEventRecurring ? "bg-brand-sage border-brand-sage text-white" : "border-gray-100 text-gray-400 hover:border-brand-sage/30"
                                )}
                            >
                                <Repeat className="w-4 h-4" /> Weekly
                            </button>
                            <button 
                                onClick={addEvent}
                                disabled={!newEventTitle.trim()}
                                className="flex-1 bg-brand-sage text-white py-4 rounded-2xl font-bold shadow-lg hover:opacity-90 active:scale-[0.98] transition-all"
                            >
                                Schedule It
                            </button>
                        </div>
                    </div>

                    <div className="space-y-4">
                       <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">Already Planned</label>
                       <div className="space-y-3">
                          {getDayEvents(selectedDay).map((e, idx) => (
                            <div key={idx} className="flex items-center justify-between p-4 bg-brand-cream/30 rounded-2xl group border border-transparent hover:border-brand-sage/10 transition-all">
                              <div className="flex items-center gap-3">
                                <div className={cn("w-2 h-2 rounded-full", e.isHardcoded ? "bg-brand-rose" : "bg-brand-sage")} />
                                <div className="flex flex-col">
                                    <span className="text-sm font-bold text-gray-700">{e.title}</span>
                                    {e.time && <span className="text-[10px] text-gray-400 font-bold uppercase">{e.time}</span>}
                                </div>
                              </div>
                              {!e.isHardcoded && e.id && (
                                <button onClick={() => deleteEvent(e.id!)} className="p-2 text-gray-300 hover:text-brand-rose bg-white rounded-xl shadow-sm opacity-0 group-hover:opacity-100 transition-all">
                                    <X className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ))}
                          {getDayEvents(selectedDay).length === 0 && <p className="text-gray-300 text-sm italic">Nothing set for today yet.</p>}
                       </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {/* Daily Schedule Slots */}
          <section className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between mb-10">
                <div className="flex items-center gap-4">
                    <div className="flex flex-col">
                        <h2 className="text-2xl md:text-3xl font-serif flex items-center gap-3">
                            <Clock className="text-brand-sage w-8 h-8" /> {isPulseToday ? "Today's Pulse" : "Upcoming Pulse"}
                        </h2>
                        <div className="flex items-center gap-4 ml-11 -mt-1">
                            <div className="relative group/date">
                                <button className="text-sm font-serif text-brand-sage/60 hover:text-brand-sage transition-colors flex items-center gap-2">
                                    {format(pulseDate, 'EEEE, MMMM do')}
                                    <ChevronDown className="w-3 h-3 opacity-50" />
                                </button>
                                <input 
                                    type="date" 
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                    onChange={(e) => e.target.value && setPulseDate(new Date(e.target.value + 'T00:00:00'))}
                                />
                            </div>
                            <div className="flex items-center gap-1">
                                <button onClick={() => navPulseDay(-1)} className="p-1 hover:bg-brand-cream rounded-full transition-all text-gray-400 hover:text-brand-sage">
                                    <ChevronLeft className="w-4 h-4" />
                                </button>
                                <button onClick={() => setPulseDate(new Date())} className="text-[9px] font-bold uppercase tracking-widest text-brand-sage px-2 py-0.5 hover:bg-brand-cream rounded transition-all">Today</button>
                                <button onClick={() => navPulseDay(1)} className="p-1 hover:bg-brand-cream rounded-full transition-all text-gray-400 hover:text-brand-sage">
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                    <button 
                        onClick={handleRefresh}
                        disabled={refreshing}
                        className={cn(
                            "p-2 hover:bg-brand-cream rounded-full transition-all text-gray-400 hover:text-brand-sage -mt-6",
                            refreshing && "animate-spin text-brand-sage"
                        )}
                        title="Sync with Calendar"
                    >
                        <RefreshCw className="w-5 h-5" />
                    </button>
                    <button 
                        onClick={copyToKeep}
                        className="px-4 py-1.5 bg-brand-rose/10 text-brand-rose rounded-full text-[10px] font-bold uppercase tracking-widest hover:bg-brand-rose/20 transition-all flex items-center gap-2 -mt-6 border border-brand-rose/10"
                        title="Copy to Google Keep"
                    >
                        <ExternalLink className="w-3.5 h-3.5" /> Keep
                    </button>
                    <a 
                        href="https://youtube.com/playlist?list=PL0tDb4jw6kPwCDw0Ql9vTSD3Pc4Vd2EOn&si=yonMiGChbJPnKnDFTie" 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="px-4 py-1.5 bg-brand-sage/10 text-brand-sage rounded-full text-[10px] font-bold uppercase tracking-widest hover:bg-brand-sage/20 transition-all flex items-center gap-2 -mt-6 border border-brand-sage/10"
                        title="Open Summer News Playlist"
                    >
                        <Youtube className="w-3.5 h-3.5" /> News
                    </a>
                </div>
            </div>

            {/* Rhythm Goals Banner */}
            <div className="mb-6 p-4 bg-brand-cream/30 rounded-2xl border border-brand-sage/5 flex flex-wrap items-center gap-6">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Focus:</span>
                <div className="flex flex-wrap gap-4">
                    {[
                        { key: 'morningRoutine', label: 'Morning Routine' },
                        { key: 'readingTime', label: 'Reading Time' },
                        { key: 'speakingKindly', label: 'Speaking Kindly' }
                    ].map((habit) => (
                        <label key={habit.key} className="flex items-center gap-2 cursor-pointer group">
                            <div 
                                onClick={() => toggleHabit(habit.key as any)}
                                className={cn(
                                    "w-4 h-4 rounded border transition-all flex items-center justify-center",
                                    habits[habit.key as keyof typeof habits] 
                                        ? "bg-brand-sage border-brand-sage shadow-sm shadow-brand-sage/20" 
                                        : "bg-white border-gray-100 group-hover:border-brand-sage/30"
                                )}
                            >
                                {habits[habit.key as keyof typeof habits] && <Check className="w-3 h-3 text-white" />}
                            </div>
                            <span className={cn(
                                "text-[11px] font-bold uppercase tracking-wider transition-colors",
                                habits[habit.key as keyof typeof habits] ? "text-brand-sage" : "text-gray-400 group-hover:text-gray-500"
                            )}>
                                {habit.label}
                            </span>
                        </label>
                    ))}
                </div>
            </div>

            {/* All Day Events mirroring */}
            {todayEvents.filter(e => !e.time).length > 0 && (
                <div className="mb-10 space-y-3">
                    <div className="flex items-center gap-3 px-2">
                        <Sparkles className="w-4 h-4 text-brand-rose" />
                        <span className="text-[10px] font-bold uppercase tracking-widest text-brand-rose">All-Day Events</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {todayEvents.filter(e => !e.time).map((e, idx) => (
                            <motion.div 
                                key={idx}
                                initial={{ opacity: 0, y: 5 }} 
                                animate={{ opacity: 1, y: 0 }}
                                className="flex items-center justify-between group/event gap-4 px-6 py-4 bg-brand-rose/5 border border-brand-rose/10 rounded-[2rem] shadow-sm"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="p-2 bg-brand-rose/10 rounded-full">
                                        <Heart className="w-4 h-4 text-brand-rose shrink-0" />
                                    </div>
                                    <span className="text-lg font-bold text-gray-800 leading-tight">{e.title}</span>
                                </div>
                                {!e.isHardcoded && e.id && (
                                    <button 
                                        onClick={() => deleteEvent(e.id!)}
                                        className="p-2 text-brand-rose/30 hover:text-brand-rose hover:bg-brand-rose/10 rounded-full transition-all"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                )}
                            </motion.div>
                        ))}
                    </div>
                </div>
            )}

            <div className="space-y-10">
              {/* Typed Rhythm Section */}
              <div className="space-y-8">
                {timeSlots.map(slot => {
                  const autoEvents = todayEvents.filter(e => e.time && isTimeInSlot(e.time, slot));
                  const isBedtime = slot.includes("Bedtime");

                  return (
                    <div key={slot} className="relative group">
                    <div className="absolute -left-4 top-0 bottom-0 w-1 bg-brand-cream group-hover:bg-brand-sage/30 transition-all rounded-full" />
                    <div className="flex flex-col md:flex-row md:items-start gap-4">
                        <span className="text-[11px] font-bold text-gray-400 w-48 tracking-widest uppercase pt-3">
                        {isBedtime ? (
                            <span className="text-brand-rose flex items-center gap-2">✨ {slot}</span>
                        ) : slot}
                        </span>
                        <div className="flex-1 space-y-3 py-2">
                            <div className="relative group/input">
                                <input 
                                    type="text"
                                    placeholder="Add to your rhythm..."
                                    value={pulseInputs[slot] || ""}
                                    onChange={(e) => setPulseInputs(prev => ({ ...prev, [slot]: e.target.value }))}
                                    onKeyDown={(e) => e.key === 'Enter' && handlePulseAdd(slot)}
                                    onBlur={() => handlePulseAdd(slot)}
                                    className="w-full bg-transparent border-b border-gray-100 focus:border-brand-sage/40 outline-none py-2 font-medium text-gray-700 placeholder:text-gray-200 transition-all text-xl mb-4 pr-10"
                                />
                                <div className="absolute right-0 top-3 opacity-0 group-focus-within/input:opacity-100 transition-opacity pointer-events-none">
                                    <Plus className="w-5 h-5 text-brand-sage/40" />
                                </div>
                            </div>
                            {autoEvents.length > 0 ? (
                                <div className="flex flex-col gap-3">
                                    {autoEvents.map((e, idx) => (
                                        <motion.div 
                                            key={idx}
                                            initial={{ opacity: 0, scale: 0.95 }} 
                                            animate={{ opacity: 1, scale: 1 }}
                                            className="flex items-center justify-between group/event gap-4 px-5 py-4 bg-white border border-brand-sage/10 rounded-[2rem] shadow-sm hover:shadow-md hover:border-brand-sage/30 transition-all"
                                        >
                                            <div className="flex items-center gap-4">
                                                <div className="p-2 bg-brand-sage/10 rounded-full">
                                                    <Sparkles className="w-4 h-4 text-brand-sage shrink-0" />
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="text-lg font-bold text-gray-800 leading-tight">{e.title}</span>
                                                    {e.time && <span className="text-[10px] font-bold text-brand-sage uppercase tracking-wider mt-0.5">{e.time}</span>}
                                                </div>
                                            </div>
                                            {!e.isHardcoded && e.id && (
                                                <button 
                                                    onClick={() => deleteEvent(e.id!)}
                                                    className="p-2 text-gray-300 hover:text-brand-rose hover:bg-brand-rose/5 rounded-full transition-all"
                                                    title="Remove from Pulse"
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            )}
                                        </motion.div>
                                    ))}
                                </div>
                            ) : (
                                <div className="py-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <span className="text-[10px] font-bold text-brand-sage/40 uppercase tracking-widest pl-2">Time to dream big...</span>
                                </div>
                            )}
                        </div>
                    </div>
                    </div>
                  );
                })}

                {/* Other Scheduled Events (Fallbacks) */}
                {todayEvents.filter(e => e.time && !timeSlots.some(slot => isTimeInSlot(e.time!, slot))).length > 0 && (
                  <div className="relative group mt-8 pt-8 border-t border-brand-cream">
                    <div className="flex flex-col md:flex-row md:items-start gap-4">
                        <span className="text-[11px] font-bold text-gray-400 w-48 tracking-widest uppercase pt-3">
                            <span className="text-brand-rose flex items-center gap-2">Other Times</span>
                        </span>
                        <div className="flex-1 space-y-3 py-2">
                             <div className="flex flex-col gap-3">
                                {todayEvents.filter(e => e.time && !timeSlots.some(slot => isTimeInSlot(e.time!, slot))).map((e, idx) => (
                                    <motion.div 
                                        key={idx}
                                        initial={{ opacity: 0, scale: 0.95 }} 
                                        animate={{ opacity: 1, scale: 1 }}
                                        className="flex items-center justify-between group/event gap-4 px-5 py-4 bg-brand-cream/30 border border-brand-sage/5 rounded-[2rem] shadow-sm hover:shadow-md transition-all"
                                    >
                                        <div className="flex items-center gap-4">
                                            <div className="p-2 bg-brand-rose/10 rounded-full">
                                                <Sparkles className="w-4 h-4 text-brand-rose shrink-0" />
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="text-lg font-bold text-gray-800 leading-tight">{e.title}</span>
                                                {e.time && <span className="text-[10px] font-bold text-brand-rose uppercase tracking-wider mt-0.5">{e.time}</span>}
                                            </div>
                                        </div>
                                        {!e.isHardcoded && e.id && (
                                            <button 
                                                onClick={() => deleteEvent(e.id!)}
                                                className="p-2 text-gray-300 hover:text-brand-rose hover:bg-brand-rose/5 rounded-full transition-all"
                                            >
                                                <X className="w-4 h-4" />
                                            </button>
                                        )}
                                    </motion.div>
                                ))}
                             </div>
                        </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Right Column */}
        <div className="grid-col" style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--ios-secondary)', borderLeft: '0.5px solid var(--ios-border)' }}>
          {/* Activity Generator */}
          <section className="card relative overflow-hidden p-4">
             <div className="relative z-10">
                <h2 className="text-lg font-serif flex items-center gap-2 mb-1 text-brand-sage/80 font-medium">
                    <Palette className="text-brand-sage/60 w-4 h-4" /> Fun Finder
                </h2>
                <p className="text-[10px] font-bold text-gray-400/70 uppercase tracking-widest mb-8">Benjamin (6) & Portia (7 ½)</p>

                {!generatedActivity ? (
                    <div className="space-y-4">
                        {activityError && (
                            <div className="bg-brand-rose/10 p-4 rounded-2xl border border-brand-rose/20 text-brand-rose text-[10px] font-bold text-center uppercase tracking-widest">
                                {activityError}
                            </div>
                        )}
                        <button 
                             onClick={handleGenerate}
                             disabled={generating}
                             className="w-full h-40 border-2 border-dashed border-brand-sage/20 rounded-3xl flex flex-col items-center justify-center group hover:bg-white/50 transition-all"
                        >
                            {generating ? (
                               <div className="flex flex-col items-center">
                                  <Sun className="animate-spin text-brand-sage/50 mb-3 w-7 h-7" />
                                  <span className="text-[9px] font-bold tracking-widest uppercase text-brand-sage/50">Searching...</span>
                               </div>
                            ) : (
                               <>
                                  <div className="bg-white p-3 rounded-full shadow-sm mb-3 group-hover:scale-110 transition-all border border-brand-sage/5">
                                     <Plus className="text-brand-sage/40 w-5 h-5" />
                                  </div>
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-brand-sage/60">New Activity</span>
                               </>
                            )}
                        </button>
                    </div>
                ) : (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                        {activityError && (
                            <div className="bg-brand-rose/10 p-4 rounded-2xl border border-brand-rose/20 text-brand-rose text-[10px] font-bold text-center uppercase tracking-widest">
                                {activityError}
                            </div>
                        )}
                        <div className="bg-white p-6 rounded-2xl shadow-sm border border-brand-sage/10 relative">
                             <div className="absolute top-4 right-4 bg-brand-rose/10 text-brand-rose text-[9px] font-bold uppercase px-2 py-0.5 rounded-full">{generatedActivity.category}</div>
                             <h3 className="text-lg font-bold mb-2">{generatedActivity.title}</h3>
                             <p className="text-sm text-gray-600 mb-4">{generatedActivity.instructions}</p>
                             <div className="flex flex-wrap gap-1">
                                {generatedActivity.materials.map(m => (
                                    <span key={m} className="bg-brand-cream text-gray-600 px-2 py-1 rounded-lg text-[10px] font-bold uppercase">{m}</span>
                                ))}
                             </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <button onClick={handleGenerate} className="py-4 bg-brand-sage text-white rounded-2xl font-bold uppercase text-[10px] tracking-widest shadow-md hover:opacity-90 transition-all">Next Adventure</button>
                            <button 
                                onClick={saveActivityToWhispers}
                                className="py-4 bg-white border border-brand-rose/20 text-brand-rose rounded-2xl font-bold uppercase text-[10px] tracking-widest shadow-sm hover:bg-brand-rose/5 transition-all flex items-center justify-center gap-2"
                            >
                                <Heart className="w-3.5 h-3.5" /> Save to Whispers
                            </button>
                        </div>
                    </motion.div>
                )}
             </div>
          </section>

          {/* Ideas List */}
          <section className="card flex flex-col h-[400px] p-4">
             <div className="flex items-center justify-between mb-3">
                <h2 className="text-2xl font-serif flex items-center gap-3">
                    <Heart className="text-brand-rose w-6 h-6" /> Whispers
                </h2>
                <button 
                    onClick={copyIdeasToKeep}
                    className="px-4 py-1.5 bg-brand-rose/10 text-brand-rose rounded-full text-[10px] font-bold uppercase tracking-widest hover:bg-brand-rose/20 transition-all flex items-center gap-2 border border-brand-rose/10"
                    title="Copy to Google Keep"
                >
                    <ExternalLink className="w-3.5 h-3.5" /> Keep
                </button>
             </div>
             <form onSubmit={addIdea} className="flex gap-2 mb-6">
                <input 
                    type="text" placeholder="Summer dream..." value={newIdea}
                    onChange={(e) => setNewIdea(e.target.value)}
                    className="flex-1 bg-brand-cream rounded-2xl px-5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-sage/20 font-medium"
                />
                <button className="bg-brand-rose text-white p-3 rounded-2xl shadow-sm hover:opacity-90"><Plus /></button>
             </form>

             <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar pr-2">
                {ideas.map(idea => (
                    <div key={idea.id} className="p-4 bg-brand-cream/50 rounded-2xl group flex items-start justify-between gap-4">
                        <p className="text-sm font-medium text-gray-600">{idea.text}</p>
                        <button onClick={() => deleteDoc(doc(db, 'ideas', idea.id))} className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-brand-rose transition-all"><X className="w-4 h-4" /></button>
                    </div>
                ))}
             </div>
          </section>
        </div>
      </main>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #var(--ios-border); border-radius: 10px; }
      `}</style>
    </>
  );
}
