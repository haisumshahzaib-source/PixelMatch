/**
 * SignupPage — Web Admin Portal Notice
 *
 * In accordance with the non-negotiable product architecture:
 * - The web application is exclusively for authorized platform administrators.
 * - Client and freelancer registration & onboarding take place strictly on the mobile app.
 * - Platform administrators are provisioned securely via backend administrative provisioning.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';

const SignupPage: React.FC = () => {
  return (
    <div className="min-h-screen w-full bg-bg-base flex items-center justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.45 } }}
        className="w-full max-w-md flex flex-col gap-6 p-8 rounded-2xl border border-border-subtle bg-bg-surface shadow-2xl text-center"
      >
        {/* Logo + Header */}
        <div className="flex flex-col items-center gap-2">
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center mb-1"
            style={{ background: 'linear-gradient(135deg, #3B7EF6 0%, #7C3AED 100%)' }}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-7 h-7 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" strokeWidth={2} />
              <path strokeLinecap="round" d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2" />
            </svg>
          </div>
          <h1 className="text-h2 font-bold text-text-primary">Admin Web Portal</h1>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-caption font-semibold">
            <span>Public Registration Restricted</span>
          </div>
        </div>

        {/* Informative Body */}
        <div className="space-y-3 text-body-sm text-text-secondary text-left bg-bg-surface-2/60 p-4 rounded-xl border border-border-subtle">
          <p>
            <strong className="text-text-primary">Clients &amp; Freelancers:</strong> Registration and marketplace workflows are hosted exclusively on the <strong className="text-accent-blue">PixelMatch Mobile App</strong>. Please download the mobile app to create your account.
          </p>
          <p>
            <strong className="text-text-primary">Platform Administrators:</strong> Administrative accounts cannot be registered publicly. Administrators must be provisioned securely by system leadership.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-3">
          <Link
            to="/login"
            className="w-full py-3 px-4 rounded-xl bg-accent-blue text-white font-semibold hover:bg-accent-blue/90 transition-colors shadow-md text-center text-body-sm"
          >
            Return to Admin Login
          </Link>
        </div>
      </motion.div>
    </div>
  );
};

export default SignupPage;
