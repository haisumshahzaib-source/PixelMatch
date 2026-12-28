# PixelMatch - Frontend Interaction Inventory (Flutter Mobile & Admin Web)

Comprehensive catalog of all interactive elements, controls, handlers, and side effects across:
1. **Flutter Mobile Application** (End User, Contractor, Freelancer)
2. **Admin Web Dashboard** (System Administration, Moderation, Dispute Handling)

---

## 1. Summary Metrics

- **Flutter Mobile Screens**: 21
- **Flutter Interactive Elements**: 365 (162 buttons/icon buttons, 24 inputs, 179 gestures/callbacks)
- **Admin Web Dashboard Pages**: 8
- **Admin Web Interactive Elements**: 88 (buttons, form inputs, filters, moderation modals)
- **Total In-Scope Interactive Triggers**: 453 (Excluding legacy stray non-admin web pages)

---

## 2. Flutter Mobile Application Inventory (End User, Contractor, Freelancer)

### 2.1 Authentication & Onboarding
- **`splash_onboarding_screen.dart`**:
  - *Explore CTA Button*: `onTap` -> Navigates to `AuthScreen` or `MainNavigationScreen`.
  - *Onboarding PageView*: `onPageChanged` -> Updates slide indicators (1–3).
  - *Skip Button*: `onTap` -> Sets `has_seen_onboarding=true` and enters auth.
- **`auth_screen.dart`**:
  - *Mode Tab ("Sign In" vs "Register")*: `onTap` -> Toggles `_isLogin` state; animates form.
  - *Email Field*: `onChanged` -> Validates email syntax.
  - *Password Field*: `onChanged` -> Validates min 6 chars; eye icon toggles obscurity.
  - *Full Name Field (Register only)*: `onChanged` -> Captures user name.
  - *Role Selection Chips (Register only)*: `onSelected` -> Toggles `client` or `photographer`.
  - *Terms & Privacy Checkbox*: `onChanged` -> Toggles agreement state.
  - *Primary Submit Button*: `onPressed` -> `_handleLogin` / `_handleRegister`. Invokes `POST /auth/login` or `POST /auth/register`. Disables button while loading.
  - *Google Sign In Button*: `onPressed` -> Initiates OAuth flow.
  - *Forgot Password Link*: `onTap` -> Pushes `ForgotPasswordScreen`.
- **`forgot_password_screen.dart`**:
  - *Email Field*: `onChanged` -> Captures email.
  - *Send Reset Link Button*: `onPressed` -> `POST /auth/forgot-password`. Displays confirmation banner.

### 2.2 Discovery & Search (End User & Contractor)
- **`home_screen.dart`**:
  - *Location Header Bar*: `onTap` -> Opens location picker; updates search city.
  - *Notification Bell*: `onTap` -> Pushes `NotificationsScreen` with badge count.
  - *Message Bubble Icon*: `onTap` -> Pushes `ChatInboxScreen`.
  - *Category Icons Carousel*: `onTap` -> Filter search results by clicked category.
  - *Top Verified Photographers Cards*: `onTap` -> Pushes `PhotographerProfileScreen`.
- **`search_screen.dart`**:
  - *Search Input Field*: `onChanged` (debounced) -> `GET /photographers?search=...`.
  - *Filter Icon Button*: `onPressed` -> Opens `SearchFilterDialog`.
  - *Photographer Card*: `onTap` -> Pushes `PhotographerProfileScreen`.
- **`search_filter_dialog.dart`**:
  - *City Selector*: Dropdown selection.
  - *Category Chips*: Multi-select chips for specializations.
  - *Price Range Slider*: Dual thumb slider for `minPrice` and `maxPrice`.
  - *Rating Filter (3.5+, 4.0+, 4.5+)*: Single-select rating pills.
  - *Availability Date Picker*: Calendar modal to filter free dates.
  - *Apply Filters Button*: `onPressed` -> Emits filter payload; updates search grid.
  - *Reset Button*: `onPressed` -> Clears all filters back to defaults.

### 2.3 Photographer & Freelancer Profile
- **`photographer_profile_screen.dart`**:
  - *Portfolio Tabs ("All", "Portraits", "Weddings", "Landscape", "Events")*: `onTap` -> Filters gallery.
  - *Image Thumbnail*: `onTap` -> Opens full-screen image viewer.
  - *Equipment Tab*: `onTap` -> Displays camera body, lenses, lighting cards.
  - *Calendar Tab*: `onTap` -> Displays interactive availability calendar (Booked, On Hold, Free).
  - *Testimonials Tab*: `onTap` -> Displays client reviews and endorsements.
  - *Request Booking Floating CTA (Client mode)*: `onPressed` -> Opens booking request sheet.
  - *Message Photographer Button (Client mode)*: `onPressed` -> Pushes `ChatScreen`.
  - *Edit Profile / Packages (Own profile mode)*: `onPressed` -> Opens profile editing dialog.
  - *Upload Portfolio Image (Own profile mode)*: `onPressed` -> Image picker -> Cloudinary upload.
- **`user_profile_screen.dart`**:
  - *Switch Mode Card*: `onTap` -> Toggles Contractor / Freelancer mode via `POST /users/switch-role`.
  - *Payment History Tile*: `onTap` -> Pushes `PaymentHistoryScreen`.
  - *Disputes / Support Tile*: `onTap` -> Pushes `ComplaintScreen`.
  - *Logout Button*: `onTap` -> Invalidate JWT; routes to `AuthScreen`.

### 2.4 Booking Lifecycle & Team Formation (Client & Contractor)
- **`bookings_screen.dart`**:
  - *Filter Chips ("All", "Pending", "Confirmed", "Completed", "Cancelled")*: `onSelected` -> Filters bookings list.
  - *Booking Item Card*: `onTap` -> Pushes `BookingDetailsScreen`.
- **`booking_details_screen.dart`**:
  - *Accept Booking Button (Contractor)*: `onPressed` -> `PATCH /bookings/:id/status` (`status: accepted`).
  - *Decline Booking Button (Contractor)*: `onPressed` -> `PATCH /bookings/:id/status` (`status: rejected`).
  - *Cancel Booking Button (Client)*: `onPressed` -> `PATCH /bookings/:id/status` (`status: cancelled`).
  - *Pay Escrow Deposit Button (Client)*: `onPressed` -> Pushes `BookingPaymentsScreen`.
  - *Open Chat Button*: `onPressed` -> Pushes `ChatScreen` with booking context.
  - *Open Mood Board Button*: `onPressed` -> Pushes `MoodBoardScreen`.
  - *Need Freelancers / Invite Team (Contractor)*: `onPressed` -> Pushes freelancer search.
- **`booking_payments_screen.dart`**:
  - *Deposit Amount Field*: Displays agreed price and required deposit.
  - *Confirm Escrow Deposit Button*: `onPressed` -> `POST /payments/intent` and `confirmPayment`.
  - *Release Escrow Button (Upon Completion)*: `onPressed` -> `POST /payments/release`.

### 2.5 Real-Time Chat, Mood Board & Support
- **`chat_inbox_screen.dart`**:
  - *Conversation Tile*: `onTap` -> Marks read (`POST /chat/channels/:id/read`); pushes `ChatScreen`.
  - *Pull-to-Refresh*: `onRefresh` -> Refetches channel list.
- **`chat_screen.dart`**:
  - *Channel Tabs ("Client" vs "Team")*: `onTap` -> Switches active Socket.IO room.
  - *Message Input Field*: `onChanged` -> Emits typing status.
  - *Send Message Icon*: `onPressed` -> Emits `send_message` with monotonic sequence.
  - *Attachment Icon*: `onPressed` -> Uploads image -> Cloudinary.
- **`mood_board_screen.dart`**:
  - *Upload Image CTA*: `onPressed` -> Uploads reference photo.
  - *Share with Freelancers Button (Contractor)*: `onPressed` -> `POST /moodboards/:id/share`.
  - *Comment Input & Submit*: `onPressed` -> Appends discussion comment.
- **`complaint_screen.dart`**:
  - *Subject Input*: Captures dispute issue.
  - *Description Textarea*: Captures detailed explanation.
  - *Submit Dispute Button*: `onPressed` -> `POST /complaints`.

---

## 3. Admin Web Dashboard Inventory (Admin Role Only)

### 3.1 Platform Overview (`AdminDashboardPage.tsx`)
- *Timeframe Selector (Today / 7D / 30D / All)*: `onChange` -> Refetches KPI stats.
- *Total Users Card*: `onClick` -> Navigates to `/admin/users`.
- *Pending Verifications Card*: `onClick` -> Navigates to `/admin/photographer-verification`.
- *Active Disputes Card*: `onClick` -> Navigates to `/admin/complaints`.
- *Total Volume Card*: `onClick` -> Navigates to `/admin/analytics`.

### 3.2 User Moderation (`AdminUsersPage.tsx`)
- *User Search Input*: `onChange` (debounced) -> Filters user list by name/email.
- *Role Filter Dropdown (All / Client / Photographer / Admin)*: `onChange` -> Filters list by role.
- *Status Filter (All / Active / Blocked)*: `onChange` -> Filters list by moderation state.
- *Ban / Suspend User Button*: `onClick` -> Opens confirmation modal.
- *Confirm Ban Modal Action*: `onClick` -> `PATCH /api/v1/admin/users/:id/block` (`isBlocked: true`).
- *Unban User Action*: `onClick` -> `PATCH /api/v1/admin/users/:id/block` (`isBlocked: false`).

### 3.3 Photographer Verification Dossier (`PhotographerVerificationPage.tsx` & `DetailPage.tsx`)
- *Verification Queue Card*: `onClick` -> Pushes verification detail page.
- *Portfolio Gallery Viewer*: Inspects uploaded sample photos.
- *Equipment Verification Checklist*: Inspects cameras, lenses, serial numbers.
- *Admin Verification Notes Field*: `onChange` -> Stores review explanation.
- *Approve Photographer Button*: `onClick` -> `PATCH /api/v1/admin/photographers/:id/verify` (`status: VERIFIED`). Unlocks discovery and bookings.
- *Reject Photographer Button*: `onClick` -> `PATCH /api/v1/admin/photographers/:id/verify` (`status: REJECTED`).

### 3.4 Dispute & Complaints Handling (`AdminComplaintsPage.tsx`)
- *Dispute Queue Status Filter (OPEN / IN_INVESTIGATION / RESOLVED / DISMISSED)*: `onChange` -> Filters complaints.
- *Complaint Item Click*: `onClick` -> Opens investigation drawer.
- *Resolution Notes Input*: `onChange` -> Captures admin decision.
- *Resolve Dispute CTA*: `onClick` -> `PATCH /api/v1/admin/complaints/:id/resolve`. Dispatches notification.
- *Dismiss Dispute CTA*: `onClick` -> `PATCH /api/v1/admin/complaints/:id/status` (`status: DISMISSED`).

### 3.5 Photography Categories Management (`AdminCategoriesPage.tsx`)
- *"Add Category" Button*: `onClick` -> Opens creation modal.
- *Category Name Input*: `onChange` -> Generates slug.
- *Category Description*: `onChange` -> Captures description.
- *Save Category CTA*: `onSubmit` -> `POST /api/v1/categories`.
- *Edit Category Icon*: `onClick` -> Opens edit modal -> `PUT /api/v1/categories/:id`.
- *Delete Category Trash Icon*: `onClick` -> `DELETE /api/v1/categories/:id`.

### 3.6 Bookings Ledger & Oversight (`AdminBookingsPage.tsx`)
- *Booking Status Filter*: Filters all platform bookings.
- *Booking Search (Client / Contractor Name)*: Searches bookings.
- *Inspect Booking Details*: Opens audit trail.

### 3.7 Analytics & Revenue (`AdminAnalyticsPage.tsx`)
- *Date Range Filter*: Sets analytics timeframe.
- *Export Report Button*: Generates platform revenue CSV.