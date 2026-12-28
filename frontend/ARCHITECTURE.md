# PixelMatch Frontend Architecture

## 1. Overview

PixelMatch is a production-grade React frontend application built for a hybrid photography
service platform. The architecture is designed to be scalable, maintainable, modular, and
role-driven. It strictly separates UI, logic, data fetching, and state management concerns.

## 2. Role Taxonomy

| Role         | Portal  | Description                                          |
|--------------|---------|------------------------------------------------------|
| End User     | client  | Searches, books, and communicates with photographers |
| Photographer | photographer | Manages profile, accepts bookings, hires freelancers |
| Admin        | admin   | Verifies profiles, manages users, views analytics    |

A Photographer operates in one of two sub-roles per project:
- **Contractor** - Accepts client bookings, hires and manages Freelancers
- **Freelancer** - Joins projects created by a Contractor

## 3. Folder Structure

```
src/
  components/         # Pure UI layer — no API calls
    booking/          # Booking-related reusable UI
    card/             # Generic card layouts
    chat/             # Chat UI components
    common/           # Cross-cutting UI (buttons, inputs, dialogs)
    photographer/     # Photographer-specific reusable UI
    print-store/      # Print store item UI
    shared/           # Error boundaries, toasts, layouts, breadcrumbs
  context/            # React context providers
  guards/             # Route access guards (auth + role)
  hooks/              # Business logic layer — one hook per feature
  pages/
    admin/            # Admin portal screens
    client/           # End-user portal screens
    photographer/     # Photographer portal screens
  routes/
    admin/            # Admin route definitions
    client/           # Client route definitions
    photographer/     # Photographer route definitions
  services/           # API layer — all HTTP calls live here
    chat/             # Socket and chat-specific API services
  store/              # Global state (Zustand stores)
    auth/
    chat/
    notification/
  styles/             # Global CSS variables and base styles
  utils/
    constants/        # API URLs, route paths, app-wide enums
```

## 4. Data Flow (Strict)

```
Page Component
  → Custom Hook (useXxx)
    → Service Function (xxx.service.js)
      → API Constant (api-url.constant.js)
        → Backend REST API
```

## 5. Layer Rules

| Layer      | Allowed                         | Forbidden                        |
|------------|--------------------------------|----------------------------------|
| Component  | Render, props, local UI state  | API calls, business logic        |
| Hook       | useState, useEffect, services  | Direct axios/fetch calls         |
| Service    | axios via request-service      | Component imports, hooks         |
| Store      | Global shared state            | API calls directly               |
| Utils      | Pure functions only            | Side effects, API calls          |

## 6. Feature-to-Module Mapping (SRS Alignment)

| SRS ID | Feature                    | Service File                          | Hook File                        |
|--------|----------------------------|---------------------------------------|----------------------------------|
| FR-1   | User Authentication        | auth.service.js                       | useAuth.js                       |
| FR-2   | Photographer Profile Mgmt  | photographer-profile.service.js       | usePhotographerProfile.js        |
| FR-3   | Smart Availability Calendar| availability-calendar.service.js      | useAvailabilityCalendar.js       |
| FR-4   | Search and Discovery       | photographer-search.service.js        | usePhotographerSearch.js         |
| FR-5   | Booking Management         | booking.service.js                    | useBooking.js                    |
| FR-6   | Mood Board Management      | mood-board.service.js                 | useMoodBoard.js                  |
| FR-7   | Real Time Chat             | chat/chat-api.service.js + socket.service.js | useChat.js              |
| FR-8   | Print Store Management     | print-store.service.js                | usePrintStore.js                 |
| FR-9   | Reviews and Ratings        | reviews-ratings.service.js            | useReviewsRatings.js             |
| FR-10  | Payment Tracking           | payment-tracking.service.js           | usePaymentTracking.js            |
| FR-11  | Notification Management    | notification.service.js               | useNotifications.js              |
| FR-12  | Testimonial Management     | testimonial.service.js                | useTestimonial.js                |
| FR-13  | Photographer Verification  | photographer-verification.service.js  | usePhotographerVerification.js   |
| FR-14  | Freelancer Hiring          | freelancer-hiring.service.js          | useFreelancerHiring.js           |
| FR-15  | Complaint Management       | complaint.service.js                  | useComplaint.js                  |
| FR-16  | Analytics and Reports      | analytics.service.js                  | useAnalytics.js                  |

## 7. Protected Route Pattern

```jsx
// Wrap any page with role enforcement
<ProtectedRoute allowedRoles={["admin"]}>
  <AdminDashboard />
</ProtectedRoute>
```

Roles: `"admin"` | `"client"` | `"photographer"`

## 8. Environment Variables

```env
REACT_APP_API_BASE_URL=https://api.pixelmatch.com
REACT_APP_SOCKET_URL=wss://api.pixelmatch.com
REACT_APP_GOOGLE_CLIENT_ID=your_google_client_id
REACT_APP_CLOUDINARY_CLOUD_NAME=your_cloud_name
```

## 9. Naming Conventions

- Files: `kebab-case.js` / `PascalCase.jsx` for components
- Hooks: `useCamelCase.js`
- Services: `feature-name.service.js`
- Constants: `feature-name.constant.js`
- Stores: `useFeatureNameStore.js`
