/**
 * OnboardingCarousel — 3-slide feature walkthrough (screens 2, 3, 4)
 *
 * Slide 1: Find the Perfect Photographer (search/discovery)
 * Slide 2: Smart Calendar Availability
 * Slide 3: Communicate & Collaborate (chat/mood boards)
 *
 * Features:
 * - Full-bleed card image top half with dark gradient
 * - White + accent-colour split headline
 * - Dot pagination indicator
 * - Skip (jump to login) / Next / Get Started buttons
 * - Swipe gesture support via Framer Motion drag
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import Button from '@/components/ui/Button';

// ─── Slide Data ───────────────────────────────────────────────────────────────

interface Slide {
  id:          number;
  headline:    string;               // White portion
  accentText:  string;               // Blue accent portion
  description: string;
  imageUrl:    string;
  imageAlt:    string;
}

const SLIDES: Slide[] = [
  {
    id: 1,
    headline:    'Find the Perfect',
    accentText:  'Photographer',
    description: 'Search verified photographers by city, specialization, rating and budget.',
    imageUrl:    'https://images.unsplash.com/photo-1554048612-b6a482bc67e5?w=800&q=80',
    imageAlt:    'Photographer with camera in a city',
  },
  {
    id: 2,
    headline:    'Smart Calendar',
    accentText:  'Availability',
    description: 'Check real-time availability and book with confidence.',
    imageUrl:    'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&q=80',
    imageAlt:    'Calendar booking interface preview',
  },
  {
    id: 3,
    headline:    'Communicate &',
    accentText:  'Collaborate',
    description: 'Chat, share ideas, Mood boards and make your vision a reality.',
    imageUrl:    'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?w=800&q=80',
    imageAlt:    'Two people collaborating on a project',
  },
];

// ─── Slide Card Images (specific to each slide) ───────────────────────────────

const SlideVisual: React.FC<{ slide: Slide; index: number }> = ({ slide, index }) => {
  // Slide 2 renders a mini calendar card overlay
  if (index === 1) {
    return (
      <div className="relative w-full h-full">
        <img src={slide.imageUrl} alt={slide.imageAlt} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg-base/20 to-bg-base/80" />
        {/* Mini calendar card */}
        <div className="absolute bottom-6 left-4 right-4 bg-bg-surface/95 backdrop-blur-sm rounded-xl p-4 border border-border-subtle">
          <div className="flex items-center justify-between mb-3">
            <span className="text-caption text-text-muted">May 2025</span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {['M','T','W','T','F','S','S'].map((d, i) => (
              <span key={i} className="text-label text-text-muted font-medium">{d}</span>
            ))}
            {[28,29,30,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25].map((d, i) => (
              <span key={i}
                className={`text-caption w-6 h-6 flex items-center justify-center mx-auto rounded-full
                  ${d === 12 ? 'bg-accent-blue text-white font-semibold' : ''}
                  ${d === 24 ? 'bg-success text-white font-semibold' : ''}
                  ${d < 28 ? 'text-text-primary' : 'text-text-muted'}`}
              >{d}</span>
            ))}
          </div>
          <div className="flex items-center gap-4 mt-3">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-success inline-block" />
              <span className="text-label text-text-muted">Available</span></span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-accent-blue inline-block" />
              <span className="text-label text-text-muted">Booked</span></span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-warning inline-block" />
              <span className="text-label text-text-muted">Busy</span></span>
          </div>
        </div>
      </div>
    );
  }

  // Slide 3: chat bubble overlay
  if (index === 2) {
    return (
      <div className="relative w-full h-full">
        <img src={slide.imageUrl} alt={slide.imageAlt} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg-base/30 to-bg-base/80" />
        {/* Chat bubbles */}
        <div className="absolute bottom-10 left-4 right-4 flex flex-col gap-2">
          <div className="self-start bg-bg-surface/90 backdrop-blur-sm rounded-xl rounded-bl-sm px-3 py-2 max-w-[75%] border border-border-subtle">
            <p className="text-body-sm text-text-primary">Hi Are you available on 12th May?</p>
          </div>
          <div className="self-end rounded-xl rounded-br-sm px-3 py-2 max-w-[75%]"
               style={{ background: 'linear-gradient(135deg, #3B7EF6 0%, #5B95F8 100%)' }}>
            <p className="text-body-sm text-white">Yes, I am available on 12th May.</p>
          </div>
        </div>
      </div>
    );
  }

  // Default: slide 1
  return (
    <div className="relative w-full h-full">
      <img src={slide.imageUrl} alt={slide.imageAlt} className="absolute inset-0 w-full h-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent to-bg-base/85" />
      {/* Rating badge */}
      <div className="absolute bottom-6 left-4 bg-bg-surface/80 backdrop-blur-sm px-3 py-1.5 rounded-full border border-border-subtle flex items-center gap-1.5">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5 text-star-gold" viewBox="0 0 20 20" fill="currentColor"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>
        <span className="text-caption text-text-primary font-semibold">4.9k</span>
      </div>
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

const OnboardingCarousel: React.FC = () => {
  const navigate  = useNavigate();
  const [current, setCurrent] = useState(0);
  const [direction, setDirection] = useState(1); // 1 = forward, -1 = backward

  const isLast = current === SLIDES.length - 1;

  const goTo = (index: number) => {
    setDirection(index > current ? 1 : -1);
    setCurrent(index);
  };

  const handleNext = () => {
    if (isLast) {
      navigate('/login');
    } else {
      goTo(current + 1);
    }
  };

  const handleSkip = () => navigate('/login');

  // Swipe handler
  const handleDragEnd = (_: unknown, info: { offset: { x: number } }) => {
    if (info.offset.x < -50 && !isLast) goTo(current + 1);
    if (info.offset.x > 50 && current > 0) goTo(current - 1);
  };

  const slideVariants = {
    enter:  (dir: number) => ({ opacity: 0, x: dir * 30 }),
    center: { opacity: 1, x: 0, transition: { duration: 0.4 } },
    exit:   (dir: number) => ({ opacity: 0, x: dir * -30, transition: { duration: 0.25 } }),
  };

  const slide = SLIDES[current];

  return (
    <div className="relative w-full h-screen flex flex-col bg-bg-base overflow-hidden">
      {/* Top image area — 55% height */}
      <div className="relative flex-shrink-0" style={{ height: '55%' }}>
        <AnimatePresence initial={false} custom={direction} mode="wait">
          <motion.div
            key={slide.id}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.1}
            onDragEnd={handleDragEnd}
            className="absolute inset-0"
          >
            <SlideVisual slide={slide} index={current} />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom content area */}
      <div className="flex flex-col flex-1 px-screen-x pt-7 pb-10 justify-between">
        <AnimatePresence mode="wait">
          <motion.div
            key={`text-${current}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.3 } }}
            exit={{ opacity: 0, y: -10, transition: { duration: 0.2 } }}
          >
            {/* Headline */}
            <h2 className="text-display font-bold text-text-primary leading-tight">
              {slide.headline}{' '}
              <span className="text-accent-blue">{slide.accentText}</span>
            </h2>
            {/* Description */}
            <p className="mt-3 text-body text-text-secondary leading-relaxed">
              {slide.description}
            </p>
          </motion.div>
        </AnimatePresence>

        <div className="flex flex-col gap-5">
          {/* Dot pagination */}
          <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Onboarding slides">
            {SLIDES.map((_, i) => (
              <button
                key={i}
                role="tab"
                aria-selected={i === current}
                aria-label={`Slide ${i + 1}`}
                onClick={() => goTo(i)}
                className={`transition-all duration-300 rounded-full ${
                  i === current
                    ? 'w-6 h-2 bg-accent-blue'
                    : 'w-2 h-2 bg-text-muted/50'
                }`}
              />
            ))}
          </div>

          {/* Buttons */}
          <div className="flex flex-col gap-3">
            <Button
              variant="primary-blue"
              onClick={handleNext}
              id={`onboarding-${isLast ? 'get-started' : 'next'}-btn`}
            >
              {isLast ? 'Get Started' : 'Next'}
            </Button>

            {!isLast && (
              <button
                onClick={handleSkip}
                className="text-body font-medium text-text-muted py-2 hover:text-text-secondary transition-colors"
              >
                Skip
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default OnboardingCarousel;
