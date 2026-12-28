/**
 * SplashScreen — App entry point (screen 1)
 *
 * Full-bleed background image (photographer silhouette),
 * PixelMatch logo centred, tagline, and bottom shimmer bar.
 * Auto-navigates to onboarding after 2.5s if user has no session.
 */

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { STORAGE_KEYS } from '@/api/axiosClient';

// Framer Motion variants
const logoVariants = {
  hidden:  { opacity: 0, scale: 0.8 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.6, ease: [0.34, 1.56, 0.64, 1] },
  },
};

const taglineVariants = {
  hidden:  { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { delay: 0.35, duration: 0.5 } },
};

const SplashScreen: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    // If user already has a token, skip onboarding and navigate based on role
    const token = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    const role  = localStorage.getItem(STORAGE_KEYS.USER_ROLE);
    const target = !token
      ? '/onboarding'
      : role === 'admin'
        ? '/admin/dashboard'
        : role === 'photographer'
          ? '/photographer/dashboard'
          : '/home';

    const timer = setTimeout(() => {
      navigate(target, { replace: true });
    }, 2500);
    return () => clearTimeout(timer);
  }, [navigate]);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-bg-base">
      {/* Full-bleed background — mountain/photographer landscape */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: `url('https://images.unsplash.com/photo-1502920917128-1aa500764cbd?w=900&q=80')`,
        }}
        role="img"
        aria-label="Mountain landscape with photographer"
      />

      {/* Dark overlay — top transparent, bottom heavy */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, rgba(10,10,15,0.25) 0%, rgba(10,10,15,0.55) 40%, rgba(10,10,15,0.95) 80%, #0A0A0F 100%)',
        }}
        aria-hidden="true"
      />

      {/* Content */}
      <div className="relative z-10 flex flex-col items-center justify-end h-full pb-16 px-screen-x">
        {/* Logo mark */}
        <motion.div
          variants={logoVariants}
          initial="hidden"
          animate="visible"
          className="flex flex-col items-center gap-4"
        >
          {/* PixelMatch aperture icon */}
          <div className="w-16 h-16 rounded-xl flex items-center justify-center"
               style={{ background: 'linear-gradient(135deg, #3B7EF6 0%, #7C3AED 100%)' }}>
            <svg xmlns="http://www.w3.org/2000/svg" className="w-9 h-9 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
              <circle cx="12" cy="12" r="3" strokeWidth={2} />
              <path strokeLinecap="round" d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
            </svg>
          </div>

          {/* Brand name */}
          <h1 className="text-display font-bold text-text-primary tracking-tight">
            PixelMatch
          </h1>
        </motion.div>

        {/* Tagline */}
        <motion.p
          variants={taglineVariants}
          initial="hidden"
          animate="visible"
          className="mt-3 text-body text-text-secondary tracking-wide"
        >
          Find. Connect. Capture.
        </motion.p>

        {/* Rating badge */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6, duration: 0.5 }}
          className="mt-6 flex items-center gap-1.5 bg-bg-surface/80 backdrop-blur-sm
                     px-3 py-1.5 rounded-full border border-border-subtle"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-star-gold" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
          <span className="text-caption font-semibold text-text-primary">4.9</span>
          <span className="text-caption text-text-muted">· 2,400+ photographers</span>
        </motion.div>

        {/* Bottom progress shimmer */}
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 2.4, ease: 'linear' }}
          className="mt-10 w-24 h-0.5 rounded-full"
          style={{
            transformOrigin: 'left',
            background: 'linear-gradient(90deg, #3B7EF6 0%, #7C3AED 100%)',
          }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
};

export default SplashScreen;
