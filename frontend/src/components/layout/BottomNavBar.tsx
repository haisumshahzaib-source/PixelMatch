/**
 * BottomNavBar — Fixed app navigation bar
 *
 * 5-tab nav matching the screenshots exactly:
 * Home | Search | + (FAB) | Chats | Profile
 *
 * Active tab: accent colour + filled icon variant.
 * Center "+": floating action button with violet gradient.
 * Uses React Router's useLocation for active state detection.
 */

import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';

// ─── Nav Icons ────────────────────────────────────────────────────────────────

const HomeIcon: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={filled ? 0 : 1.8} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7m-9 2v8m0 0h4m-4 0H7m5 0v-8" />
  </svg>
);

const SearchIcon: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={filled ? 0 : 1.8} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
  </svg>
);

const ChatIcon: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={filled ? 0 : 1.8} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
  </svg>
);

const ProfileIcon: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={filled ? 0 : 1.8} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
);

// ─── Nav Config ───────────────────────────────────────────────────────────────

interface NavItem {
  id:     string;
  label:  string;
  path:   string;
  icon:   React.FC<{ filled: boolean }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home',    label: 'Home',    path: '/home',    icon: HomeIcon    },
  { id: 'search',  label: 'Search',  path: '/photographers', icon: SearchIcon  },
  { id: 'chats',   label: 'Chats',   path: '/messages', icon: ChatIcon   },
  { id: 'profile', label: 'Profile', path: '/profile', icon: ProfileIcon },
];

// ─── Component ────────────────────────────────────────────────────────────────

interface BottomNavBarProps {
  /** Override the FAB action path; defaults to create-post */
  fabPath?: string;
}

const BottomNavBar: React.FC<BottomNavBarProps> = ({
  fabPath = '/create',
}) => {
  const location = useLocation();
  const navigate  = useNavigate();

  const isActive = (path: string) => location.pathname.startsWith(path);

  return (
    <nav
      aria-label="Main navigation"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-app
                 bg-bg-surface border-t border-border-subtle pb-safe z-50"
    >
      <div className="flex items-center justify-around px-2 h-[68px]">
        {/* Left two items */}
        {NAV_ITEMS.slice(0, 2).map((item) => (
          <NavButton
            key={item.id}
            item={item}
            active={isActive(item.path)}
            onClick={() => navigate(item.path)}
          />
        ))}

        {/* Centre FAB */}
        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={() => navigate(fabPath)}
          aria-label="Create post"
          className="w-14 h-14 rounded-full flex items-center justify-center shadow-fab -mt-5"
          style={{ background: 'linear-gradient(135deg, #7C3AED 0%, #8B5CF6 100%)' }}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-7 w-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
        </motion.button>

        {/* Right two items */}
        {NAV_ITEMS.slice(2).map((item) => (
          <NavButton
            key={item.id}
            item={item}
            active={isActive(item.path)}
            onClick={() => navigate(item.path)}
          />
        ))}
      </div>
    </nav>
  );
};

// ─── NavButton ────────────────────────────────────────────────────────────────

interface NavButtonProps {
  item:    NavItem;
  active:  boolean;
  onClick: () => void;
}

const NavButton: React.FC<NavButtonProps> = ({ item, active, onClick }) => (
  <motion.button
    whileTap={{ scale: 0.9 }}
    onClick={onClick}
    aria-label={item.label}
    aria-current={active ? 'page' : undefined}
    className="flex flex-col items-center gap-0.5 px-3 py-1 no-select"
  >
    <span
      className={`transition-colors duration-200 ${
        active ? 'text-accent-blue' : 'text-text-muted'
      }`}
    >
      <item.icon filled={active} />
    </span>
    <span
      className={`text-label font-medium transition-colors duration-200 ${
        active ? 'text-accent-blue' : 'text-text-muted'
      }`}
    >
      {item.label}
    </span>
  </motion.button>
);

export default BottomNavBar;
