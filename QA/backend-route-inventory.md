# PixelMatch - Backend Route Inventory (with Intended Client Mapping)

Comprehensive catalog of all 125 registered backend routes mounted from `backend/server.js` and `backend/routes/index.js`, including the intended client target (**Mobile**, **Admin-Web**, **Both**, or **Internal**).

---

## 1. Authentication (`/api/v1/auth`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| POST | `/send-otp` | `authController.sendOTP` | Public | **Mobile** | Send 6-digit registration OTP to user email |
| POST | `/register` | `authController.signup` | Public | **Mobile** | Register client/photographer account |
| POST | `/login` | `authController.login` | Public | **Both** | Authenticate user & issue JWT (role-checked on web) |
| GET | `/me` | `authController.getMe` | Protected | **Both** | Fetch current session user profile |
| POST | `/logout` | `authController.logout` | Protected | **Both** | Invalidate session tokens & clear cookies |
| POST | `/forgot-password` | `authController.forgotPassword` | Public | **Both** | Send password reset token email |
| POST | `/reset-password` | `authController.resetPassword` | Public | **Both** | Reset password using verified token |
| POST | `/refresh-token` | `authController.refreshToken` | Public | **Both** | Issue new access token using refresh token |
| GET | `/google` | Passport Google Auth | Public | **Both** | Initiate Google OAuth redirect |
| GET | `/google/callback`| Passport Callback | Public | **Both** | Handle Google OAuth completion |
| POST | `/verify-email` | `authController.verifyEmail` | Public | **Mobile** | Confirm account email verification |

---

## 2. Photographers & Discovery (`/api/v1/photographers`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| GET | `/` | `photographerController.getAllPhotographers` | Public | **Mobile** | Search photographers with city, category, price, rating filters |
| GET | `/featured` | `photographerController.getFeaturedPhotographers` | Public | **Mobile** | Top verified photographers feed |
| GET | `/cities` | `photographerController.getCities` | Public | **Mobile** | Dynamic distinct cities list |
| GET | `/profile/:id` | `photographerController.getPhotographerProfile` | Public | **Mobile** | Get public profile by User ID |
| GET | `/:id` | `photographerController.getPhotographerById` | Public | **Mobile** | Get profile by Profile ID |
| PUT | `/profile` | `photographerController.updatePhotographerProfile`| Photographer | **Mobile** | Update bio, location, categories, packages |
| GET | `/availability/:id`| `photographerController.getAvailability` | Public | **Mobile** | Get photographer availability calendar |
| POST | `/availability` | `photographerController.setAvailabilitySlot` | Photographer | **Mobile** | Set slot status (available/blocked) |
| PUT | `/availability/config` | `photographerController.updateWorkingConfig` | Photographer | **Mobile** | Update working days and hours |
| POST | `/portfolio` | `photographerController.uploadPortfolioImage` | Photographer | **Mobile** | Upload high-res photo to portfolio |
| DELETE| `/portfolio/:id`| `photographerController.deletePortfolioImage` | Photographer | **Mobile** | Delete portfolio image |
| POST | `/packages` | `photographerController.addPackage` | Photographer | **Mobile** | Add pricing package |
| DELETE| `/packages/:id` | `photographerController.deletePackage` | Photographer | **Mobile** | Remove pricing package |

---

## 3. Booking Management (`/api/v1/bookings`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| POST | `/` | `bookingController.createBooking` | Client | **Mobile** | Submit booking request with 24h hold |
| GET | `/client` | `bookingController.getClientBookings` | Client | **Mobile** | List client booking history |
| GET | `/photographer`| `bookingController.getPhotographerBookings` | Photographer | **Mobile** | List incoming photographer bookings |
| GET | `/:id` | `bookingController.getBookingById` | Protected | **Mobile** | Booking details and team dossier by ID |
| PATCH | `/:id/status` | `bookingController.updateBookingStatus` | Protected | **Mobile** | Accept, reject, cancel, complete booking |
| PUT | `/:id/assign-freelancers` | `bookingController.assignFreelancers` | Contractor | **Mobile** | Assign hired freelancers to team |
| DELETE| `/:id/freelancers/:fId` | `bookingController.removeFreelancer` | Contractor | **Mobile** | Evict freelancer from team & room |
| GET | `/:id/freelancers` | `bookingController.getAssignedFreelancers` | Protected | **Mobile** | List assigned team members |

---

## 4. Freelancer Marketplace (`/api/v1/freelancers`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| GET | `/search` | `freelancerController.searchFreelancers` | Contractor | **Mobile** | Search available freelancers for project |
| POST | `/invite` | `freelancerController.inviteFreelancer` | Contractor | **Mobile** | Send project participation invite |
| GET | `/invitations` | `freelancerController.getInvitations` | Freelancer | **Mobile** | View pending project invites |
| PATCH | `/invitations/:id/respond` | `freelancerController.respondToInvitation` | Freelancer | **Mobile** | Accept or decline invite |
| GET | `/invitations/booking/:bookingId` | `freelancerController.getBookingInvitations` | Contractor | **Mobile** | View invitations for a booking |

---

## 5. Chat & Real-Time Messaging (`/api/v1/chat`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| GET | `/conversations` | `chatController.getUserConversations` | Protected | **Mobile** | List user 1:1 chat conversations |
| POST | `/conversations` | `chatController.getOrCreateConversation`| Protected | **Mobile** | Open or find 1:1 conversation |
| GET | `/channels` | `chatController.getChannels` | Protected | **Mobile** | List active booking chat channels |
| GET | `/channels/:id/messages` | `chatController.getChannelMessages` | Channel Member | **Mobile** | Fetch channel message history |
| POST | `/channels/:id/read` | `chatController.markChannelAsRead` | Channel Member | **Mobile** | Update read receipt & unread badge |
| GET | `/:bookingId/:channelType/messages` | `chatController.getMessages` | Channel Member | **Mobile** | REST message backup |
| POST | `/messages` | `chatController.sendMessageRest` | Channel Member | **Mobile** | Fallback REST send |
| POST | `/upload-attachment` | `chatController.uploadAttachment` | Channel Member | **Mobile** | Upload chat photo/file |

---

## 6. Escrow & Payments (`/api/v1/payments`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| POST | `/intent` | `paymentController.createPaymentIntent` | Client | **Mobile** | Create escrow payment deposit |
| POST | `/confirm` | `paymentController.confirmPayment` | Client | **Mobile** | Hold payment in escrow |
| POST | `/release` | `paymentController.releaseEscrow` | Admin / Client | **Both** | Release funds to contractor |
| POST | `/refund` | `paymentController.refundEscrow` | Admin | **Admin-Web** | Refund payment to client |
| GET | `/history` | `paymentController.getPaymentHistory` | Protected | **Mobile** | Fetch transaction & escrow history |
| GET | `/booking/:bookingId` | `paymentController.getPaymentsByBooking`| Protected | **Both** | Payment records for booking |
| GET | `/:id` | `paymentController.getPaymentById` | Protected | **Both** | Get single payment details |
| PUT | `/:id` | `paymentController.updatePayment` | Admin | **Admin-Web** | Update payment record notes |
| DELETE| `/:id` | `paymentController.deletePayment` | Admin | **Admin-Web** | Delete unconfirmed payment |

---

## 7. Print Store (`/api/v1/print-store`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| GET | `/browse` | `printStoreController.getPrintCatalog` | Public | **Mobile** | Browse public art prints |
| GET | `/mine` | `printStoreController.getMyPrints` | Photographer | **Mobile** | List photographer uploaded prints |
| GET | `/:id` | `printStoreController.getPrintById` | Public | **Mobile** | Get print details |
| POST | `/` | `printStoreController.createPrintItem` | Photographer | **Mobile** | List new print for sale |
| PUT | `/:id` | `printStoreController.updatePrintItem` | Photographer | **Mobile** | Update print price/details (OCC) |
| DELETE| `/:id` | `printStoreController.deletePrintItem` | Photographer | **Mobile** | Delete print item |
| POST | `/:id/purchase` | `printStoreController.purchasePrint` | Client | **Mobile** | Order print item |
| GET | `/orders/my-orders` | `printStoreController.getMyOrders` | Protected | **Mobile** | User print purchase history |

---

## 8. Mood Board & Visual Collaboration (`/api/v1/moodboards`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| GET | `/:bookingId` | `moodBoardController.getMoodboard` | Booking Party | **Mobile** | Get booking mood board |
| POST | `/:bookingId/items` | `moodBoardController.addMoodboardItem` | Booking Party | **Mobile** | Upload reference photo |
| DELETE| `/:bookingId/items/:itemId` | `moodBoardController.deleteMoodboardItem`| Item Owner | **Mobile** | Remove reference photo |
| POST | `/:bookingId/items/:itemId/comments` | `moodBoardController.addComment` | Booking Party | **Mobile** | Add feedback comment |
| DELETE| `/:bookingId/items/:itemId/comments/:cId`| `moodBoardController.deleteComment` | Author | **Mobile** | Delete comment |
| POST | `/:bookingId/items/:itemId/tags` | `moodBoardController.addTags` | Booking Party | **Mobile** | Tag visual style |

---

## 9. AI Visual Style & Search (`/api/v1/ai`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| POST | `/analyze-image` | `aiController.analyzeImage` | Protected | **Mobile** | Extract visual embedding/tags |
| POST | `/recommend-photographers` | `aiController.recommendPhotographers` | Public | **Mobile** | Style-based photographer match |
| GET | `/status` | `aiController.getAiServiceStatus` | Public | **Both** | Check FastAPI health & circuit breaker |

---

## 10. Reviews & Testimonials (`/api/v1/reviews`, `/api/v1/testimonials`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| POST | `/reviews` | `reviewController.createReview` | Client | **Mobile** | Submit review for completed booking |
| GET | `/reviews/photographer/:id` | `reviewController.getPhotographerReviews` | Public | **Mobile** | Fetch photographer reviews |
| GET | `/reviews/booking/:bookingId` | `reviewController.getBookingReview` | Protected | **Mobile** | Get review for booking |
| DELETE| `/reviews/:id` | `reviewController.deleteReview` | Admin | **Admin-Web** | Delete abusive review |
| POST | `/testimonials` | `testimonialController.submitTestimonial`| Client | **Mobile** | Submit endorsement |
| GET | `/testimonials/photographer/:id` | `testimonialController.getPhotographerTestimonials` | Public | **Mobile** | List approved testimonials |
| PATCH | `/testimonials/:id/approve` | `testimonialController.toggleApproveTestimonial` | Admin/Photog | **Both** | Approve endorsement |

---

## 11. Complaints & Support Disputes (`/api/v1/complaints`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| POST | `/` | `complaintController.submitComplaint` | Protected | **Mobile** | File support ticket / dispute |
| GET | `/user` | `complaintController.getUserComplaints` | Protected | **Mobile** | List user filed complaints |
| GET | `/:id` | `complaintController.getComplaintById` | Protected | **Both** | View complaint thread |
| PATCH | `/:id/status` | `complaintController.updateComplaintStatus` | Admin | **Admin-Web** | Resolve/dismiss ticket |

---

## 12. Administration & Moderation (`/api/v1/admin`)

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| GET | `/dashboard-stats` | `adminController.getDashboardStats` | Admin | **Admin-Web** | Platform live KPIs |
| GET | `/analytics` | `adminController.getAnalytics` | Admin | **Admin-Web** | Detailed revenue & user analytics |
| GET | `/users` | `adminController.listUsers` | Admin | **Admin-Web** | Moderation user search & filters |
| GET | `/users/:id` | `adminController.getUserById` | Admin | **Admin-Web** | Inspect user details |
| POST | `/users` | `adminController.createUser` | Admin | **Admin-Web** | Admin user creation |
| PATCH | `/users/:id` | `adminController.updateUser` | Admin | **Admin-Web** | Update user status / role |
| PATCH | `/users/:id/block` | `adminController.toggleBlockUser` | Admin | **Admin-Web** | Ban / Unban user |
| GET | `/photographers/unverified` | `adminController.getUnverifiedPhotographers` | Admin | **Admin-Web** | Unverified photographer queue |
| GET | `/photographer-verification/:id` | `adminController.getPhotographerVerificationDetails` | Admin | **Admin-Web** | Verification review dossier |
| PATCH | `/photographers/:id/verify` | `adminController.verifyPhotographer` | Admin | **Admin-Web** | Approve / Reject photographer |
| GET | `/complaints` | `adminController.getComplaints` | Admin | **Admin-Web** | Dispute queue |
| PATCH | `/complaints/:id/resolve` | `adminController.resolveComplaint` | Admin | **Admin-Web** | Resolve complaint with notes |
| GET | `/bookings` | `adminController.getBookings` | Admin | **Admin-Web** | Inspect platform bookings |
| GET | `/audit-logs` | `adminController.getAuditLogs` | Admin | **Admin-Web** | Platform security audit logs |

---

## 13. Categories, Locations & Notifications

| Method | Endpoint | Handler | Access | Intended Client | Purpose |
|---|---|---|---|---|---|
| GET | `/categories` | `categoryController.getCategories` | Public | **Both** | List photography categories |
| POST | `/categories` | `categoryController.createCategory` | Admin | **Admin-Web** | Add photography category |
| PUT | `/categories/:id` | `categoryController.updateCategory` | Admin | **Admin-Web** | Edit photography category |
| DELETE| `/categories/:id` | `categoryController.deleteCategory` | Admin | **Admin-Web** | Delete category |
| GET | `/categories/:id` | `categoryController.getCategoryById` | Public | **Both** | Get single category |
| GET | `/locations/cities`| `locationController.getCities` | Public | **Mobile** | Supported cities list |
| GET | `/locations/search`| `locationRoutes inline` | Public | **Mobile** | Real-time dynamic city search |
| GET | `/posts` | `postController.getPosts` | Public | **Mobile** | Community activity feed |
| POST | `/posts` | `postController.createPost` | Photographer | **Mobile** | Post update/photo |
| GET | `/notifications` | `notificationController.getNotifications` | Protected | **Mobile** | List user notifications |
| GET | `/notifications/unread-count` | `notificationController.getUnreadCount` | Protected | **Mobile** | Unread badge counter |
| PATCH | `/notifications/:id/read` | `notificationController.markAsRead` | Protected | **Mobile** | Mark single notification read |
| PATCH | `/notifications/read-all` | `notificationController.markAllAsRead` | Protected | **Mobile** | Mark all notifications read |
| GET | `/health` | Server inline probe | Public | **Internal** | Server & MongoDB health check |
