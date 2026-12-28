# PixelMatch — Security & Access Control Audit

**Audit Date**: October 2026  
**Auditor**: Security Testing Specialist & Software Architect  
**Scope**: Backend API, Socket.IO Server, Mobile API Client, Frontend Auth Context

---

## 1. Executive Summary
PixelMatch implements a robust multi-layered security architecture. Authentication uses stateless JSON Web Tokens (JWT) signed with HMAC-SHA256, passwords are encrypted using Bcrypt (10 salt rounds), and real-time Socket.IO communication requires token authentication during handshake. Role-Based Access Control (RBAC) enforces strict boundaries between Clients, Contractor Photographers, Assigned Freelancers, Unassigned Users, and Administrators.

During audit testing, zero P0 critical security compromises were identified. Two medium-severity access control defects (`DEF-04` RBAC status code discrepancy and `DEF-01` search filter leakage) were isolated and documented.

---

## 2. Authentication & Session Management

| Security Control | Implementation Check | Audit Finding | Status |
|---|---|---|---|
| **Password Storage** | `backend/models/User.js` pre-save hook | Uses `bcrypt.hash(password, 10)`. Passwords are never stored in plain text. | **SECURE** |
| **Password Redaction** | `UserSchema.methods.toJSON` | Password hash is stripped from all user JSON serializers. | **SECURE** |
| **JWT Generation & Verification** | `backend/middleware/auth.middleware.js` | Uses `jwt.sign()` and `jwt.verify()` with secret key. | **SECURE** |
| **Tampered Token Handling** | `tests/chat.test.js` (Test 3) | Sockets and endpoints immediately reject tokens with modified payload or invalid signature with HTTP/Socket 401. | **SECURE** |
| **Token Expiry** | JWT `expiresIn` | Tokens expire in configured timeframe (default 24h). Expired tokens are rejected. | **SECURE** |
| **Secret Management** | Environment Variables | System requires `JWT_SECRET` via environment variables. Does not commit live production credentials to repository. | **SECURE** |

---

## 3. Authorization & RBAC Matrix Audit

Empirical verification executed via `tests/chat.test.js`, `tests/moodBoard.test.js`, `tests/booking.test.js`, and `tests/payment.test.js`:

```
+------------------------------------+--------+------------+--------------------+----------------------+-------+
| Resource / Operation               | Client | Contractor | AssignedFreelancer | UnassignedFreelancer | Admin |
+------------------------------------+--------+------------+--------------------+----------------------+-------+
| View CLIENT Chat Channel           | ALLOW  | ALLOW      | DENY (404)         | DENY (404)           | DENY  |
| View TEAM Chat Channel             | DENY   | ALLOW      | ALLOW              | DENY (404)           | DENY  |
| Upload Mood Board Images           | ALLOW  | ALLOW      | DENY (403)         | DENY (403)           | DENY  |
| Share Mood Board to Freelancers    | DENY   | ALLOW      | DENY (403)         | DENY (403)           | DENY  |
| Initiate Escrow Payment            | ALLOW  | DENY (403) | DENY (403)         | DENY (403)           | DENY  |
| Release Escrow to Payee            | ALLOW  | DENY (403) | DENY (403)         | DENY (403)           | DENY  |
| Manage Equipment Inventory         | DENY   | ALLOW      | DENY (403)         | DENY (403)           | DENY  |
| Approve Testimonials               | DENY   | ALLOW      | DENY (403)         | DENY (403)           | DENY  |
| Admin Categories / Bookings Mgmt   | DENY   | DENY       | DENY               | DENY                 | ALLOW |
+------------------------------------+--------+------------+--------------------+----------------------+-------+
```

### Key Security Verifications Passed:
1. **Payee Self-Release Prevention**: A photographer cannot call `/payments/:id/release` to release their own funds. The controller explicitly validates `payment.payer.toString() === req.user.id.toString()`.
2. **Dynamic Room Eviction**: When a contractor removes an assigned freelancer via `bookingController.removeFreelancer()`, the backend dynamically emits an eviction event, removing the socket from the socket room and revoking authorization.
3. **Channel Isolation**: Unassigned users attempting to access chat channels for a booking receive 404/403 errors and cannot read or inject messages.

---

## 4. Input Validation & Injection Defenses
- **NoSQL Injection**: MongoDB queries use Mongoose schemas with strict type casting (`mongoose.Types.ObjectId`). Arbitrary operator injection (`$gt`, `$ne`) in user input strings is cast or rejected by Mongoose validators.
- **File Upload Security**: File uploads in `backend/routes/` utilize Multer with buffer memory storage and MIME-type sniffing (`file-type` and `sharp`) before cloud transfer.
- **SVG / XSS Sanitization**: In `mobile/test/testimonial_test.dart`, Dicebear SVG avatars are sanitized to PNG formats to eliminate embedded script vectors in mobile WebViews.

---

## 5. Rate Limiting & Denial of Service (DoS) Protections
- **Express Rate Limiting**: `express-rate-limit` is configured across auth routes to prevent credential brute-forcing.
- **AI Circuit Breaker**: As proven in `tests/ai.test.js`, when the external or local AI service is down or unresponsive, the backend triggers an automatic 60-second cooldown period, preventing thread exhaustion and cascading failures.
- **Idempotency Safeguards**: The chat socket layer utilizes `clientMessageId` tracking to deduplicate rapid duplicate requests, preventing database flooding and duplicate records.
